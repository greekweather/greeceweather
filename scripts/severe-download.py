"""Downloads ICON-EU, GFS and ECMWF open data, puts them on one 0.25 degree grid and writes
severe.bin (float32: variable, model, point, time) for scripts/severe-outlook.mjs."""
import datetime as dt, json, threading, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
import eccodes as ec
import numpy as np
from ecmwf.opendata import Client
from scipy.spatial import cKDTree

LONS, LATS = np.arange(-12.5, 42.51, 0.25), np.arange(34, 70.01, 0.25)
STEPS = list(range(0, 133, 3))
LEVELS = [850, 700, 500]
MODELS = ["icon", "ecmwf", "gfs"]
# the models download at the same time, but GRIB decoding is done by one thread at a time
GRIB = threading.Lock()
FIELDS = ["cape", "cin", "tp", "cp", "2t", "2d", "u10", "v10", "t700", "t500", "t850", "r700"] + [f"{c}{l}" for c in "uv" for l in LEVELS]

now = dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=8)
RUN = now.replace(hour=12 if now.hour >= 12 else 0, minute=0, second=0, microsecond=0)
data = {f: np.full((3, len(LATS) * len(LONS), len(STEPS)), np.nan, "float32") for f in FIELDS}

def put(field, model, step, gid):
    """Bilinear interpolation of one GRIB message onto our grid."""
    ni, nj = ec.codes_get(gid, "Ni"), ec.codes_get(gid, "Nj")
    ec.codes_set(gid, "missingValue", 1e30)
    values = ec.codes_get_values(gid).reshape(nj, ni).astype("float64")
    values[(values > 1e29) | (values < -900)] = np.nan
    lat0 = ec.codes_get(gid, "latitudeOfFirstGridPointInDegrees")
    lon0 = ec.codes_get(gid, "longitudeOfFirstGridPointInDegrees")
    dy = ec.codes_get(gid, "jDirectionIncrementInDegrees")
    dx = ec.codes_get(gid, "iDirectionIncrementInDegrees")
    if not ec.codes_get(gid, "jScansPositively"):
        dy = -dy
    y = (LATS - lat0) / dy
    x = ((LONS - lon0) % 360) / dx
    y0 = np.clip(np.floor(y).astype(int), 0, nj - 2)
    x0 = np.floor(x).astype(int) % ni
    x1 = (x0 + 1) % ni
    fy, fx = (y - y0)[:, None], (x - np.floor(x))[None, :]
    top = values[np.ix_(y0, x0)] * (1 - fx) + values[np.ix_(y0, x1)] * fx
    bottom = values[np.ix_(y0 + 1, x0)] * (1 - fx) + values[np.ix_(y0 + 1, x1)] * fx
    data[field][MODELS.index(model), :, STEPS.index(step)] = (top * (1 - fy) + bottom * fy).ravel()

def get(url):
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url, timeout=90) as response:
                return response.read()
        except Exception as error:
            print(url, error)
            if isinstance(error, urllib.error.HTTPError) and error.code == 404:
                return None
            time.sleep(10)
    return None

def messages(path):
    with open(path, "rb") as file:
        while (gid := ec.codes_grib_new_from_file(file)) is not None:
            yield gid
            ec.codes_release(gid)

def field_of(gid):
    name, level = ec.codes_get(gid, "shortName"), ec.codes_get(gid, "level")
    name = {"10u": "u10", "10v": "v10", "mucape": "cape", "acpcp": "cp"}.get(name, name)
    return f"{name}{level}" if name in ("u", "v", "t", "r") else name

def unit_vectors(lat, lon):
    lat, lon = np.radians(lat), np.radians(lon)
    return np.column_stack([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)])

def icon():
    """ICON-EU is published only on its own triangular grid: take the nearest cell."""
    base = "https://opendata.dwd.de/weather/nwp/v1/m/icon-eu/p"
    run = f"r/{RUN:%Y-%m-%dT%H}%3A00/s"

    def fetch(path, step):
        return get(f"{base}/{path}/{run}/PT{step:03d}H00M.grib2")

    def decode(raw):
        if not raw:
            return None
        with GRIB:
            gid = ec.codes_new_from_message(raw)
            ec.codes_set(gid, "missingValue", 1e30)
            values = ec.codes_get_values(gid).astype("float64")
            ec.codes_release(gid)
        values[(values > 1e29) | (values < -900)] = np.nan
        return values

    clat, clon = decode(fetch("CLAT", 0)), decode(fetch("CLON", 0))
    if clat is None or clon is None:
        raise RuntimeError(f"no ICON-EU cell positions for run {RUN}")
    if np.abs(clat).max() < 2:  # radians
        clat, clon = np.degrees(clat), np.degrees(clon)
    lat, lon = np.meshgrid(LATS, LONS, indexing="ij")
    nearest = cKDTree(unit_vectors(clat, clon)).query(unit_vectors(lat.ravel(), lon.ravel()))[1]

    single = {"cape": "CAPE_ML", "cin": "CIN_ML", "tp": "TOT_PREC", "cp": "RAIN_CON", "2t": "T_2M", "2d": "TD_2M", "u10": "U_10M", "v10": "V_10M"}
    jobs = [(field, step) for step in STEPS if step <= 120 for field in FIELDS]

    def job(item):
        field, step = item
        return fetch(single.get(field) or f"{dict(r='RELHUM').get(field[0], field[0].upper())}/lvt1/100/lv1/{int(field[1:]) * 100}", step)

    with ThreadPoolExecutor(8) as pool:
        for (field, step), raw in zip(jobs, pool.map(job, jobs)):
            values = decode(raw)
            if values is not None and len(values) == len(clat):
                data[field][MODELS.index("icon"), :, STEPS.index(step)] = values[nearest]

def ecmwf():
    client = Client()
    common = dict(date=RUN.strftime("%Y%m%d"), time=RUN.hour, type="fc", step=STEPS)
    client.retrieve(**common, param=["mucape", "tp", "2t", "2d", "10u", "10v"], target="sfc.grib2")
    client.retrieve(**common, param=["u", "v", "t", "r"], levelist=LEVELS, target="pl.grib2")
    with GRIB:
        for path in ("sfc.grib2", "pl.grib2"):
            for gid in messages(path):
                field = field_of(gid)
                if field in data:
                    put(field, "ecmwf", ec.codes_get(gid, "endStep"), gid)

def gfs():
    names = "CAPE CIN APCP ACPCP TMP DPT UGRD VGRD RH".split()
    levels = "surface 2_m_above_ground 10_m_above_ground 850_mb 700_mb 500_mb".split()
    query = "".join(f"&var_{n}=on" for n in names) + "".join(f"&lev_{l}=on" for l in levels)
    for step in STEPS:
        raw = get(
            "https://nomads.ncep.noaa.gov/cgi-bin/filter_gfs_0p25.pl"
            f"?dir=%2Fgfs.{RUN:%Y%m%d}%2F{RUN:%H}%2Fatmos&file=gfs.t{RUN:%H}z.pgrb2.0p25.f{step:03d}{query}"
            "&subregion=&leftlon=-13&rightlon=43&toplat=71&bottomlat=33"
        )
        if not raw:
            continue
        open("gfs.grib2", "wb").write(raw)
        with GRIB:
            for gid in messages("gfs.grib2"):
                field = field_of(gid)
                # precipitation: only the total since the start of the run
                if field in data and (field not in ("tp", "cp") or ec.codes_get(gid, "startStep") == 0):
                    put(field, "gfs", step, gid)
        time.sleep(1)

def attempt(model):
    started = time.time()
    try:
        model()
        print(f"{model.__name__} finished in {time.time() - started:.0f} s")
    except Exception as error:
        print(model.__name__, "failed:", error)

with ThreadPoolExecutor(3) as pool:
    list(pool.map(attempt, (icon, ecmwf, gfs)))

ready = [m for i, m in enumerate(MODELS) if np.isfinite(data["2t"][i]).any()]
if len(ready) < 2:
    raise SystemExit(f"only {ready} available: the previous map stays")

# units, and totals since the start turned into 3-hour amounts
for field in ("2t", "2d", "t700", "t500", "t850"):
    data[field] -= 273.15
data["tp"][MODELS.index("ecmwf")] *= 1000
for field in ("tp", "cp"):
    data[field][:, :, 1:] = np.maximum(np.diff(data[field], axis=2), 0)
    data[field][:, :, 0] = 0

def polar(level):
    u, v = data[f"u{level}"], data[f"v{level}"]
    return [np.hypot(u, v), (270 - np.degrees(np.arctan2(v, u))) % 360]

out = [data["cape"], data["cin"], data["tp"], data["2t"], data["2d"], *polar("10"), *polar("850")]
out += [data["t700"], data["t500"], *polar("700"), *polar("500"), data["cp"], data["t850"], data["r700"]]
# order must match VARS in lib/severe.ts
np.stack(out).astype("float32").tofile("severe.bin")
json.dump({"times": [int(RUN.timestamp()) + 3600 * s for s in STEPS]}, open("severe.json", "w"))
print("models:", ready, "run:", RUN)

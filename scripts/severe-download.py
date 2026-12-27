"""Downloads ICON-EU, GFS and ECMWF open data, puts them on one 0.25 degree grid and writes
severe.bin (float32: variable, model, point, time) for scripts/severe-outlook.mjs."""
import bz2, datetime as dt, json, time, urllib.request
import eccodes as ec
import numpy as np
from ecmwf.opendata import Client

LONS, LATS = np.arange(-12.5, 42.51, 0.25), np.arange(34, 70.01, 0.25)
STEPS = list(range(0, 133, 3))
LEVELS = [850, 700, 500]
MODELS = ["icon", "ecmwf", "gfs"]
FIELDS = ["cape", "cin", "tp", "2t", "2d", "u10", "v10", "t700", "t500"] + [f"{c}{l}" for c in "uv" for l in LEVELS]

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
            time.sleep(10)
    return None

def messages(path):
    with open(path, "rb") as file:
        while (gid := ec.codes_grib_new_from_file(file)) is not None:
            yield gid
            ec.codes_release(gid)

def field_of(gid):
    name, level = ec.codes_get(gid, "shortName"), ec.codes_get(gid, "level")
    name = {"10u": "u10", "10v": "v10", "mucape": "cape"}.get(name, name)
    return f"{name}{level}" if name in ("u", "v", "t") else name

def icon():
    base = f"https://opendata.dwd.de/weather/nwp/icon-eu/grib/{RUN:%H}"
    single = {"cape": "cape_ml", "cin": "cin_ml", "tp": "tot_prec", "2t": "t_2m", "2d": "td_2m", "u10": "u_10m", "v10": "v_10m"}
    for step in [s for s in STEPS if s <= 120]:
        for field in FIELDS:
            name = single.get(field, field[0])
            kind = "single-level" if field in single else "pressure-level"
            level = "" if field in single else f"{field[1:]}_"
            raw = get(f"{base}/{name}/icon-eu_europe_regular-lat-lon_{kind}_{RUN:%Y%m%d%H}_{step:03d}_{level}{name.upper()}.grib2.bz2")
            if raw:
                gid = ec.codes_new_from_message(bz2.decompress(raw))
                put(field, "icon", step, gid)
                ec.codes_release(gid)

def ecmwf():
    client = Client()
    common = dict(date=RUN.strftime("%Y%m%d"), time=RUN.hour, type="fc", step=STEPS)
    client.retrieve(**common, param=["mucape", "tp", "2t", "2d", "10u", "10v"], target="sfc.grib2")
    client.retrieve(**common, param=["u", "v", "t"], levelist=LEVELS, target="pl.grib2")
    for path in ("sfc.grib2", "pl.grib2"):
        for gid in messages(path):
            field = field_of(gid)
            if field in data:
                put(field, "ecmwf", ec.codes_get(gid, "endStep"), gid)

def gfs():
    names = "CAPE CIN APCP TMP DPT UGRD VGRD".split()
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
        for gid in messages("gfs.grib2"):
            field = field_of(gid)
            # precipitation: only the total since the start of the run
            if field in data and (field != "tp" or ec.codes_get(gid, "startStep") == 0):
                put(field, "gfs", step, gid)
        time.sleep(1)

for model in (icon, ecmwf, gfs):
    try:
        model()
    except Exception as error:
        print(model.__name__, "failed:", error)

ready = [m for i, m in enumerate(MODELS) if np.isfinite(data["2t"][i]).any()]
if len(ready) < 2:
    raise SystemExit(f"only {ready} available: the previous map stays")

# units, and totals since the start turned into 3-hour amounts
for field in ("2t", "2d", "t700", "t500"):
    data[field] -= 273.15
data["tp"][MODELS.index("ecmwf")] *= 1000
data["tp"][:, :, 1:] = np.maximum(np.diff(data["tp"], axis=2), 0)
data["tp"][:, :, 0] = 0

def polar(level):
    u, v = data[f"u{level}"], data[f"v{level}"]
    return [np.hypot(u, v), (270 - np.degrees(np.arctan2(v, u))) % 360]

out = [data["cape"], data["cin"], data["tp"], data["2t"], data["2d"], *polar("10"), *polar("850")]
out += [data["t700"], data["t500"], *polar("700"), *polar("500")]
# order must match VARS in lib/severe.ts
np.stack(out).astype("float32").tofile("severe.bin")
json.dump({"times": [int(RUN.timestamp()) + 3600 * s for s in STEPS]}, open("severe.json", "w"))
print("models:", ready, "run:", RUN)

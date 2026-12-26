import type { PressureData } from "@/lib/pressure-grid";
import { levelOf } from "./pressure-grid";

// Where the pressure and wind of the 3D map come from: the Open-Meteo forecast API, which gives
// the open data of the ECMWF model (IFS, 0.25°) for any list of points, for free, without a key,
// for non-commercial use, under the CC BY 4.0 licence (the credit is on the map).
//
// A grid of points over Europe and the North Atlantic is asked for in a few requests. The model
// is run four times a day, so the answer is kept for three hours.

export const GRID = { lat0: 24, lat1: 72, lon0: -30, lon1: 60, step: 3 } as const;
type Grid = { lat0: number; lat1: number; lon0: number; lon1: number; step: number };
const BATCH = 120; // points per request: a longer address would be too long
const FRAMES = 17; // every 3 hours, for 48 hours
const MISSING = -32768;

type Hourly = Record<string, number[] | undefined>;
type Place = { hourly?: Hourly };

export const gridPoints = (grid: Grid = GRID) => {
	const points: { lat: number; lon: number }[] = [];

	for (let lat = grid.lat0; lat <= grid.lat1; lat += grid.step) {
		for (let lon = grid.lon0; lon <= grid.lon1; lon += grid.step) points.push({ lat, lon });
	}

	return points;
};

// the variable may carry the name of the model as a suffix
const pick = (hourly: Hourly, name: string): number[] | undefined =>
	hourly[name] ?? hourly[Object.keys(hourly).find((key) => key.startsWith(name)) ?? ""];

async function fetchBatch(
	batch: { lat: number; lon: number }[],
	fetcher: typeof fetch,
	model: string | null,
	kind:
		| "msl"
		| "t850"
		| "z500"
		| "zero"
		| "rain"
		| "dust"
		| "gust"
		| "jet"
		| "waves"
		| "ptype"
		| "sfc"
		| "l850"
		| "l500"
		| "l250",
): Promise<Place[]> {
	const params = new URLSearchParams({
		latitude: batch.map((point) => point.lat).join(","),
		longitude: batch.map((point) => point.lon).join(","),
		hourly:
			kind === "zero"
				? "freezing_level_height,wind_speed_700hPa,wind_direction_700hPa"
				: kind === "z500"
					? "geopotential_height_500hPa,wind_speed_500hPa,wind_direction_500hPa,pressure_msl"
					: kind === "t850"
						? "temperature_850hPa,wind_speed_850hPa,wind_direction_850hPa,pressure_msl"
						: "pressure_msl,wind_speed_10m,wind_direction_10m",
		wind_speed_unit: "ms",
		timeformat: "unixtime",
		timezone: "GMT",
		forecast_days: "4",
	});

	if (model) params.set("models", model);
	// the first frames need the hours before them
	if (kind === "rain") {
		params.set("hourly", "pressure_msl,wind_speed_10m,wind_direction_10m,precipitation,snowfall");
		params.set("past_days", "1");
	}

	// dust is carried above the ground, so the arrows show the wind at 850 hPa
	if (kind === "dust")
		params.set("hourly", "pressure_msl,wind_speed_850hPa,wind_direction_850hPa");

	if (kind === "gust")
		params.set("hourly", "pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m");
	if (kind === "jet")
		params.set(
			"hourly",
			"geopotential_height_250hPa,wind_speed_250hPa,wind_direction_250hPa,pressure_msl",
		);

	const level = levelOf(kind);
	if (level) {
		const names = [
			level.iso,
			level.temp,
			`wind_speed_${level.wind}`,
			`wind_direction_${level.wind}`,
		];
		params.set("hourly", [...new Set([...names, "pressure_msl"])].join(","));
	}

	if (kind === "ptype")
		params.set(
			"hourly",
			"pressure_msl,wind_speed_10m,wind_direction_10m,rain,showers,snowfall,weather_code",
		);

	const response = await fetcher(`https://api.open-meteo.com/v1/forecast?${params}`, {
		next: { revalidate: 10_800 },
	} as RequestInit);

	if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}`);

	const body = (await response.json()) as Place | Place[];

	return Array.isArray(body) ? body : [body];
}

/** Builds the grid: pressure and wind at every point, for the next 48 hours in steps of 3. */
export async function buildPressureData(
	fetcher: typeof fetch = fetch,
	now = Date.now(),
	pauseMs = 400,
	kind:
		| "msl"
		| "t850"
		| "z500"
		| "zero"
		| "rain"
		| "dust"
		| "gust"
		| "jet"
		| "waves"
		| "ptype"
		| "sfc"
		| "l850"
		| "l500"
		| "l250" = "msl",
): Promise<PressureData> {
	const grid: Grid = GRID;
	const points = gridPoints(grid);
	const places: Place[] = [];
	let model: string | null = kind === "zero" ? "gfs_seamless" : "ecmwf_ifs025";

	for (let i = 0; i < points.length; i += BATCH) {
		const batch = points.slice(i, i + BATCH);

		try {
			places.push(...(await fetchBatch(batch, fetcher, model, kind)));
		} catch (error) {
			// Too many requests: asking again with another model would only make it worse.
			if (String(error).includes("429")) throw error;

			// the ECMWF data may be unavailable for a moment: the service's own choice of model will do
			if (model === null) throw error;

			model = null;
			places.length = 0;
			i = -BATCH;
			continue;
		}

		if (pauseMs > 0) await new Promise((resolve) => setTimeout(resolve, pauseMs));
	}

	if (places.length !== points.length) {
		throw new Error(`Expected ${points.length} places, got ${places.length}`);
	}

	const first = places[0].hourly;
	const times = first ? pick(first, "time") : undefined;

	if (!times || times.length < 24) throw new Error("No hours in the answer");

	// the frames start at the latest 3-hour mark that has already passed
	const nowSeconds = Math.floor(now / 1000);
	let start = -1;

	times.forEach((time, index) => {
		if (time <= nowSeconds && time % 10_800 === 0) start = index;
	});

	if (start < 0) start = times.findIndex((time) => time % 10_800 === 0);

	const indexes: number[] = [];

	for (let k = 0; k < FRAMES && start + 3 * k < times.length; k += 1) indexes.push(start + 3 * k);

	const rows = Math.round((grid.lat1 - grid.lat0) / grid.step) + 1;
	const cols = Math.round((grid.lon1 - grid.lon0) / grid.step) + 1;
	const frame = () => indexes.map(() => new Array<number>(rows * cols).fill(MISSING));
	const msl = frame();
	const u = frame();
	// on the temperature map, the sea level pressure is kept too, for the highs and lows
	const p850 =
		kind === "t850" || kind === "z500" || kind === "jet" || (levelOf(kind) && kind !== "sfc")
			? frame()
			: undefined;
	const v = frame();
	const warmth = levelOf(kind) ? frame() : undefined;
	const types =
		kind === "ptype" ? Array.from({ length: 5 }, () => frame().map((f) => f.fill(0))) : undefined;
	const gust = kind === "gust" ? frame() : undefined;
	const sums =
		kind === "rain" ? { r3: frame(), s3: frame(), r6: frame(), s6: frame() } : undefined;

	places.forEach((place, pointIndex) => {
		const hourly = place.hourly;

		if (!hourly) return;

		const pressure = pick(
			hourly,
			levelOf(kind)
				? (levelOf(kind)?.iso as string)
				: kind === "jet"
					? "geopotential_height_250hPa"
					: kind === "zero"
						? "freezing_level_height"
						: kind === "z500"
							? "geopotential_height_500hPa"
							: kind === "t850"
								? "temperature_850hPa"
								: "pressure_msl",
		);
		const speed = pick(
			hourly,
			kind === "zero"
				? "wind_speed_700hPa"
				: levelOf(kind)
					? `wind_speed_${levelOf(kind)?.wind}`
					: kind === "jet"
						? "wind_speed_250hPa"
						: kind === "z500"
							? "wind_speed_500hPa"
							: kind === "t850" || kind === "dust"
								? "wind_speed_850hPa"
								: "wind_speed_10m",
		);
		const direction = pick(
			hourly,
			kind === "zero"
				? "wind_direction_700hPa"
				: levelOf(kind)
					? `wind_direction_${levelOf(kind)?.wind}`
					: kind === "jet"
						? "wind_direction_250hPa"
						: kind === "z500"
							? "wind_direction_500hPa"
							: kind === "t850" || kind === "dust"
								? "wind_direction_850hPa"
								: "wind_direction_10m",
		);

		const sea = pick(hourly, "pressure_msl");

		const wet = pick(hourly, "precipitation");
		const white = pick(hourly, "snowfall");

		const gusts = pick(hourly, "wind_gusts_10m");

		const degrees = pick(hourly, levelOf(kind)?.temp ?? "none");

		const [liquid, shower, flakes, code] = ["rain", "showers", "snowfall", "weather_code"].map(
			(name) => pick(hourly, name),
		);

		indexes.forEach((hour, f) => {
			if (types) {
				const water = Number(liquid?.[hour] ?? 0) + Number(shower?.[hour] ?? 0);
				const snow = Number(flakes?.[hour] ?? 0) / 0.7;
				const sky = Number(code?.[hour] ?? 0);
				const type = [95, 96, 99].includes(sky)
					? 4
					: [56, 57, 66, 67].includes(sky)
						? 3
						: snow > 0
							? water > 0
								? 1
								: 2
							: 0;
				types[type][f][pointIndex] = Math.round((water + snow) * 10);
			}

			if (warmth && typeof degrees?.[hour] === "number")
				warmth[f][pointIndex] = Math.round(degrees[hour] * 10);
			if (gust && typeof gusts?.[hour] === "number")
				gust[f][pointIndex] = Math.round(gusts[hour] * 10);
			if (sums && wet) {
				for (const span of [3, 6] as const) {
					let rain = 0;
					let snow = 0;
					for (let h = Math.max(0, hour - span + 1); h <= hour; h += 1) {
						rain += Number(wet[h] ?? 0);
						// snowfall arrives in cm
						snow += Number(white?.[h] ?? 0);
					}
					sums[`r${span}`][f][pointIndex] = Math.round(rain * 10);
					sums[`s${span}`][f][pointIndex] = Math.round(snow * 10);
				}
			}

			const level = sea?.[hour];
			if (p850 && typeof level === "number") p850[f][pointIndex] = Math.round(level * 10);

			const p = pressure?.[hour];

			if (typeof p === "number")
				msl[f][pointIndex] = Math.round(
					(kind === "zero" ? Math.max(0, p) : p) *
						(kind === "zero"
							? 0.1
							: kind === "z500" || kind === "jet" || (levelOf(kind) && kind !== "sfc")
								? 1
								: 10),
				); // metres end up as dam (z500) or hundreds (zero)

			const s = speed?.[hour];
			const d = direction?.[hour];

			if (typeof s === "number" && typeof d === "number") {
				// the direction is where the wind comes FROM
				u[f][pointIndex] = Math.round(-s * Math.sin((d * Math.PI) / 180) * 10);
				v[f][pointIndex] = Math.round(-s * Math.cos((d * Math.PI) / 180) * 10);
			}
		});
	});

	const air =
		kind === "dust"
			? await fetchAir(
					points,
					indexes.map((hour) => Number(times[hour])),
					fetcher,
					pauseMs,
				)
			: undefined;

	const sea =
		kind === "waves"
			? await fetchSea(
					points,
					indexes.map((hour) => Number(times[hour])),
					fetcher,
				)
			: undefined;

	return {
		updated: new Date(now).toISOString(),
		model: model ?? "best_match",
		lat0: grid.lat0,
		lon0: grid.lon0,
		step: grid.step,
		rows,
		cols,
		times: indexes.map((hour) => times[hour]),
		msl,
		p: p850,
		...sums,
		g: gust,
		types,
		temp: warmth,
		...sea,
		...air,
		u,
		v,
	};
}

// CAMS forecast of dust and particles (Open-Meteo air quality), as ug/m3 * 10
async function fetchAir(
	points: { lat: number; lon: number }[],
	times: number[],
	fetcher: typeof fetch,
	pauseMs: number,
) {
	const names = { dust: "dust", pm10: "pm10", pm25: "pm2_5" } as const;
	const frames = () => times.map(() => new Array<number>(points.length).fill(-32768));
	const air = { dust: frames(), pm10: frames(), pm25: frames() };

	for (let start = 0; start < points.length; start += BATCH) {
		const batch = points.slice(start, start + BATCH);
		const params = new URLSearchParams({
			latitude: batch.map((point) => point.lat).join(","),
			longitude: batch.map((point) => point.lon).join(","),
			hourly: Object.values(names).join(","),
			timeformat: "unixtime",
			timezone: "GMT",
			forecast_days: "5",
		});
		const response = await fetcher(
			`https://air-quality-api.open-meteo.com/v1/air-quality?${params}`,
			{
				next: { revalidate: 10_800 },
			} as RequestInit,
		);

		if (!response.ok) throw new Error(`Open-Meteo air quality answered ${response.status}`);

		const body = await response.json();
		const places = (Array.isArray(body) ? body : [body]) as {
			hourly: Record<string, (number | null)[]>;
		}[];

		places.forEach((place, offset) => {
			const index = new Map(place.hourly.time.map((time, i) => [Number(time), i]));

			times.forEach((time, f) => {
				for (const key of ["dust", "pm10", "pm25"] as const) {
					const value = place.hourly[names[key]]?.[index.get(time) ?? -1];
					if (typeof value === "number")
						air[key][f][start + offset] = Math.round(Math.min(value, 3000) * 10);
				}
			});
		});

		if (pauseMs > 0) await new Promise((resolve) => setTimeout(resolve, pauseMs));
	}

	return air;
}

// wave height and direction (Open-Meteo marine). The height over land is filled from the
// nearest sea for smooth blending, and a land mask says where not to paint it.
async function fetchSea(
	points: { lat: number; lon: number }[],
	times: number[],
	fetcher: typeof fetch,
) {
	const frames = () => times.map(() => new Array<number>(points.length).fill(0));
	const sea = { wave: frames(), waveU: frames(), waveV: frames(), land: points.map(() => 10) };

	for (let start = 0; start < points.length; start += BATCH) {
		const batch = points.slice(start, start + BATCH);
		const params = new URLSearchParams({
			latitude: batch.map((point) => point.lat).join(","),
			longitude: batch.map((point) => point.lon).join(","),
			hourly: "wave_height,wave_direction",
			timeformat: "unixtime",
			timezone: "GMT",
			forecast_days: "5",
			cell_selection: "nearest",
		});
		const response = await fetcher(`https://marine-api.open-meteo.com/v1/marine?${params}`);

		if (!response.ok) throw new Error(`Open-Meteo marine answered ${response.status}`);

		const body = await response.json();
		const places = (Array.isArray(body) ? body : [body]) as {
			hourly: Record<string, (number | null)[]>;
		}[];

		places.forEach((place, offset) => {
			const index = new Map(place.hourly.time.map((time, i) => [Number(time), i]));

			times.forEach((time, f) => {
				const i = index.get(time) ?? -1;
				const height = place.hourly.wave_height?.[i];
				const from = place.hourly.wave_direction?.[i];
				if (typeof height !== "number") return;
				sea.land[start + offset] = 0;
				sea.wave[f][start + offset] = Math.round(height * 10);
				// where the waves travel to
				if (typeof from === "number") {
					sea.waveU[f][start + offset] = Math.round(-Math.sin((from * Math.PI) / 180) * 10);
					sea.waveV[f][start + offset] = Math.round(-Math.cos((from * Math.PI) / 180) * 10);
				}
			});
		});
	}

	const cols = Math.round((GRID.lon1 - GRID.lon0) / GRID.step) + 1;
	for (const frame of sea.wave) {
		const known = sea.land.map((land) => land === 0);
		for (let pass = 0; pass < 6; pass += 1) {
			const before = [...known];
			frame.forEach((_, i) => {
				if (before[i]) return;
				const near = [i - 1, i + 1, i - cols, i + cols].filter((n) => before[n]);
				if (!near.length) return;
				frame[i] = Math.round(near.reduce((sum, n) => sum + frame[n], 0) / near.length);
				known[i] = true;
			});
		}
	}

	return sea;
}

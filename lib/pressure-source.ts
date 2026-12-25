import type { PressureData } from "@/lib/pressure-grid";

// Where the pressure and wind of the 3D map come from: the Open-Meteo forecast API, which gives
// the open data of the ECMWF model (IFS, 0.25°) for any list of points, for free, without a key,
// for non-commercial use, under the CC BY 4.0 licence (the credit is on the map).
//
// A grid of points over Europe and the North Atlantic is asked for in a few requests. The model
// is run four times a day, so the answer is kept for three hours.

export const GRID = { lat0: 24, lat1: 72, lon0: -30, lon1: 60, step: 3 } as const;
const BATCH = 120; // points per request: a longer address would be too long
const FRAMES = 17; // every 3 hours, for 48 hours
const MISSING = -32768;

type Hourly = Record<string, number[] | undefined>;
type Place = { hourly?: Hourly };

export const gridPoints = () => {
	const points: { lat: number; lon: number }[] = [];

	for (let lat = GRID.lat0; lat <= GRID.lat1; lat += GRID.step) {
		for (let lon = GRID.lon0; lon <= GRID.lon1; lon += GRID.step) points.push({ lat, lon });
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
	kind: "msl" | "t850" | "z500" | "zero" | "rain",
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
	kind: "msl" | "t850" | "z500" | "zero" | "rain" = "msl",
): Promise<PressureData> {
	const points = gridPoints();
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

	const rows = Math.round((GRID.lat1 - GRID.lat0) / GRID.step) + 1;
	const cols = Math.round((GRID.lon1 - GRID.lon0) / GRID.step) + 1;
	const frame = () => indexes.map(() => new Array<number>(rows * cols).fill(MISSING));
	const msl = frame();
	const u = frame();
	// on the temperature map, the sea level pressure is kept too, for the highs and lows
	const p850 = kind === "t850" || kind === "z500" ? frame() : undefined;
	const v = frame();
	const sums =
		kind === "rain" ? { r3: frame(), s3: frame(), r6: frame(), s6: frame() } : undefined;

	places.forEach((place, pointIndex) => {
		const hourly = place.hourly;

		if (!hourly) return;

		const pressure = pick(
			hourly,
			kind === "zero"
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
				: kind === "z500"
					? "wind_speed_500hPa"
					: kind === "t850"
						? "wind_speed_850hPa"
						: "wind_speed_10m",
		);
		const direction = pick(
			hourly,
			kind === "zero"
				? "wind_direction_700hPa"
				: kind === "z500"
					? "wind_direction_500hPa"
					: kind === "t850"
						? "wind_direction_850hPa"
						: "wind_direction_10m",
		);

		const sea = pick(hourly, "pressure_msl");

		const wet = pick(hourly, "precipitation");
		const white = pick(hourly, "snowfall");

		indexes.forEach((hour, f) => {
			if (sums && wet) {
				for (const span of [3, 6] as const) {
					let rain = 0;
					let snow = 0;
					for (let h = Math.max(0, hour - span + 1); h <= hour; h += 1) {
						rain += Number(wet[h] ?? 0);
						// 7 cm of snow hold about 10 mm of water
						snow += Number(white?.[h] ?? 0) / 0.7;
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
						(kind === "zero" ? 0.1 : kind === "z500" ? 1 : 10),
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

	return {
		updated: new Date(now).toISOString(),
		model: model ?? "best_match",
		lat0: GRID.lat0,
		lon0: GRID.lon0,
		step: GRID.step,
		rows,
		cols,
		times: indexes.map((hour) => times[hour]),
		msl,
		p: p850,
		...sums,
		u,
		v,
	};
}

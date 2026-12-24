import { estimateSnowLevel, type SnowInput } from "@/lib/snow-level";
import type { SnowMapData } from "@/lib/snow-map";

// Where the numbers of the snow map come from: the same open ECMWF data as the pressure map
// (Open-Meteo, free for non-commercial use, CC BY 4.0), asked for a grid over Greece with the
// temperature and humidity at the ground and at 925/850/700/500 hPa, and the precipitation.
// The snow estimator is run for every point and time, so that only the result is sent.
//
// 10 variables are asked for, which is what one request of the service counts as one call.

export const SNOW_GRID = { lat0: 34, lat1: 42, lon0: 19, lon1: 30, step: 0.5 } as const;
const BATCH = 100;
const FRAMES = 17; // every 3 hours, for 48 hours
const MISSING = -32768;
const LAPSE = 0.0065;

type Hourly = Record<string, number[] | undefined>;
type Place = { elevation?: number; hourly?: Hourly };

const VARIABLES = [
	"temperature_2m",
	"dew_point_2m",
	"temperature_925hPa",
	"temperature_850hPa",
	"temperature_700hPa",
	"temperature_500hPa",
	"relative_humidity_850hPa",
	"relative_humidity_700hPa",
	"precipitation",
	"geopotential_height_850hPa",
];

export const snowGridPoints = () => {
	const points: { lat: number; lon: number }[] = [];

	for (let lat = SNOW_GRID.lat0; lat <= SNOW_GRID.lat1 + 1e-9; lat += SNOW_GRID.step) {
		for (let lon = SNOW_GRID.lon0; lon <= SNOW_GRID.lon1 + 1e-9; lon += SNOW_GRID.step) {
			points.push({ lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 });
		}
	}

	return points;
};

const pick = (hourly: Hourly, name: string): number[] | undefined =>
	hourly[name] ?? hourly[Object.keys(hourly).find((key) => key.startsWith(name)) ?? ""];

async function fetchBatch(
	batch: { lat: number; lon: number }[],
	fetcher: typeof fetch,
	model: string | null,
): Promise<Place[]> {
	const params = new URLSearchParams({
		latitude: batch.map((point) => point.lat).join(","),
		longitude: batch.map((point) => point.lon).join(","),
		hourly: VARIABLES.join(","),
		timeformat: "unixtime",
		timezone: "GMT",
		forecast_days: "4",
	});

	if (model) params.set("models", model);

	const response = await fetcher(`https://api.open-meteo.com/v1/forecast?${params}`, {
		next: { revalidate: 21_600 },
	} as RequestInit);

	if (!response.ok) throw new Error(`Open-Meteo answered ${response.status}`);

	const body = (await response.json()) as Place | Place[];

	return Array.isArray(body) ? body : [body];
}

const athensHour = (unix: number) =>
	Number(
		new Intl.DateTimeFormat("en-GB", {
			timeZone: "Europe/Athens",
			hour: "2-digit",
			hourCycle: "h23",
		}).format(new Date(unix * 1000)),
	);

/**
 * The snow estimator at one point and time. The surface is brought down to sea level, so that
 * the heights found (snow, rain, settling) hold for any terrain height in the area; levels that
 * would lie under the ground of the model are left out.
 */
export function columnAt(
	place: Place,
	hour: number,
	unix: number,
): {
	snow: number;
	rain: number;
	acc: number;
	spread: number;
	ice: number;
	warm: number;
	t0: number;
	lapse: number;
	pr: number;
} | null {
	const h = place.hourly;

	if (!h) return null;

	const value = (name: string) => {
		const v = pick(h, name)?.[hour];

		return typeof v === "number" && Number.isFinite(v) ? v : undefined;
	};

	const elevation = place.elevation ?? 0;
	const t2 = value("temperature_2m");

	if (t2 === undefined) return null;

	const td2 = value("dew_point_2m");
	const z850 = value("geopotential_height_850hPa");
	const z850m = z850 ?? 1457 + elevation * 0;
	const t0 = t2 + LAPSE * elevation;
	const td0 = td2 === undefined ? undefined : Math.min(t0, td2 + 0.002 * elevation);
	// a level under the ground of the model holds nothing real
	const above = (heightOfLevel: number) => elevation + 80 < heightOfLevel;
	const t850 = above(z850m) ? value("temperature_850hPa") : undefined;

	// The profile starts 100 m under the sea, so that heights below sea level are not all squeezed
	// into 0 (snow and rain limits that are both under the ground would then look the same).
	const input: SnowInput = {
		surfaceElevation: -100,
		t2m: t0 + LAPSE * 100,
		td2m: td0 === undefined ? undefined : Math.min(t0 + LAPSE * 100, td0 + 0.2),
		t925: above(z850m - 690) ? value("temperature_925hPa") : undefined,
		t850,
		t700: value("temperature_700hPa"),
		t500: value("temperature_500hPa"),
		rh850: t850 === undefined ? undefined : value("relative_humidity_850hPa"),
		rh700: value("relative_humidity_700hPa"),
		z850: z850 !== undefined && t850 !== undefined ? z850 / 10 : undefined,
		precipitation: value("precipitation"),
		hour: athensHour(unix),
		month: new Date(unix * 1000).getUTCMonth() + 1,
	};

	// z850 only means something together with T850
	const result = estimateSnowLevel(input, true);

	if (!result.ok) return null;

	const lapse =
		t850 !== undefined && z850m > 300
			? Math.min(9, Math.max(4.5, ((t0 - t850) / z850m) * 1000))
			: 6.5;

	return {
		snow: result.snowLevel,
		rain: result.rainLevel,
		acc: result.accumulationLevel,
		spread: Math.max(50, result.high - result.snowLevel),
		ice: Math.round((result.ice?.probability ?? 1) * 100),
		warm: result.warmLayer ? 1 : 0,
		t0: Math.round(t0 * 10),
		lapse: Math.round(lapse * 10),
		pr: Math.round(Math.max(0, input.precipitation ?? 0) * 10),
	};
}

/** Builds the snow grid: the heights of snow, sleet and settling at every point, for 48 hours in steps of 3. */
export async function buildSnowData(
	fetcher: typeof fetch = fetch,
	now = Date.now(),
	pauseMs = 500,
): Promise<SnowMapData> {
	const points = snowGridPoints();
	const places: Place[] = [];
	let model: string | null = "ecmwf_ifs025";

	for (let i = 0; i < points.length; i += BATCH) {
		const batch = points.slice(i, i + BATCH);

		try {
			places.push(...(await fetchBatch(batch, fetcher, model)));
		} catch (error) {
			if (String(error).includes("429")) throw error;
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

	const times = places[0].hourly ? pick(places[0].hourly, "time") : undefined;

	if (!times || times.length < 24) throw new Error("No hours in the answer");

	const nowSeconds = Math.floor(now / 1000);
	let start = -1;

	times.forEach((time, index) => {
		if (time <= nowSeconds && time % 10_800 === 0) start = index;
	});

	if (start < 0) start = times.findIndex((time) => time % 10_800 === 0);

	const indexes: number[] = [];

	for (let k = 0; k < FRAMES && start + 3 * k < times.length; k += 1) indexes.push(start + 3 * k);

	const rows = Math.round((SNOW_GRID.lat1 - SNOW_GRID.lat0) / SNOW_GRID.step) + 1;
	const cols = Math.round((SNOW_GRID.lon1 - SNOW_GRID.lon0) / SNOW_GRID.step) + 1;
	const make = () => indexes.map(() => new Array<number>(rows * cols).fill(MISSING));
	const out = {
		snow: make(),
		rain: make(),
		acc: make(),
		spread: make(),
		ice: make(),
		warm: make(),
		t0: make(),
		lapse: make(),
		pr: make(),
	};

	places.forEach((place, pointIndex) => {
		indexes.forEach((hour, f) => {
			const column = columnAt(place, hour, times[hour]);

			if (!column) return;

			for (const key of Object.keys(out) as (keyof typeof out)[])
				out[key][f][pointIndex] = column[key];
		});
	});

	return {
		updated: new Date(now).toISOString(),
		model: model ?? "best_match",
		lat0: SNOW_GRID.lat0,
		lon0: SNOW_GRID.lon0,
		step: SNOW_GRID.step,
		rows,
		cols,
		times: indexes.map((hour) => times[hour]),
		elev: places.map((place) => Math.round(place.elevation ?? 0)),
		...out,
	};
}

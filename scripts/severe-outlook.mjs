// Computes the severe weather map and saves it. Run by .github/workflows/severe-outlook.yml.
import { readFileSync } from "node:fs";
import { toUnits } from "../lib/outlook/geo.ts";
import { build, COLS, ROWS } from "../lib/severe.ts";

// the order in which scripts/severe-download.py writes severe.bin
const VARS = [
	"cape",
	"convective_inhibition",
	"precipitation",
	"temperature_2m",
	"dew_point_2m",
	"wind_speed_10m",
	"wind_direction_10m",
	"wind_speed_850hPa",
	"wind_direction_850hPa",
	"temperature_700hPa",
	"temperature_500hPa",
	"wind_speed_700hPa",
	"wind_direction_700hPa",
	"wind_speed_500hPa",
	"wind_direction_500hPa",
	"convective_precipitation",
	"temperature_850hPa",
	"relative_humidity_700hPa",
];
const MODELS = ["icon_seamless", "ecmwf_ifs025", "gfs_seamless"];

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: key } = process.env;
if (!SUPABASE_URL || !key) throw new Error("SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing");

const { times } = JSON.parse(readFileSync("severe.json", "utf8"));
const file = readFileSync("severe.bin");
const values = new Float32Array(file.buffer, file.byteOffset, file.length / 4);
const points = COLS * ROWS;
const hourly = Array.from({ length: points }, (_, p) => {
	const point = { time: times };
	VARS.forEach((name, v) => {
		MODELS.forEach((model, m) => {
			const from = ((v * MODELS.length + m) * points + p) * times.length;
			point[`${name}_${model}`] = values.subarray(from, from + times.length);
		});
	});
	return point;
});
const data = build(hourly, toUnits);
const missing = data.days.flatMap((d, i) => (d.missing ? [i + 1] : []));
if (missing.length) console.log("not enough model data for day", missing.join(", "));
// nothing to show at all: fail, so the previous map stays and GitHub reports the run
if (missing.length === data.days.length) throw new Error("no day has enough model data");

async function request(path, method, body, prefer) {
	const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
		method,
		headers: {
			apikey: key,
			Authorization: `Bearer ${key}`,
			"Content-Type": "application/json",
			...(prefer && { Prefer: prefer }),
		},
		body: body && JSON.stringify(body),
	});
	if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
	return response;
}

// Scheduled runs belong to a slot: the map shows at 09:00 or 21:00 UTC, or at once when the
// run is later than that. Manual runs show at once and leave the scheduled maps alone.
const now = new Date();
const hour = 3600000;
const half = 12 * hour;
const slot = new Date(Math.floor((now.getTime() - 8 * hour) / half) * half + 9 * hour);
const release_at = (process.env.SCHEDULED === "true" ? slot : now).toISOString();

// GitHub's own schedule is only a backup: it does nothing when the slot already has its map
if (process.env.BACKUP === "true") {
	const found = await request(
		`severe_outlook?select=release_at&release_at=eq.${release_at}`,
		"GET",
	);
	// drafts are included, because this key sees every row
	if ((await found.json()).length) {
		console.log("the slot already has a map, visible from", release_at);
		process.exit(0);
	}
}

// a second scheduled run for the same release time replaces the first
await request("severe_outlook", "POST", { release_at, data }, "resolution=merge-duplicates");
// the archive keeps the first map of each day 1, so later runs never rewrite a forecast
const day = new Date(data.start * 1000).toISOString().slice(0, 10);
// a day 1 without data is never archived, so a later run can still fill the date
if (!data.days[0].missing) {
	await request(
		"severe_outlook_archive",
		"POST",
		{ day, data, release_at },
		"resolution=ignore-duplicates",
	);
}
const old = new Date(now.getTime() - 7 * 86400000).toISOString();
await request(`severe_outlook?release_at=lt.${old}`, "DELETE");
console.log("saved, visible from", release_at);

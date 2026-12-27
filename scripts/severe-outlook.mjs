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

async function save(table, row, onDuplicate) {
	const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
		method: "POST",
		headers: {
			apikey: key,
			Authorization: `Bearer ${key}`,
			"Content-Type": "application/json",
			Prefer: `resolution=${onDuplicate}-duplicates`,
		},
		body: JSON.stringify(row),
	});
	if (!response.ok) throw new Error(`${table}: ${response.status} ${await response.text()}`);
}

await save("severe_outlook", { id: 1, data, updated_at: data.issued }, "merge");
// the archive keeps the first map of each day 1, so later runs never rewrite a forecast
const day = new Date(data.start * 1000).toISOString().slice(0, 10);
await save("severe_outlook_archive", { day, data }, "ignore");
console.log("saved", data.issued);

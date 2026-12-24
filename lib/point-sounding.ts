// The forecast sounding of one point (Open-Meteo), written as the table the sounding parser reads.
const LEVELS = [1000, 975, 950, 925, 900, 850, 800, 700, 600, 500, 400, 300, 250, 200];
const NAMES = ["temperature", "dew_point", "geopotential_height", "wind_speed", "wind_direction"];
const SURFACE = [
	"temperature_2m",
	"dew_point_2m",
	"surface_pressure",
	"wind_speed_10m",
	"wind_direction_10m",
	"precipitation",
];

export function soundingUrl(lat: number, lon: number) {
	const params = new URLSearchParams({
		latitude: lat.toFixed(2),
		longitude: lon.toFixed(2),
		hourly: [...SURFACE, ...LEVELS.flatMap((p) => NAMES.map((n) => `${n}_${p}hPa`))].join(","),
		wind_speed_unit: "kn",
		timeformat: "unixtime",
		forecast_days: "4",
	});
	return `https://api.open-meteo.com/v1/forecast?${params}`;
}

export type PointForecast = {
	elevation: number;
	hourly: Record<string, (number | null)[]>;
};

export function toSounding(body: PointForecast, unix: number) {
	const h = body.hourly;
	let i = 0;
	h.time.forEach((t, index) => {
		if (Math.abs((t as number) - unix) < Math.abs((h.time[i] as number) - unix)) i = index;
	});
	const at = (name: string) => h[name]?.[i] ?? null;
	const rows: (number | null)[][] = [
		[
			at("surface_pressure"),
			body.elevation,
			at("temperature_2m"),
			at("dew_point_2m"),
			at("wind_direction_10m"),
			at("wind_speed_10m"),
		],
	];
	for (const p of LEVELS) {
		const z = at(`geopotential_height_${p}hPa`);
		// levels under the ground are not part of the column
		if (p >= (at("surface_pressure") ?? 0) || z === null || z <= body.elevation) continue;
		rows.push([
			p,
			z,
			at(`temperature_${p}hPa`),
			at(`dew_point_${p}hPa`),
			at(`wind_direction_${p}hPa`),
			at(`wind_speed_${p}hPa`),
		]);
	}
	const table = rows
		.filter((row) => row.every((value) => value !== null))
		.map((row) => row.join(","));

	return {
		text: ["PRES,HGHT,TEMP,DWPT,DRCT,SKNT", ...table].join("\n"),
		time: h.time[i] as number,
		precipitation: at("precipitation"),
	};
}

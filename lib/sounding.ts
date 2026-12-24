import { dewPointFromHumidity, humidityFromDewPoint, type SoundingPoint } from "@/lib/snow-level";

// Reads a sounding (the numbers behind a skew-T diagram) from text: the University of Wyoming
// TEXT:LIST page, its CSV, SHARPpy files, and any table with a pressure, a temperature and a
// dew point or humidity column. A picture of a diagram cannot be read reliably, but every site
// that draws one also gives these numbers.

export type SoundingValues = {
	surfaceElevation?: number;
	t2m?: number;
	td2m?: number;
	rh2m?: number;
	t925?: number;
	t850?: number;
	rh850?: number;
	t700?: number;
	rh700?: number;
	t500?: number;
	td850?: number;
	td700?: number;
	windDirection500?: number;
	windSpeed500Kmh?: number;
	/** dam */
	z850?: number;
	/** dam */
	z500?: number;
	windDirection?: number;
	windSpeedKmh?: number;
};

export type ParsedSounding =
	| { ok: false; error: string }
	| {
			ok: true;
			points: SoundingPoint[];
			values: SoundingValues;
			/** what was read and how, for the visitor */
			notes: string[];
	  };

type Row = {
	p?: number;
	z?: number;
	t?: number;
	td?: number;
	rh?: number;
	dir?: number;
	speed?: number;
};

const MISSING = new Set([-9999, -999, -99, 9999, 99999, 999999, -9999.9, -999.9, -99.9]);

const toNumber = (text: string | undefined): number | undefined => {
	if (text === undefined) return undefined;

	const clean = text.trim().replace(",", ".");

	if (clean === "" || clean === "-" || /^[-+]?nan$/i.test(clean)) return undefined;

	const value = Number(clean);

	return Number.isFinite(value) && !MISSING.has(value) ? value : undefined;
};

const COLUMN_NAMES: Record<keyof Row, string[]> = {
	p: ["pres", "press", "pressure", "p", "hpa", "pressure_hpa", "plev"],
	z: ["hght", "height", "hgt", "z", "gph", "alt", "altitude", "geopotential", "hght_m"],
	t: ["temp", "tmp", "t", "temperature", "tair", "temp_c"],
	td: ["dwpt", "dewpt", "dwpc", "td", "dew", "dewpoint", "dpt", "dewpoint_c"],
	rh: ["relh", "rh", "humidity", "rhum"],
	dir: ["drct", "wdir", "dir", "direction", "winddir", "wd"],
	speed: ["sknt", "wspd", "speed", "spd", "ws", "windspeed", "wspeed", "sped"],
};

const KNOT_NAMES = new Set(["sknt"]);

function columnFor(name: string): keyof Row | undefined {
	const key = name.toLowerCase().replace(/[^a-z0-9_]/g, "");

	for (const [field, names] of Object.entries(COLUMN_NAMES) as [keyof Row, string[]][]) {
		if (names.includes(key)) return field;
	}

	return undefined;
}

// Removes the page around a table copied from a web page.
const clean = (text: string) =>
	text
		.replace(/<[^>]+>/g, "\n")
		.replace(/&nbsp;/g, " ")
		.replace(/\r/g, "")
		.split("\n");

function parseSharppy(lines: string[], notes: string[]): Row[] | null {
	const start = lines.findIndex((line) => line.trim().toUpperCase() === "%RAW%");

	if (start < 0) return null;

	const rows: Row[] = [];

	for (const line of lines.slice(start + 1)) {
		if (line.trim().toUpperCase() === "%END%") break;

		const cells = line.split(",");

		if (cells.length < 4) continue;

		// pressure, height, temperature, dew point, wind direction, wind speed in knots
		rows.push({
			p: toNumber(cells[0]),
			z: toNumber(cells[1]),
			t: toNumber(cells[2]),
			td: toNumber(cells[3]),
			dir: toNumber(cells[4]),
			speed: (toNumber(cells[5]) ?? Number.NaN) * 1.852,
		});
	}

	notes.push("Μορφή SHARPpy: η ένταση του ανέμου θεωρήθηκε σε κόμβους.");

	return rows;
}

function parseTable(lines: string[], notes: string[]): Row[] | null {
	// the header is the first line with a pressure and a temperature column
	let headerAt = -1;
	let separator: "csv" | "space" = "space";

	for (let i = 0; i < Math.min(lines.length, 60); i += 1) {
		const cells = lines[i].includes(",") ? lines[i].split(",") : lines[i].trim().split(/\s+/);
		const fields = cells.map((cell) => columnFor(cell));

		if (fields.includes("p") && fields.includes("t")) {
			headerAt = i;
			separator = lines[i].includes(",") ? "csv" : "space";
			break;
		}
	}

	if (headerAt < 0) return null;

	const header = lines[headerAt];
	const names = separator === "csv" ? header.split(",") : header.trim().split(/\s+/);
	const fields = names.map((name) => columnFor(name));

	// units may follow the header ("hPa m C C % ... knot")
	const unitLine = lines[headerAt + 1] ?? "";
	const unitCells = separator === "csv" ? unitLine.split(",") : unitLine.trim().split(/\s+/);
	const hasUnits =
		unitCells.length >= 3 && unitCells.every((cell) => Number.isNaN(Number(cell.trim())));
	const units = hasUnits ? unitCells.map((cell) => cell.trim().toLowerCase()) : [];

	const speedIndex = fields.indexOf("speed");
	const speedName = names[speedIndex]?.toLowerCase().replace(/[^a-z]/g, "") ?? "";
	const speedUnit = speedIndex >= 0 ? (units[speedIndex] ?? "") : "";
	const speedFactor =
		speedUnit.includes("knot") || speedUnit === "kt" || KNOT_NAMES.has(speedName)
			? 1.852
			: speedUnit.includes("m/s") || speedUnit === "ms"
				? 3.6
				: speedUnit.includes("km")
					? 1
					: speedUnit.includes("mph")
						? 1.609
						: 3.6;

	if (speedIndex >= 0 && !speedUnit && !KNOT_NAMES.has(speedName)) {
		notes.push("Δεν βρέθηκε μονάδα για τον άνεμο: θεωρήθηκε σε m/s.");
	}

	// University of Wyoming text: fixed-width columns, and a blank means "missing"
	const fixedWidth = separator === "space" && /^\s*PRES\b/i.test(header);
	const ends: number[] = [];

	if (fixedWidth) {
		for (const match of header.matchAll(/\S+/g)) ends.push((match.index ?? 0) + match[0].length);
	}

	const rows: Row[] = [];

	for (let i = headerAt + (hasUnits ? 2 : 1); i < lines.length; i += 1) {
		const line = lines[i];

		if (!line.trim() || /^[\s-]+$/.test(line)) continue;
		if (/[A-Za-z]{3,}/.test(line.replace(/e[+-]?\d+/gi, ""))) {
			// the table has ended (station information follows)
			if (rows.length > 3) break;
			continue;
		}

		let cells: (string | undefined)[];

		if (separator === "csv") {
			cells = line.split(",");
		} else if (fixedWidth && line.length >= ends[0]) {
			cells = ends.map((end, index) => line.slice(index === 0 ? 0 : ends[index - 1], end));
		} else {
			cells = line.trim().split(/\s+/);
		}

		const row: Row = {};

		fields.forEach((field, index) => {
			if (!field) return;

			const value = toNumber(cells[index]);

			if (value !== undefined) row[field] = value;
		});

		if (row.speed !== undefined) row.speed *= speedFactor;

		if (row.p !== undefined) rows.push(row);
	}

	return rows;
}

// the value at a pressure, straight lines in the logarithm of the pressure
function atPressure(
	points: SoundingPoint[],
	level: number,
	pick: (point: SoundingPoint) => number | undefined,
): number | undefined {
	for (let i = 1; i < points.length; i += 1) {
		const upper = points[i];
		const lower = points[i - 1];

		if (lower.p >= level && upper.p <= level) {
			const a = pick(lower);
			const b = pick(upper);

			if (a === undefined || b === undefined) return undefined;
			if (lower.p === upper.p) return a;

			const fraction = Math.log(lower.p / level) / Math.log(lower.p / upper.p);

			return a + (b - a) * fraction;
		}
	}

	return undefined;
}

const round = (value: number | undefined, decimals: number) =>
	value === undefined ? undefined : Math.round(value * 10 ** decimals) / 10 ** decimals;

export function parseSounding(text: string): ParsedSounding {
	if (!text.trim()) return { ok: false, error: "Δεν επικολλήθηκε τίποτα." };

	const notes: string[] = [];
	const lines = clean(text);
	const rows = parseSharppy(lines, notes) ?? parseTable(lines, notes);

	if (!rows) {
		return {
			ok: false,
			error:
				"Δεν βρέθηκε πίνακας ηχητικού. Χρειάζεται μια γραμμή τίτλων με πίεση (PRES) και θερμοκρασία (TEMP), και από κάτω τις τιμές, όπως το δίνει το University of Wyoming.",
		};
	}

	// units and gaps
	const kelvin = rows.some((row) => (row.t ?? 0) > 100);
	const pascals = rows.some((row) => (row.p ?? 0) > 2000);

	let points: SoundingPoint[] = [];
	const extras: { z?: number; dir?: number; speed?: number }[] = [];

	for (const row of rows) {
		if (row.p === undefined || row.t === undefined) continue;

		const p = pascals ? row.p / 100 : row.p;
		const t = kelvin ? row.t - 273.15 : row.t;
		const td = row.td !== undefined ? (kelvin ? row.td - 273.15 : row.td) : undefined;

		if (p < 150 || p > 1100 || t < -90 || t > 60) continue;

		points.push({
			p,
			z: row.z ?? Number.NaN,
			t,
			td,
			rh: row.rh ?? (td !== undefined ? humidityFromDewPoint(t, Math.min(td, t)) : undefined),
		});
		extras.push({ z: row.z, dir: row.dir, speed: row.speed });
	}

	// the lowest level first
	const order = points.map((_, index) => index).sort((a, b) => points[b].p - points[a].p);
	points = order.map((index) => points[index]);
	const sortedExtras = order.map((index) => extras[index]);

	const unique = points.filter((point, index) => index === 0 || point.p < points[index - 1].p);

	if (unique.length < 6) {
		return {
			ok: false,
			error: "Βρέθηκαν λιγότερα από 6 επίπεδα με πίεση και θερμοκρασία: δεν αρκούν για ηχητικό.",
		};
	}

	points = unique;

	if (kelvin) notes.push("Οι θερμοκρασίες ήταν σε Kelvin και μετατράπηκαν σε °C.");
	if (pascals) notes.push("Η πίεση ήταν σε Pa και μετατράπηκε σε hPa.");

	// heights that are missing are worked out from the pressure and the temperatures given
	if (points.some((point) => !Number.isFinite(point.z))) {
		notes.push("Δεν υπήρχαν ύψη: υπολογίστηκαν από την πίεση και τη θερμοκρασία.");

		let z = Number.isFinite(points[0].z) ? points[0].z : 0;

		points[0] = { ...points[0], z };

		for (let i = 1; i < points.length; i += 1) {
			const mean = (points[i].t + points[i - 1].t) / 2;

			z += 29.27 * (mean + 273.15) * Math.log(points[i - 1].p / points[i].p);
			points[i] = { ...points[i], z: Number.isFinite(points[i].z) ? points[i].z : z };
		}
	}

	const surface = points[0];

	if (surface.p < 700) {
		return {
			ok: false,
			error:
				"Το χαμηλότερο επίπεδο έχει πίεση κάτω από 700 hPa: δεν μοιάζει με ηχητικό από το έδαφος.",
		};
	}

	const values: SoundingValues = {
		surfaceElevation: round(surface.z, 0),
		t2m: round(surface.t, 1),
		td2m: surface.td !== undefined ? round(Math.min(surface.td, surface.t), 1) : undefined,
		rh2m: surface.rh !== undefined && surface.td === undefined ? round(surface.rh, 0) : undefined,
	};

	const at = (level: number, pick: (point: SoundingPoint) => number | undefined) =>
		level < surface.p ? atPressure(points, level, pick) : undefined;

	values.t925 = round(
		at(925, (point) => point.t),
		1,
	);
	values.t850 = round(
		at(850, (point) => point.t),
		1,
	);
	values.t700 = round(
		at(700, (point) => point.t),
		1,
	);
	values.t500 = round(
		at(500, (point) => point.t),
		1,
	);
	values.rh850 = round(
		at(850, (point) => point.rh),
		0,
	);
	values.rh700 = round(
		at(700, (point) => point.rh),
		0,
	);

	const dewAt = (level: number) =>
		round(
			at(
				level,
				(point) =>
					point.td ??
					(point.rh !== undefined ? dewPointFromHumidity(point.t, point.rh) : undefined),
			),
			1,
		);
	values.td850 = dewAt(850);
	values.td700 = dewAt(700);
	// the wind of the level closest to 500 hPa, if there is one within 30 hPa of it
	const upper = points
		.map((point, index) => ({ off: Math.abs(point.p - 500), wind: sortedExtras[index] }))
		.filter((e) => e.off <= 30 && e.wind?.dir !== undefined && Number.isFinite(e.wind.speed))
		.sort((a, b) => a.off - b.off)[0]?.wind;
	if (upper) {
		values.windDirection500 = round(upper.dir, 0);
		values.windSpeed500Kmh = round(upper.speed, 0);
	}

	const z850 = at(850, (point) => point.z);
	const z500 = at(500, (point) => point.z);

	values.z850 = z850 !== undefined ? round(z850 / 10, 0) : undefined;
	values.z500 = z500 !== undefined ? round(z500 / 10, 0) : undefined;

	// the wind at the lowest level that has one
	const windAt = sortedExtras.findIndex(
		(extra) => extra.dir !== undefined && extra.speed !== undefined && !Number.isNaN(extra.speed),
	);

	if (windAt >= 0) {
		values.windDirection = round(sortedExtras[windAt].dir, 0);
		values.windSpeedKmh = round(sortedExtras[windAt].speed, 0);
	}

	const missing = (
		[
			["925 hPa", values.t925],
			["850 hPa", values.t850],
			["700 hPa", values.t700],
			["500 hPa", values.t500],
		] as const
	)
		.filter(([, value]) => value === undefined)
		.map(([name]) => name);

	if (missing.length > 0) {
		notes.push(`Το ηχητικό δεν έχει τιμές για: ${missing.join(", ")}.`);
	}

	if (points.every((point) => point.td === undefined && point.rh === undefined)) {
		notes.push("Δεν υπάρχει υγρασία ή σημείο δρόσου στο ηχητικό.");
	}

	return { ok: true, points, values, notes };
}

/** The fields of the tool, as the text that is typed in them. */
export function soundingToFields(values: SoundingValues): Record<string, string> {
	const fields: Record<string, string> = {};

	for (const [key, value] of Object.entries(values)) {
		if (value !== undefined) fields[key === "windSpeedKmh" ? "windSpeed" : key] = String(value);
	}

	return fields;
}

export { dewPointFromHumidity };

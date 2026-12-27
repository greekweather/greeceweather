// Experimental severe weather outlook for Europe, in the format of the SPC convective outlooks:
// days 1–5, 09Z to 09Z. Severe means hail of 2 cm, gusts of 90 km/h or a tornado; significant
// means hail of 5 cm, gusts of 120 km/h or an F2 tornado. Storms in Europe need less CAPE.
const LON0 = -12.5;
const LAT0 = 34;
const STEP = 0.25;
export const COLS = 221;
export const ROWS = 145;

type Hazard = "tornado" | "wind" | "hail";
export type Kind = "cat" | "any" | "rain" | Hazard;
export type Level = { min: number; label: string; color: string; line: string };

// the outline is a darker shade of the fill
const shade = (color: string) =>
	`#${[1, 3, 5]
		.map((i) =>
			Math.round(Number.parseInt(color.slice(i, i + 2), 16) * 0.65)
				.toString(16)
				.padStart(2, "0"),
		)
		.join("")}`;
const level = (min: number, label: string, color: string): Level => ({
	min,
	label,
	color,
	line: shade(color),
});
const prob = (min: number, color: string) => level(min, `${min}%`, color);
export const LEVELS: Record<Kind, Level[]> = {
	cat: [
		level(1, "Καταιγίδες (TSTM)", "#8fd67f"),
		level(2, "1 · Marginal", "#3f8f4a"),
		level(3, "2 · Slight", "#ffe066"),
		level(4, "3 · Enhanced", "#ffa366"),
		level(5, "4 · Moderate", "#e06666"),
		level(6, "5 · High", "#ee99ee"),
	],
	tornado: [
		prob(2, "#008b00"),
		prob(5, "#8b4726"),
		prob(10, "#ffc800"),
		prob(15, "#ff0000"),
		prob(30, "#ff00ff"),
		prob(45, "#912cee"),
		prob(60, "#104e8b"),
	],
	wind: [
		prob(5, "#8b4726"),
		prob(15, "#ffc800"),
		prob(30, "#ff0000"),
		prob(45, "#ff00ff"),
		prob(60, "#912cee"),
	],
	hail: [
		prob(5, "#8b4726"),
		prob(15, "#ffc800"),
		prob(30, "#ff0000"),
		prob(45, "#ff00ff"),
		prob(60, "#912cee"),
	],
	// percent of the excessive rain threshold
	rain: [
		level(50, "Χαμηλός", "#66a366"),
		level(75, "Μέτριος", "#ffe066"),
		level(100, "Υψηλός", "#e06666"),
		level(150, "Ακραίος", "#ee99ee"),
	],
	any: [prob(5, "#8b4726"), prob(15, "#ffc800"), prob(30, "#ff0000"), prob(45, "#ff00ff")],
};

/** The maps SPC issues for each day (0 = day 1). */
export function kindsFor(day: number): Kind[] {
	if (day < 2) return ["cat", "tornado", "wind", "hail", "rain"];
	return day === 2 ? ["cat", "any", "rain"] : ["any", "rain"];
}

// weights: ICON leads on shear and wind, ECMWF and GFS on instability and rain
const MODELS = ["icon_seamless", "ecmwf_ifs025", "gfs_seamless"];
const INSTABILITY = [0.2, 0.4, 0.4];
const DYNAMIC = [0.5, 0.25, 0.25];
// the further ahead, the less certain: the same setup gives lower probabilities
const LEAD = [1, 0.85, 0.7, 0.5, 0.35];

export type Hourly = Record<string, ArrayLike<number>> & { time: number[] };
export type Area = { paths: string[]; hatch: string };
export type Outlook = { issued: string; start: number; days: Partial<Record<Kind, Area>>[] };

const clamp = (v: number) => Math.min(1, Math.max(0, v));

function blend(h: Hourly, name: string, i: number, weights: number[]): number | null {
	let sum = 0;
	let total = 0;
	MODELS.forEach((model, m) => {
		const value = h[`${name}_${model}`]?.[i];
		if (value === undefined || Number.isNaN(value)) return;
		sum += value * weights[m];
		total += weights[m];
	});
	return total ? sum / total : null;
}

// wind (u, v in m/s) at a level, averaged over the models
function wind(h: Hourly, level: string, i: number): [number, number] {
	let u = 0;
	let v = 0;
	let total = 0;
	MODELS.forEach((model, m) => {
		const speed = h[`wind_speed_${level}_${model}`]?.[i];
		const dir = h[`wind_direction_${level}_${model}`]?.[i];
		if (speed === undefined || dir === undefined || Number.isNaN(speed + dir)) return;
		const rad = (dir * Math.PI) / 180;
		u -= speed * Math.sin(rad) * DYNAMIC[m];
		v -= speed * Math.cos(rad) * DYNAMIC[m];
		total += DYNAMIC[m];
	});
	return total ? [u / total, v / total] : [0, 0];
}

// linear interpolation in a table of [ingredient, probability]
function curve(x: number, table: [number, number][]): number {
	const n = table.findIndex(([at]) => x < at);
	if (n < 0) return table[table.length - 1][1];
	if (n === 0) return table[0][1];
	const [x0, y0] = table[n - 1];
	const [x1, y1] = table[n];
	return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
}

export type Setup = {
	cape: number;
	cin: number;
	rain: number;
	t2: number;
	td2: number;
	t700: number;
	t500: number;
	/** 10 m, 850, 700 and 500 hPa */
	winds: [number, number][];
	/** 0–1: a front, dry line or convergence zone nearby */
	boundary?: number;
};

// excessive rain: √(1200 × hours) mm, never less than 60 mm
export const rainThreshold = (hours: number) => Math.max(60, Math.sqrt(1200 * hours));

// largest share (%) of the threshold reached in a window that ends inside [from, to),
// for each model on its own and then averaged
function rainRatio(h: Hourly, from: number, to: number): number {
	let sum = 0;
	let total = 0;
	MODELS.forEach((model, m) => {
		const rain = h[`precipitation_${model}`];
		if (!rain || !Array.from(rain).some(Number.isFinite)) return;
		let best = 0;
		h.time.forEach((time, end) => {
			if (time <= from || time > to) return;
			let amount = 0;
			// steps of 3 hours, up to 24 hours
			for (let n = 1; n <= 8 && end - n + 1 >= 0; n++) {
				amount += (rain[end - n + 1] || 0) * backBuilding(h, end - n + 1);
				best = Math.max(best, (100 * amount) / rainThreshold(3 * n));
			}
		});
		sum += best * INSTABILITY[m];
		total += INSTABILITY[m];
	});
	return total ? sum / total : 0;
}

/** Probabilities (%) of a thunderstorm and of each hazard near a point. */
export function assess({ cape, cin, rain, t2, td2, t700, t500, winds, boundary = 0 }: Setup) {
	const [w0, w850, w700, w500] = winds;
	const su = w500[0] - w0[0];
	const sv = w500[1] - w0[1];
	const deep = Math.hypot(su, sv);

	// storm-relative helicity up to 850 hPa, for a right-moving supercell (Bunkers)
	const mean = (axis: 0 | 1) => (w0[axis] + w850[axis] + w700[axis] + w500[axis]) / 4;
	const cx = mean(0) + (deep ? (7.5 * sv) / deep : 0);
	const cy = mean(1) - (deep ? (7.5 * su) / deep : 0);
	const srh = Math.max(0, (w850[0] - cx) * (w0[1] - cy) - (w0[0] - cx) * (w850[1] - cy));

	const lcl = 125 * Math.max(0, t2 - td2);
	const vapour = 6.112 * Math.exp((17.67 * td2) / (td2 + 243.5));
	const mixing = (622 * vapour) / (1000 - vapour);
	const lapse = (t700 - t500) / 2.6;

	// significant hail parameter
	let ship =
		(cape *
			Math.min(13.6, Math.max(11, mixing)) *
			lapse *
			Math.max(5.5, -t500) *
			Math.min(27, deep)) /
		42e6;
	if (deep < 7) ship = 0;
	ship *= clamp(cape / 1300) * clamp(lapse / 5.8);

	// significant tornado parameter, approximated from the levels available
	const stp =
		deep < 12.5
			? 0
			: (cape / 1200) *
				clamp((2000 - lcl) / 1000) *
				(srh / 180) *
				Math.min(1.5, deep / 20) *
				clamp((200 - cin) / 150);

	const storm =
		clamp(cape / 500) * clamp(0.15 + rain / 2) * clamp(1.2 - (cin * (1 - 0.5 * boundary)) / 200);
	const gusts = 15 + 15 * clamp((t2 - td2) / 15) + 30 * clamp((Math.hypot(...w700) - 12) / 18);

	// high-end setups: strong instability, shear and hail parameter together
	const extreme = storm * clamp(ship - 1) * clamp((deep - 14) / 10) * clamp((cape - 1500) / 1500);

	// storms growing into a squall line: shear in the lowest 3 km and widespread heavy rain
	const line =
		clamp((Math.hypot(w700[0] - w0[0], w700[1] - w0[1]) - 8) / 6) *
		clamp((rain - 1) / 4 + 0.5 * boundary) *
		clamp(cape / 1500);

	return {
		storm: storm * 100,
		// environments that favour significant events (EF2+, 120 km/h+, 5 cm+)
		sig: {
			tornado: stp >= 2,
			wind: (deep >= 25 && cape >= 1500) || Math.hypot(...w700) >= 28,
			hail: ship >= 1.5,
		},
		tornado:
			storm *
			curve(stp * (1 + 0.5 * boundary), [
				[0, 0],
				[0.3, 2],
				[1, 5],
				[3, 10],
				[5, 15],
				[9, 30],
			]),
		wind: Math.max(
			60 * extreme,
			// strong-flow gales need lift and rain, not much instability
			45 * clamp((Math.hypot(...w700) - 18) / 12) * clamp(cape / 200) * clamp(0.15 + rain / 2),
			45 * storm * line,
			storm *
				Math.max(
					clamp((deep - 5) / 15) * clamp(cape / 1200) * gusts,
					// cool season: little CAPE, but a very strong flow aloft
					45 * clamp((Math.hypot(...w700) - 18) / 12) * clamp(cape / 200),
				),
		),
		hail: Math.max(
			60 * extreme,
			storm *
				curve(ship, [
					[0, 0],
					[0.5, 5],
					[0.8, 15],
					[1.8, 30],
					[4, 45],
					[6, 60],
				]),
		),
	};
}

// a front or dry line shows as a jump in dew point or as converging wind between grid points
function boundaryAt(hourly: Hourly[], n: number, i: number): number {
	const col = n % COLS;
	const near = (m: number) => (hourly[m]?.time.length ? hourly[m] : hourly[n]);
	const west = near(col > 7 ? n - 8 : n);
	const east = near(col < COLS - 8 ? n + 8 : n);
	const south = near(n - 8 * COLS);
	const north = near(n + 8 * COLS);
	const here = blend(hourly[n], "dew_point_2m", i, INSTABILITY) ?? 0;
	const jump = Math.max(
		...[west, east, south, north].map((h) =>
			Math.abs(here - (blend(h, "dew_point_2m", i, INSTABILITY) ?? here)),
		),
	);
	const inflow =
		(wind(west, "10m", i)[0] -
			wind(east, "10m", i)[0] +
			wind(south, "10m", i)[1] -
			wind(north, "10m", i)[1]) /
		2;
	return Math.max(clamp((jump - 3) / 5), clamp((inflow - 2) / 5));
}

// back-building: moist inflow much faster than the wind that steers the storms
function backBuilding(h: Hourly, i: number): number {
	const low = Math.hypot(...wind(h, "850hPa", i));
	const mid = wind(h, "700hPa", i);
	const high = wind(h, "500hPa", i);
	const steering = Math.hypot(mid[0] + high[0], mid[1] + high[1]) / 2;
	const cape = blend(h, "cape", i, INSTABILITY) ?? 0;
	return (
		1 + 0.5 * clamp((low - steering - 5) / 10) * clamp((8 - steering) / 4) * clamp(cape / 1000)
	);
}

function risk(h: Hourly, i: number, boundary: number) {
	const get = (name: string, fallback: number) => blend(h, name, i, INSTABILITY) ?? fallback;
	return assess({
		boundary,
		cape: get("cape", 0),
		cin: Math.abs(get("convective_inhibition", 0)),
		rain: get("precipitation", 0),
		t2: get("temperature_2m", 20),
		td2: get("dew_point_2m", 5),
		t700: get("temperature_700hPa", 0),
		t500: get("temperature_500hPa", -15),
		winds: [wind(h, "10m", i), wind(h, "850hPa", i), wind(h, "700hPa", i), wind(h, "500hPa", i)],
	});
}

// SPC probability to category table, with the significant (hatched) upgrades
type Sig = { tornado: boolean; wind: boolean; hail: boolean };
function category(storm: number, tornado: number, wind: number, hail: number, sig: Sig): number {
	// the lowest probabilities for Marginal, Slight, Enhanced, Moderate and High
	const by = (p: number, limits: number[]) =>
		limits.reduce((best, min, n) => (p >= min ? n + 2 : best), 0);
	return Math.max(
		storm >= 10 ? 1 : 0,
		by(tornado, sig.tornado ? [2, 5, 10, 15, 30] : [2, 5, 10, 30, 60]),
		by(wind, sig.wind ? [5, 15, 30, 45, 60] : [5, 15, 30, 60]),
		by(hail, sig.hail ? [5, 15, 30, 45] : [5, 15, 30]),
	);
}

type ToUnits = (lon: number, lat: number) => readonly [number, number];

/** Computes the map from the model data of every grid point and returns the drawn areas. */
// how far (km) a model storm may really be from where the model has it, for days 1–5
const REACH = [40, 60, 80, 110, 140];

/**
 * Each point takes the highest value found around it. Within the reach the value counts in full;
 * further out it fades, so the areas get wider edges but their peaks do not change.
 */
export function spread(values: number[], reach: number, fade = true): number[] {
	const kmLat = 111 * STEP;
	const limit = fade ? reach * 2 : reach;
	const out = values.slice();
	for (let r = 0; r < ROWS; r++) {
		const kmLon = kmLat * Math.cos(((LAT0 + r * STEP) * Math.PI) / 180);
		const around: [number, number, number][] = [];
		for (let dr = -Math.floor(limit / kmLat); dr <= limit / kmLat; dr++) {
			for (let dc = -Math.floor(limit / kmLon); dc <= limit / kmLon; dc++) {
				const km = Math.hypot(dr * kmLat, dc * kmLon);
				if (km > limit) continue;
				const beyond = Math.max(0, km - reach) / (0.6 * reach);
				around.push([dr, dc, Math.exp(-beyond * beyond)]);
			}
		}
		// from each point with a signal outwards
		for (let c = 0; c < COLS; c++) {
			const value = values[r * COLS + c];
			if (value <= 0) continue;
			for (const [dr, dc, weight] of around) {
				const row = r + dr;
				const col = c + dc;
				if (row < 0 || row >= ROWS || col < 0 || col >= COLS) continue;
				const n = row * COLS + col;
				out[n] = Math.max(out[n], value * weight);
			}
		}
	}
	return out;
}

export function build(hourly: Hourly[], toUnits: ToUnits): Outlook {
	// days run from 09Z to 09Z; day 1 is today's from the 08:17 run onwards
	const start = Math.floor((Date.now() / 1000 - 8 * 3600) / 86400) * 86400 + 9 * 3600;
	const sig: Record<Kind, number[]>[] = [];
	const days = LEAD.map((lead, day) => {
		const marks: Record<Kind, number[]> = {
			cat: [],
			any: [],
			rain: [],
			tornado: [],
			wind: [],
			hail: [],
		};
		sig.push(marks);
		const out: Record<Kind, number[]> = {
			cat: [],
			any: [],
			rain: [],
			tornado: [],
			wind: [],
			hail: [],
		};
		// 1: what the models give at each point itself
		const empty = () => new Array<number>(COLS * ROWS).fill(0);
		const raw = {
			storm: empty(),
			tornado: empty(),
			wind: empty(),
			hail: empty(),
			rain: empty(),
			flood: empty(),
		};
		const flags = { tornado: empty(), wind: empty(), hail: empty() };
		const from = start + day * 86400;
		for (const [n, h] of hourly.entries()) {
			let before = 0;
			h.time.forEach((time, i) => {
				if (time < from || time >= from + 86400) return;
				const now = risk(h, i, boundaryAt(hourly, n, i));
				// heavy rain counts for thunderstorms only when they happen at the same time:
				// likely storms with enough instability, or mostly convective rain
				const storm = Math.max(before, now.storm);
				before = now.storm;
				if (storm >= 40) {
					const cape = blend(h, "cape", i, INSTABILITY) ?? 0;
					const total = blend(h, "precipitation", i, INSTABILITY) ?? 0;
					const convective = blend(h, "convective_precipitation", i, INSTABILITY) ?? 0;
					if (cape >= 500 || (total > 0 && convective >= 0.5 * total)) {
						const ratio = rainRatio(h, time - 1, time) * (0.6 + 0.4 * lead);
						raw.flood[n] = Math.max(raw.flood[n], ratio);
					}
				}
				for (const key of ["storm", "tornado", "wind", "hail"] as const) {
					raw[key][n] = Math.max(raw[key][n], now[key] * (key === "storm" ? 1 : lead));
				}
				if (now.sig.tornado && now.tornado * lead >= 2) flags.tornado[n] = 1;
				if (now.sig.wind && now.wind * lead >= 5) flags.wind[n] = 1;
				if (now.sig.hail && now.hail * lead >= 5) flags.hail[n] = 1;
			});
			raw.rain[n] = rainRatio(h, from, from + 86400) * (0.6 + 0.4 * lead);
		}

		// 2: a model can put a storm in the wrong place, so spread every value around its point
		const near = {
			storm: spread(raw.storm, REACH[day]),
			tornado: spread(raw.tornado, REACH[day]),
			wind: spread(raw.wind, REACH[day]),
			hail: spread(raw.hail, REACH[day]),
			rain: spread(raw.rain, REACH[day]),
			flood: spread(raw.flood, REACH[day]),
		};
		const hatched = {
			tornado: spread(flags.tornado, REACH[day], false),
			wind: spread(flags.wind, REACH[day], false),
			hail: spread(flags.hail, REACH[day], false),
		};

		// 3: the maps
		for (let n = 0; n < COLS * ROWS; n++) {
			const tornado = near.tornado[n];
			const wind = near.wind[n];
			const hail = near.hail[n];
			// storms with extreme rain: at most Enhanced (30 %)
			const flood = near.flood[n];
			const wet = flood >= 200 ? 30 : flood >= 100 ? 15 : flood >= 75 ? 5 : 0;
			const any = Math.max(tornado, wind, hail, wet);
			const strong = {
				tornado: hatched.tornado[n] > 0,
				wind: hatched.wind[n] > 0,
				hail: hatched.hail[n] > 0,
			};
			out.rain.push(near.rain[n]);
			out.tornado.push(tornado);
			out.wind.push(wind);
			out.hail.push(hail);
			// days 4 and 5 have only the 15 % and 30 % areas
			out.any.push(day < 3 ? any : any >= 30 ? 30 : any >= 15 ? 15 : 0);
			const level = Math.max(
				category(near.storm[n], tornado, wind, hail, strong),
				flood >= 200 ? 4 : flood >= 100 ? 3 : flood >= 75 ? 2 : 0,
			);
			out.cat.push(day < 2 ? level : Math.min(level, 5));

			// hatching is drawn on days 1–3 only
			const any3 = strong.tornado || strong.wind || strong.hail;
			marks.cat.push(day < 3 && any3 ? 100 : 0);
			marks.tornado.push(strong.tornado ? 100 : 0);
			marks.wind.push(strong.wind ? 100 : 0);
			marks.hail.push(strong.hail ? 100 : 0);
			marks.any.push(day < 3 && any3 ? 100 : 0);
		}
		return out;
	});

	const drawn = days.map((day, d) => {
		const out: Partial<Record<Kind, Area>> = {};
		for (const kind of kindsFor(d)) {
			const hatched = sig[d][kind];
			out[kind] = {
				paths: areaPaths(day[kind], LEVELS[kind], toUnits),
				hatch: hatched.length ? areaPaths(hatched, [level(50, "", "#000000")], toUnits)[0] : "",
			};
		}
		return out;
	});
	return { issued: new Date().toISOString(), start, days: drawn };
}

type Point = [number, number];

// drops points that are closer than the tolerance to the line between their neighbours
function simplify(line: Point[], tolerance: number): Point[] {
	const [ax, ay] = line[0];
	const [bx, by] = line[line.length - 1];
	const length = Math.hypot(bx - ax, by - ay);
	let far = 0;
	let index = 0;
	for (let i = 1; i < line.length - 1; i++) {
		const [x, y] = line[i];
		const distance = length
			? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / length
			: Math.hypot(x - ax, y - ay);
		if (distance > far) {
			far = distance;
			index = i;
		}
	}
	if (far <= tolerance) return [line[0], line[line.length - 1]];
	return [
		...simplify(line.slice(0, index + 1), tolerance).slice(0, -1),
		...simplify(line.slice(index), tolerance),
	];
}

// closed outlines, in grid units, around the points that reach the limit (marching squares)
function outlines(values: number[], limit: number): Point[][] {
	const at = (c: number, r: number) =>
		c < 0 || r < 0 || c >= COLS || r >= ROWS ? 0 : values[r * COLS + c];
	const points = new Map<string, Point>();
	const links = new Map<string, string[]>();
	const cross = (c1: number, r1: number, c2: number, r2: number) => {
		const key = `${c1},${r1},${c2},${r2}`;
		if (!points.has(key)) {
			const t = (limit - at(c1, r1)) / (at(c2, r2) - at(c1, r1));
			const clip = (v: number, max: number) => Math.min(max, Math.max(0, v));
			points.set(key, [clip(c1 + t * (c2 - c1), COLS - 1), clip(r1 + t * (r2 - r1), ROWS - 1)]);
		}
		return key;
	};

	for (let r = -1; r < ROWS; r++) {
		for (let c = -1; c < COLS; c++) {
			const inside = [at(c, r), at(c + 1, r), at(c + 1, r + 1), at(c, r + 1)].map(
				(v) => v >= limit,
			);
			const edges: string[] = [];
			if (inside[0] !== inside[1]) edges.push(cross(c, r, c + 1, r));
			if (inside[1] !== inside[2]) edges.push(cross(c + 1, r, c + 1, r + 1));
			if (inside[2] !== inside[3]) edges.push(cross(c, r + 1, c + 1, r + 1));
			if (inside[3] !== inside[0]) edges.push(cross(c, r, c, r + 1));
			for (let i = 0; i < edges.length; i += 2) {
				for (const [from, to] of [
					[edges[i], edges[i + 1]],
					[edges[i + 1], edges[i]],
				]) {
					links.set(from, [...(links.get(from) ?? []), to]);
				}
			}
		}
	}

	const rings: Point[][] = [];
	const seen = new Set<string>();
	for (const first of links.keys()) {
		const ring: Point[] = [];
		let key: string | undefined = first;
		while (key && !seen.has(key)) {
			seen.add(key);
			ring.push(points.get(key) as Point);
			key = links.get(key)?.find((next) => !seen.has(next));
		}
		if (ring.length > 3) rings.push(ring);
	}
	return rings;
}

/** One SVG path per level: smooth outlines, drawn one on top of the other. */
export function areaPaths(values: number[], levels: Level[], toUnits: ToUnits): string[] {
	return levels.map((level) =>
		outlines(values, level.min - 0.5)
			.map((ring) => {
				const half = Math.floor(ring.length / 2);
				const short = [
					...simplify(ring.slice(0, half + 1), 0.7).slice(0, -1),
					...simplify([...ring.slice(half), ring[0]], 0.7).slice(0, -1),
				].map(([c, r]) => toUnits(LON0 + c * STEP, LAT0 + r * STEP));
				if (short.length < 3) return "";
				// a curve through the middle of every side rounds the corners
				const text = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;
				const middle = (i: number) => {
					const [x1, y1] = short[i % short.length];
					const [x2, y2] = short[(i + 1) % short.length];
					return text((x1 + x2) / 2, (y1 + y2) / 2);
				};
				const curves = short.map(
					(_, i) => `Q${text(...(short[(i + 1) % short.length] as Point))} ${middle(i + 1)}`,
				);
				return `M${middle(0)}${curves.join("")}z`;
			})
			.join(""),
	);
}

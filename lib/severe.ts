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
export type Level = { min: number; label: string; color: string };

const prob = (min: number, color: string): Level => ({ min, label: `${min}%`, color });
export const LEVELS: Record<Kind, Level[]> = {
	cat: [
		{ min: 1, label: "Καταιγίδες (TSTM)", color: "#c1e9c1" },
		{ min: 2, label: "1 · Marginal", color: "#66a366" },
		{ min: 3, label: "2 · Slight", color: "#ffe066" },
		{ min: 4, label: "3 · Enhanced", color: "#ffa366" },
		{ min: 5, label: "4 · Moderate", color: "#e06666" },
		{ min: 6, label: "5 · High", color: "#ee99ee" },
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
		{ min: 50, label: "Χαμηλός", color: "#66a366" },
		{ min: 75, label: "Μέτριος", color: "#ffe066" },
		{ min: 100, label: "Υψηλός", color: "#e06666" },
		{ min: 150, label: "Ακραίος", color: "#ee99ee" },
	],
	any: [prob(5, "#8b4726"), prob(15, "#ffc800"), prob(30, "#ff0000"), prob(45, "#ff00ff")],
};

/** What each category means, for the guide under the map. */
export const GUIDE = [
	[
		"Αναμένονται καταιγίδες, με μικρή πιθανότητα ισχυρών φαινομένων.",
		"Κεραυνοί, έντονη βροχή κατά τόπους, τοπικά μικρό χαλάζι ή δυνατές ριπές.",
		"Πρόσεχε τους κεραυνούς σε ανοιχτούς χώρους και στη θάλασσα.",
	],
	[
		"Μεμονωμένα ισχυρά φαινόμενα. Πιθανότητα από 5% για χαλάζι ή ανέμους, 2% για ανεμοστρόβιλο.",
		"Λίγες ισχυρές καταιγίδες, συνήθως σύντομες: χαλάζι γύρω στα 2 cm ή ριπές 90 km/h.",
		"Παρακολούθησε την εξέλιξη του καιρού.",
	],
	[
		"Σκόρπια ισχυρά φαινόμενα. Πιθανότητα από 15% για χαλάζι ή ανέμους, 5% για ανεμοστρόβιλο.",
		"Οργανωμένες καταιγίδες με χαλάζι 2–4 cm, ζημιογόνες ριπές και ίσως κάποιον ανεμοστρόβιλο.",
		"Μάζεψε αντικείμενα που παρασύρονται και προστάτευσε το όχημά σου.",
	],
	[
		"Αρκετά ισχυρά φαινόμενα. Πιθανότητα από 30% για χαλάζι ή ανέμους, 10% για ανεμοστρόβιλο.",
		"Επίμονες ή οργανωμένες καταιγίδες, τοπικά με χαλάζι άνω των 5 cm και εκτεταμένες ζημιές.",
		"Περιόρισε τις μετακινήσεις την ώρα των καταιγίδων.",
	],
	[
		"Πολλά ισχυρά φαινόμενα, ορισμένα πολύ ισχυρά.",
		"Μακρόβιες υπερκυτταρικές καταιγίδες ή γραμμές καταιγίδων: πολύ μεγάλο χαλάζι, ριπές άνω των 120 km/h, ανεμοστρόβιλοι.",
		"Να έχεις σχέδιο για ασφαλές καταφύγιο και να ακολουθείς τις επίσημες προειδοποιήσεις.",
	],
	[
		"Εξαιρετική και σπάνια κατάσταση με εκτεταμένα, πολύ ισχυρά φαινόμενα.",
		"Ισχυροί ανεμοστρόβιλοι ή καταστροφική γραμμή καταιγίδων (derecho) σε μεγάλη περιοχή.",
		"Μείνε σε ανθεκτικό κτίριο, μακριά από παράθυρα, και ακολούθησε τις αρχές.",
	],
];

export const RAIN_GUIDE = [
	["Η βροχή φτάνει τοπικά το 50–75% του ορίου.", "Συσσώρευση νερού σε δρόμους."],
	["Η βροχή φτάνει τοπικά το 75–100% του ορίου.", "Τοπικές πλημμύρες, ρέματα που φουσκώνουν."],
	["Η βροχή ξεπερνά το όριο.", "Ξαφνικές πλημμύρες, κατολισθήσεις, διακοπές στις μετακινήσεις."],
	["Η βροχή ξεπερνά το όριο τουλάχιστον κατά 50%.", "Σοβαρές και εκτεταμένες πλημμύρες."],
];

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
		for (const [n, h] of hourly.entries()) {
			const max = { storm: 0, tornado: 0, wind: 0, hail: 0 };
			const strong = { tornado: false, wind: false, hail: false };
			h.time.forEach((time, i) => {
				if (time < start + day * 86400 || time >= start + (day + 1) * 86400) return;
				const now = risk(h, i, boundaryAt(hourly, n, i));
				for (const key of Object.keys(max) as (keyof typeof max)[]) {
					max[key] = Math.max(max[key], now[key]);
				}
				strong.tornado ||= now.sig.tornado && now.tornado * lead >= 2;
				strong.wind ||= now.sig.wind && now.wind * lead >= 5;
				strong.hail ||= now.sig.hail && now.hail * lead >= 5;
			});
			const tornado = max.tornado * lead;
			const wind = max.wind * lead;
			const hail = max.hail * lead;
			const any = Math.max(tornado, wind, hail);
			const from = start + day * 86400;
			out.rain.push(rainRatio(h, from, from + 86400) * (0.6 + 0.4 * lead));
			out.tornado.push(tornado);
			out.wind.push(wind);
			out.hail.push(hail);
			// days 4 and 5 have only the 15 % and 30 % areas
			out.any.push(day < 3 ? any : any >= 30 ? 30 : any >= 15 ? 15 : 0);
			const level = category(max.storm, tornado, wind, hail, strong);
			out.cat.push(day < 2 ? level : Math.min(level, 5));

			// hatching is drawn on days 1–3 only
			const any3 = strong.tornado || strong.wind || strong.hail;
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
				hatch: hatched.length
					? areaPaths(hatched, [{ min: 50, label: "", color: "" }], toUnits)[0]
					: "",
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

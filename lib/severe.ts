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
		level(2, "1 · Οριακή", "#3f8f4a"),
		level(3, "2 · Μικρή", "#ffe066"),
		level(4, "3 · Αυξημένη", "#ffa366"),
		level(5, "4 · Μέτρια", "#e06666"),
		level(6, "5 · Υψηλή", "#ee99ee"),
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
	if (day < 2) return ["cat", "tornado", "wind", "hail"];
	return day === 2 ? ["cat", "any"] : ["any"];
}

// weights: ICON leads on shear and wind, ECMWF and GFS on instability and rain
const MODELS = ["icon_seamless", "ecmwf_ifs025", "gfs_seamless"];
const INSTABILITY = [0.2, 0.4, 0.4];
const DYNAMIC = [0.5, 0.25, 0.25];
// the further ahead, the less certain: the same setup gives lower probabilities
const LEAD = [1, 0.85, 0.7, 0.5, 0.35];

export type Hourly = Record<string, ArrayLike<number>> & { time: number[] };
/** hatch: the areas of CIG 1 and above, 2 and above, and 3 */
export type Area = { paths: string[]; hatch: string[] };
/** missing: the models did not give enough data, so the empty map of that day means nothing */
export type OutlookDay = Partial<Record<Kind, Area>> & { missing?: boolean };
export type Outlook = { issued: string; start: number; days: OutlookDay[] };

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
	t850?: number;
	rh700?: number;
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

// Downdraft CAPE (J/kg): a saturated parcel from 700 hPa sinks to the ground along a moist
// adiabat; the colder it stays than its surroundings, the harder it falls
export function dcape(t2: number, t850: number, t700: number, rh: number): number {
	const h = Math.min(100, Math.max(5, rh));
	// its starting temperature is the wet bulb (Stull's formula)
	let parcel =
		t700 * Math.atan(0.151977 * Math.sqrt(h + 8.313659)) +
		Math.atan(t700 + h) -
		Math.atan(h - 1.676331) +
		0.00391838 * h ** 1.5 * Math.atan(0.023101 * h) -
		4.686035 +
		273.15;
	let energy = 0;
	for (let p = 700; p < 1000; p += 25) {
		const next = p + 25;
		const vapour = 6.112 * Math.exp((17.67 * (parcel - 273.15)) / (parcel - 29.65));
		const mixing = (0.622 * vapour) / (p - vapour);
		const rise =
			(287 * parcel + 2.5e6 * mixing) /
			(1004 + (2.5e6 ** 2 * mixing * 0.622) / (287 * parcel ** 2));
		parcel += rise * Math.log(next / p);
		const around =
			next <= 850
				? t700 + ((t850 - t700) * (next - 700)) / 150
				: t850 + ((t2 - t850) * (next - 850)) / 150;
		energy += 287 * Math.max(0, around + 273.15 - parcel) * Math.log(next / p);
	}
	return energy;
}

/** Probabilities (%) of a thunderstorm and of each hazard near a point. */
export function assess({
	cape,
	cin,
	rain,
	t2,
	td2,
	t700,
	t500,
	winds,
	boundary = 0,
	t850,
	rh700 = 50,
}: Setup) {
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

	// high-end setups: strong instability, shear and hail parameter together
	const extreme = storm * clamp(ship - 1) * clamp((deep - 14) / 10) * clamp((cape - 1500) / 1500);

	// storms growing into a squall line: shear in the lowest 3 km and widespread heavy rain
	const line =
		clamp((Math.hypot(w700[0] - w0[0], w700[1] - w0[1]) - 8) / 6) *
		clamp((rain - 1) / 4 + 0.5 * boundary) *
		clamp(cape / 1500);

	const flow = Math.hypot(...w700);
	const spin = stp * (1 + 0.5 * boundary);
	// Convective gust: the downdraft's negative buoyancy (DCAPE, about half of it realised)
	// plus the momentum it brings down from 700 hPa
	const energy = dcape(t2, t850 ?? (t2 + t700) / 2, t700, rh700);
	const gust = Math.sqrt(energy + (0.7 * flow) ** 2);
	// the wind a low gives without any storm: mixed down from the surface and 850 hPa
	const background = Math.max(1.6 * Math.hypot(...w0), Math.hypot(...w850));
	// 0 when the storm adds nothing to the low's own wind, 1 when it adds 10 m/s or more
	const downdraft = clamp((gust - background - 3) / 7);
	const organised = 0.5 + 0.5 * clamp((deep - 8) / 12);
	const stormWind =
		downdraft *
		Math.max(
			60 * extreme,
			45 * storm * line,
			storm *
				organised *
				curve(gust, [
					[20, 0],
					[25, 5],
					[29, 15],
					[33, 30],
					[37, 45],
					[42, 60],
				]),
		);

	// conditional intensity groups: how strong a hazard could get, 0 (none) to 3
	const cig = (one: boolean, two: boolean, three: boolean) => (three ? 3 : two ? 2 : one ? 1 : 0);

	return {
		storm: storm * 100,
		cig: {
			tornado: cig(stp >= 2, spin >= 3 && deep >= 20, spin >= 5 && deep >= 25 && lcl < 1200),
			wind: cig(
				downdraft > 0 && deep >= 25 && cape >= 1500,
				downdraft > 0 && cape >= 2500 && deep >= 20 && flow >= 18 && line >= 0.5,
				downdraft > 0 && cape >= 2500 && deep >= 25 && flow >= 18 && lapse >= 7.5,
			),
			hail: cig(
				ship >= 1.5,
				ship >= 3 && deep >= 20 && lapse >= 7,
				ship >= 4 && cape >= 4500 && lapse >= 8,
			),
		},
		// beyond these, CIG 3 is allowed even with a low probability
		exceptional: { tornado: spin >= 10, wind: flow >= 32, hail: ship >= 7 },
		tornado:
			storm *
			curve(spin, [
				[0, 0],
				[0.3, 2],
				[1, 5],
				[3, 10],
				[5, 15],
				[9, 30],
			]),
		stormWind,
		wind: stormWind,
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
		t850: get("temperature_850hPa", get("temperature_2m", 20) - 10),
		rh700: get("relative_humidity_700hPa", 50),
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
type Cig = { tornado: number; wind: number; hail: number };
// category (1 TSTM … 6 High) for each probability step: without CIG, CIG 1, CIG 2, CIG 3
const TABLE: Record<Hazard, [number, number[]][]> = {
	tornado: [
		[2, [2, 2, 3, 3]],
		[5, [3, 3, 4, 4]],
		[10, [3, 4, 4, 4]],
		[15, [4, 4, 5, 5]],
		[30, [4, 5, 6, 6]],
		[45, [4, 5, 6, 6]],
		[60, [4, 6, 6, 6]],
	],
	wind: [
		[5, [2, 2, 3, 3]],
		[15, [3, 3, 4, 4]],
		[30, [4, 4, 5, 5]],
		[45, [4, 5, 5, 6]],
		[60, [4, 5, 6, 6]],
	],
	// hail alone never gives High
	hail: [
		[5, [2, 2, 3, 3]],
		[15, [3, 3, 4, 4]],
		[30, [4, 4, 5, 5]],
		[45, [4, 5, 5, 5]],
		[60, [4, 5, 5, 5]],
	],
};

export function category(
	storm: number,
	tornado: number,
	wind: number,
	hail: number,
	cig: Cig,
): number {
	const of = (hazard: Hazard, p: number) =>
		TABLE[hazard].reduce((best, [min, row]) => (p >= min ? row[cig[hazard]] : best), 0);
	return Math.max(storm >= 10 ? 1 : 0, of("tornado", tornado), of("wind", wind), of("hail", hail));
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

// what a day cannot be drawn without
const NEEDED = [
	"cape",
	"temperature_2m",
	"dew_point_2m",
	"precipitation",
	"wind_speed_850hPa",
	"wind_speed_500hPa",
	"temperature_500hPa",
];

// every needed field must come from at least two models, at 90 % of the points and hours
function hasData(hourly: Hourly[], from: number): boolean {
	return NEEDED.every(
		(name) =>
			MODELS.filter((model) => {
				let seen = 0;
				let total = 0;
				for (const h of hourly) {
					const values = h[`${name}_${model}`];
					h.time.forEach((time, i) => {
						if (time < from || time >= from + 86400) return;
						total++;
						if (Number.isFinite(values?.[i])) seen++;
					});
				}
				return total > 0 && seen >= total * 0.9;
			}).length >= 2,
	);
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
			stormWind: empty(),
		};
		const flags = { tornado: empty(), wind: empty(), hail: empty(), stormWind: empty() };
		const from = start + day * 86400;
		for (const [n, h] of hourly.entries()) {
			h.time.forEach((time, i) => {
				if (time < from || time >= from + 86400) return;
				const now = risk(h, i, boundaryAt(hourly, n, i));
				// only what thunderstorms produce goes on the maps
				if (now.storm < 40) {
					now.wind = 0;
					now.stormWind = 0;
				}
				for (const key of ["storm", "tornado", "wind", "hail", "stormWind"] as const) {
					raw[key][n] = Math.max(raw[key][n], now[key] * (key === "storm" ? 1 : lead));
				}
				// CIG 3 needs some probability, unless the setup is exceptional
				const group = (hazard: keyof Cig, p: number, least: number, three: number) => {
					const value = now.cig[hazard];
					if (p * lead < least) return 0;
					return value === 3 && p * lead < three && !now.exceptional[hazard] ? 2 : value;
				};
				const set = (key: keyof typeof flags, value: number) => {
					flags[key][n] = Math.max(flags[key][n], value);
				};
				set("tornado", group("tornado", now.tornado, 2, 10));
				set("wind", group("wind", now.wind, 5, 45));
				set("hail", group("hail", now.hail, 5, 0));
				// gusts count for the general map only when a thunderstorm produces them
				if (now.storm >= 40) set("stormWind", group("wind", now.stormWind, 5, 45));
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
			stormWind: spread(raw.stormWind, REACH[day]),
		};
		const hatched = {
			tornado: spread(flags.tornado, REACH[day], false),
			wind: spread(flags.wind, REACH[day], false),
			hail: spread(flags.hail, REACH[day], false),
			stormWind: spread(flags.stormWind, REACH[day], false),
		};

		// 3: the maps
		for (let n = 0; n < COLS * ROWS; n++) {
			const tornado = near.tornado[n];
			const wind = near.wind[n];
			const hail = near.hail[n];
			// general risk: thunderstorm hazards only
			const stormWind = near.stormWind[n];
			const any = Math.max(tornado, stormWind, hail);
			// day 3 goes up to CIG 2, days 4 and 5 have none
			const top = day < 2 ? 3 : day === 2 ? 2 : 0;
			const cig = {
				tornado: Math.min(top, hatched.tornado[n]),
				wind: Math.min(top, hatched.stormWind[n]),
				hail: Math.min(top, hatched.hail[n]),
			};
			out.rain.push(near.rain[n]);
			out.tornado.push(tornado);
			out.wind.push(wind);
			out.hail.push(hail);
			// days 4 and 5 have only the 15 % and 30 % areas
			out.any.push(day < 3 ? any : any >= 30 ? 30 : any >= 15 ? 15 : 0);
			const level = category(near.storm[n], tornado, stormWind, hail, cig);
			out.cat.push(day < 2 ? level : Math.min(level, 5));

			marks.cat.push(0);
			marks.any.push(0);
			marks.tornado.push(cig.tornado);
			marks.wind.push(Math.min(top, hatched.wind[n]));
			marks.hail.push(cig.hail);
		}
		return out;
	});

	const drawn = days.map((day, d) => {
		const out: OutlookDay = {};
		if (!hasData(hourly, start + d * 86400)) {
			for (const kind of [...kindsFor(d), "rain" as const]) {
				out[kind] = { paths: [], hatch: [] };
			}
			return { ...out, missing: true };
		}
		for (const kind of [...kindsFor(d), "rain" as const]) {
			const hatched = sig[d][kind];
			out[kind] = {
				paths: areaPaths(day[kind], LEVELS[kind], toUnits),
				hatch: hatched.length
					? areaPaths(
							hatched,
							[1, 2, 3].map((n) => level(n, "", "#000000")),
							toUnits,
						)
					: [],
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

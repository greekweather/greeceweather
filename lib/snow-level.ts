// Estimates the height above which precipitation falls as snow ("snow level") and the height
// above which it starts to settle ("snow cover"), from numbers read off a weather model. Every
// input is optional: the more that is given, the narrower the answer. It is an estimate, NOT a
// forecast, and says so (see `confidence`).
//
// What it is based on, and where the numbers come from:
//   - Snow and rain share the same wet-bulb temperature threshold: half of the precipitation is
//     snow at about +1.0 °C wet-bulb over land (Jennings et al. 2018, 6,883 stations), the
//     lower edge of the melting layer is at +0.8 °C and the upper edge at +0.3 °C (Schauwecker
//     et al. 2017). The wet-bulb temperature is used, not the plain temperature, because dry air
//     lets snow survive at higher temperatures (it cools the flakes as they evaporate).
//   - Snow keeps falling 200 – 400 m below the freezing level before it has melted (about 210 m
//     on average, NWS; 300 – 400 m in the Alps, Fabry and Zawadzki 1995). That is the second,
//     simpler estimate, and it is blended with the first.
//   - Melting snow cools the air under it, and the more precipitation, the more: about 60 m
//     lower for light precipitation, over 300 m for heavy (Minder et al. 2011; Kain et al. 2000).
//   - Settling needs a colder surface than falling: the wet-bulb limit for accumulation is about
//     −0.5 °C for light snowfall and rises to about +0.5 °C for heavy snowfall, which beats the
//     warmth of the ground, and falls in autumn and spring, when the ground is warm.
//   - For Athens the studies of the situations that brought snow (Meteoclub) give T850 of −6 to
//     −7 °C or lower and humidity under 80 – 85% for snow down to sea level: the estimate is
//     tested against that (see the notes at the bottom).
//   - Heights of the pressure levels follow the hypsometric equation. The pressure is taken into
//     account for the wet-bulb temperature (it is lower at 850 hPa than at the ground).
//   - Every set of numbers is also checked for being possible at all: the temperature cannot fall
//     faster with height than the dry adiabat (9.8 K/km), and a 4 km thick layer that is almost
//     isothermal does not occur in a system that gives precipitation.
//   - Snow needs ice in the cloud. The coldest level given stands for the cloud top: at -4 °C
//     there is almost no ice, at -10 °C 50 – 60% of the clouds have some, at -12 °C 70%, at
//     -15 °C 90%, at -20 °C almost all (NWS). Warmer than that: rain, drizzle or freezing drizzle.
//   - The Total Totals index (TT = T850 + Td850 − 2·T500) measures how unstable the column is. A high
//     value means bursts of heavy snow, which cool the air more and settle more easily; a low one
//     means weak, steady precipitation. It also stands in for the precipitation when none is given.
//   - "Difficulty" compares the snow level with the height the visitor cares about, then adds
//     what the situations that really brought snow to Athens show (T850 of -5.5 °C or lower and
//     T500 of -27 to -32 °C in every case of the Meteoclub study), and the season.

export type SnowInput = {
	/** height of the place the surface values belong to, in metres (default 0) */
	surfaceElevation?: number;
	t2m?: number;
	t925?: number;
	t850?: number;
	t700?: number;
	t500?: number;
	/** dew point at 2 m, °C */
	td2m?: number;
	rh2m?: number;
	rh850?: number;
	rh700?: number;
	/** geopotential heights, in DECAMETRES (dam): 146 for 850 hPa, 552 for 500 hPa are typical */
	z850?: number;
	z500?: number;
	/** direction the wind comes FROM, in degrees, and its speed in km/h */
	windDirection?: number;
	windSpeedKmh?: number;
	/** precipitation, mm per hour */
	precipitation?: number;
	/** the height, in metres, at which the visitor wants to know if it will snow (default: the surface) */
	targetElevation?: number;
	/** local hour, 0–23 (fractions allowed) */
	hour?: number;
	/** month, 1–12 */
	month?: number;
};

export type Adjustment = { label: string; meters: number; note: string };

export type Confidence = "good" | "fair" | "low";

export type Issue = { severity: "error" | "warning"; text: string };

export type Feasibility = {
	/** 0 favourable … 5 practically impossible */
	step: number;
	label: string;
	target: number;
	/** why, in order of importance */
	reasons: string[];
	/** how much colder the whole column would have to be for snow at the target height */
	needed: { coolingK: number; t850: number | null; t2m: number | null } | null;
};

export const FEASIBILITY_LABELS = [
	"Ευνοϊκό",
	"Εφικτό, αλλά δύσκολα στρώνει",
	"Οριακό",
	"Δύσκολο",
	"Πολύ δύσκολο",
	"Πρακτικά αδύνατο",
] as const;

export type SnowResult =
	| { ok: false; errors: string[] }
	| {
			ok: true;
			/** where it starts to snow (half of the precipitation is snow), rounded to 50 m */
			snowLevel: number;
			low: number;
			high: number;
			/** where the snow starts to settle on the ground, rounded to 50 m */
			accumulationLevel: number;
			/** it snows down to the height of the surface values */
			snowAtSurface: boolean;
			/** and it also settles there */
			accumulationAtSurface: boolean;
			/** a warm layer lies over cold ground: freezing rain or sleet, not snow */
			warmLayer: boolean;
			/** the numbers cannot belong together: the answer is only a theory */
			impossible: boolean;
			/** the Total Totals index: how unstable the column is; null without T850 and T500 */
			tt: { value: number; vt: number; ct: number; category: string; rateGuess: number } | null;
			/** how likely there is ice in the cloud, from its coldest given level; null when not known */
			ice: { probability: number; coldest: number; verdict: string } | null;
			feasibility: Feasibility;
			/** what is wrong or unusual about the numbers */
			issues: Issue[];
			freezingLevel: number | null;
			wetBulbLevel: number | null;
			adjustments: Adjustment[];
			confidence: Confidence;
			/** things to be careful about, such as a warm layer over cold ground */
			warnings: string[];
			/** what would make the estimate better */
			tips: string[];
			/** facts about how it was calculated, shown under the result */
			notes: string[];
	  };

const R_OVER_G = 287.05 / 9.80665; // metres per kelvin, for the hypsometric equation
const ISA_HEIGHTS = { 925: 762, 850: 1457, 700: 3012, 500: 5574 } as const;
const PRESSURE = { 925: 925, 850: 850, 700: 700, 500: 500 } as const;
const LAPSE = 0.0065; // K per metre, used above the highest level that was given

// wet-bulb limits, in °C
const SNOW_WET_BULB = 1.0; // half of the precipitation is snow
const FREEZING_TO_SNOW_M = 250; // snow still falls this far under the freezing level

const finite = (value: number | undefined): value is number =>
	typeof value === "number" && Number.isFinite(value);

const roundTo = (value: number, step: number) => Math.round(value / step) * step;

/** A number as it is written in Greek text: decimal comma, real minus sign. */
const fmt = (value: number, decimals = 1) =>
	(Math.round(value * 10 ** decimals) / 10 ** decimals)
		.toString()
		.replace(".", ",")
		.replace("-", "−");

// Thickness of the layer between two pressure levels, for a mean temperature in °C.
const thickness = (meanC: number, low: number, high: number) =>
	R_OVER_G * (meanC + 273.15) * Math.log(low / high);

/** Air pressure (hPa) at a height (m), standard atmosphere. */
export function pressureAtHeight(meters: number): number {
	return 1013.25 * (1 - 2.25577e-5 * Math.max(-300, meters)) ** 5.25588;
}

// Saturation vapour pressure over water, hPa (Magnus form).
const saturation = (tempC: number) => 6.1094 * Math.exp((17.625 * tempC) / (tempC + 243.04));

/** Relative humidity (%) from temperature and dew point (°C). */
export function humidityFromDewPoint(tempC: number, dewC: number): number {
	return Math.min(100, Math.max(1, (100 * saturation(dewC)) / saturation(tempC)));
}

/**
 * Wet-bulb temperature (°C) from the temperature, the relative humidity (%) and the pressure
 * (hPa): the temperature a wet thermometer would show. It is found from the psychrometer
 * equation, so the lower pressure at height is accounted for.
 */
export function wetBulb(tempC: number, rh: number, pressureHpa = 1013.25): number {
	const vapour = (Math.min(100, Math.max(1, rh)) / 100) * saturation(tempC);
	const mismatch = (tw: number) =>
		saturation(tw) - 0.00066 * (1 + 0.00115 * tw) * pressureHpa * (tempC - tw) - vapour;

	let low = tempC - 60;
	let high = tempC;

	for (let i = 0; i < 50; i += 1) {
		const middle = (low + high) / 2;

		if (mismatch(middle) > 0) high = middle;
		else low = middle;
	}

	return (low + high) / 2;
}

/**
 * How far melting snow cools the air under it, as metres of lowering of the snow level, for a
 * precipitation of `rate` mm per hour: 60 m at 0.5, 100 m at 1, 170 m at 2, 240 m at 3.5,
 * 280 m at 5, 340 m at 10 (Minder et al. 2011; NWS: 150 – 450 m for heavy precipitation).
 */
export function meltingCooling(rate: number): number {
	return 350 * (1 - Math.exp(-Math.max(0, rate) / 3));
}

/** The wet-bulb temperature at which snow starts to settle: colder for light snowfall. */
export function settlingWetBulb(rate: number): number {
	return -0.5 + 1.0 * (1 - Math.exp(-Math.max(0, rate) / 2));
}

type Point = { z: number; t: number; rh: number; p: number };

/** Dew point (°C) from the temperature and the relative humidity (%), Magnus formula. */
export function dewPointFromHumidity(tempC: number, rh: number): number {
	const a = 17.625;
	const b = 243.04;
	const gamma = Math.log(Math.min(100, Math.max(1, rh)) / 100) + (a * tempC) / (b + tempC);

	return (b * gamma) / (a - gamma);
}

/**
 * The Total Totals index, TT = (T850 − T500) + (Td850 − T500), and what it says about snow:
 * the kind of precipitation to expect and a guess of its rate in mm per hour.
 */
export function totalTotals(t850: number, td850: number, t500: number) {
	const vt = t850 - t500;
	const ct = td850 - t500;
	const value = vt + ct;

	const [category, rateGuess] =
		value < 30
			? ["Πολύ σταθερή στήλη: ασθενής και συνεχής υετός.", 0.3]
			: value < 40
				? ["Σταθερή έως ήπια ασταθής στήλη: κυρίως συνεχής υετός.", 0.7]
				: value < 46
					? ["Μέτρια αστάθεια: ριπές χιονιού και μπόρες.", 1.5]
					: value < 52
						? ["Ασταθής στήλη: έντονες ριπές χιονιού, πιθανό χαλαζόχιονο.", 3]
						: ["Πολύ ασταθής στήλη: χιονοθύελλες, ακόμη και κεραυνοί με χιόνι.", 5];

	return { value, vt, ct, category: category as string, rateGuess: rateGuess as number };
}

/** Chance (0 – 1) that a cloud whose coldest part is at `tempC` contains ice (NWS, Weather 101). */
export function iceProbability(tempC: number): number {
	const table: [number, number][] = [
		[0, 0],
		[-4, 0.03],
		[-10, 0.55],
		[-12, 0.7],
		[-15, 0.9],
		[-20, 0.99],
	];

	if (tempC >= table[0][0]) return 0;
	if (tempC <= table[table.length - 1][0]) return 1;

	for (let i = 1; i < table.length; i += 1) {
		const [t1, p1] = table[i - 1];
		const [t2, p2] = table[i];

		if (tempC >= t2) return p1 + ((p2 - p1) * (tempC - t1)) / (t2 - t1);
	}

	return 1;
}

const monthName = [
	"",
	"Ιανουάριο",
	"Φεβρουάριο",
	"Μάρτιο",
	"Απρίλιο",
	"Μάιο",
	"Ιούνιο",
	"Ιούλιο",
	"Αύγουστο",
	"Σεπτέμβριο",
	"Οκτώβριο",
	"Νοέμβριο",
	"Δεκέμβριο",
];

/** How much harder snow is at `target` metres in this month: 0 – 5 steps, and why. */
function seasonSteps(
	month: number | undefined,
	target: number,
): { steps: number; reason?: string } {
	if (!month || month < 1 || month > 12) return { steps: 0 };

	const name = monthName[month];

	if ([6, 7, 8].includes(month) && target < 2500) {
		return {
			steps: 5,
			reason: `Τον ${name} δεν χιονίζει σε αυτό το υψόμετρο: ακόμη και στα ψηλότερα βουνά της χώρας το χιόνι το καλοκαίρι είναι εξαιρετικά σπάνιο.`,
		};
	}

	if ([5, 9].includes(month) && target < 1500) {
		return { steps: 2, reason: `Τον ${name} το χιόνι κάτω από τα 1.500 m είναι πολύ σπάνιο.` };
	}

	if ([4, 10].includes(month) && target < 1000) {
		return {
			steps: 1,
			reason: `Τον ${name} το χιόνι κάτω από τα 1.000 m είναι σπάνιο: το έδαφος και η θάλασσα είναι ακόμη ζεστά.`,
		};
	}

	if ([3, 11].includes(month) && target < 300) {
		return { steps: 0, reason: `Τον ${name} το χιόνι στα πεδινά είναι λιγότερο συχνό.` };
	}

	return { steps: 0 };
}

// The lowest height where `value(point)` goes from above `threshold` to at or below it. Below
// the lowest point the profile is taken as it is, above the highest it keeps cooling at LAPSE.
function crossing(
	points: Point[],
	value: (point: Point) => number,
	threshold: number,
): { z: number; atSurface: boolean } {
	const first = points[0];

	if (value(first) <= threshold) return { z: first.z, atSurface: true };

	for (let i = 1; i < points.length; i += 1) {
		const a = points[i - 1];
		const b = points[i];
		const va = value(a);
		const vb = value(b);

		if (va > threshold && vb <= threshold) {
			return { z: a.z + ((va - threshold) * (b.z - a.z)) / (va - vb), atSurface: false };
		}
	}

	const top = points[points.length - 1];

	return { z: top.z + (value(top) - threshold) / LAPSE, atSurface: false };
}

type Given = { name: string; z: number; t: number };

// The coldest, deepest guess for how a layer of air cools with height in the lower atmosphere,
// used where the surface or 925 hPa value is missing: taken from the layer above when it is
// known, otherwise the standard 6.5 K/km.
const sensibleLapse = (kPerKm: number) => Math.min(8, Math.max(4.5, kPerKm)) / 1000;

export function estimateSnowLevel(input: SnowInput): SnowResult {
	const errors: string[] = [];
	const check = (name: string, value: number | undefined, min: number, max: number, unit = "") => {
		if (finite(value) && (value < min || value > max)) {
			errors.push(`${name}: η τιμή πρέπει να είναι από ${min} έως ${max}${unit}.`);
		}
	};

	for (const [name, value] of [
		["Θερμοκρασία 2 m", input.t2m],
		["Θερμοκρασία 925 hPa", input.t925],
		["Θερμοκρασία 850 hPa", input.t850],
		["Θερμοκρασία 700 hPa", input.t700],
		["Θερμοκρασία 500 hPa", input.t500],
		["Σημείο δρόσου", input.td2m],
	] as const) {
		check(name, value, -70, 50, " °C");
	}

	for (const [name, value] of [
		["Υγρασία 2 m", input.rh2m],
		["Υγρασία 850 hPa", input.rh850],
		["Υγρασία 700 hPa", input.rh700],
	] as const) {
		check(name, value, 0, 100, "%");
	}

	check("Γεωδυναμικό 850 hPa", input.z850, 50, 250, " dam");
	check("Γεωδυναμικό 500 hPa", input.z500, 400, 650, " dam");
	check("Κατεύθυνση ανέμου", input.windDirection, 0, 360, "°");
	check("Ένταση ανέμου", input.windSpeedKmh, 0, 300, " km/h");
	check("Υετός", input.precipitation, 0, 200, " mm/ώρα");
	check("Ώρα", input.hour, 0, 24);
	check("Υψόμετρο σημείου", input.surfaceElevation, -100, 3000, " m");
	check("Υψόμετρο που σε ενδιαφέρει", input.targetElevation, -100, 3000, " m");

	if (finite(input.td2m) && finite(input.t2m) && input.td2m > input.t2m + 0.5) {
		errors.push("Το σημείο δρόσου δεν μπορεί να είναι υψηλότερο από τη θερμοκρασία.");
	}

	const temps = { 925: input.t925, 850: input.t850, 700: input.t700, 500: input.t500 };
	const coverage = Object.values(temps).filter(finite).length + (finite(input.t2m) ? 1 : 0);

	if (coverage === 0) {
		errors.push("Χρειάζεται τουλάχιστον μία θερμοκρασία (στα 2 m ή σε κάποιο επίπεδο πίεσης).");
	}

	if (errors.length > 0) return { ok: false, errors };

	const surfaceZ = finite(input.surfaceElevation) ? input.surfaceElevation : 0;
	const target = finite(input.targetElevation) ? input.targetElevation : surfaceZ;
	const givenRate = finite(input.precipitation) ? input.precipitation : undefined;

	// instability: the dew point at 850 hPa comes from the humidity given, or is taken as for a day with precipitation
	const tt =
		finite(input.t850) && finite(input.t500)
			? totalTotals(
					input.t850,
					dewPointFromHumidity(input.t850, finite(input.rh850) ? input.rh850 : 92),
					input.t500,
				)
			: null;

	// with no precipitation given, the instability says how heavy it is likely to be
	const rate = givenRate ?? tt?.rateGuess ?? 0;
	const precipitating = rate > 0;
	// the estimate is for a day with precipitation, so the air near it is close to saturated
	const assumedRh = rate >= 2 ? 95 : 92;
	const z850Given = finite(input.z850) ? input.z850 * 10 : undefined;
	const z500Given = finite(input.z500) ? input.z500 * 10 : undefined;
	const month = finite(input.month) ? Math.round(input.month) : undefined;

	// ---- heights of the pressure levels -------------------------------------------------
	const meanOr = (a: number | undefined, b: number | undefined, fallback: number) => {
		const known = [a, b].filter(finite);

		return known.length > 0 ? known.reduce((sum, v) => sum + v, 0) / known.length : fallback;
	};

	const z850 =
		z850Given ??
		(z500Given !== undefined
			? z500Given - thickness(meanOr(input.t850, input.t500, -12), 850, 500)
			: ISA_HEIGHTS[850]);
	const z925 = z850 - thickness(meanOr(input.t925, input.t850, 8), 925, 850);
	const z700 = z850 + thickness(meanOr(input.t850, input.t700, -3), 850, 700);
	const z500 = z500Given ?? z700 + thickness(meanOr(input.t700, input.t500, -14), 700, 500);
	const heights = { 925: z925, 850: z850, 700: z700, 500: z500 };

	// ---- humidity -----------------------------------------------------------------------
	const surfaceRh = finite(input.rh2m)
		? input.rh2m
		: finite(input.td2m) && finite(input.t2m)
			? humidityFromDewPoint(input.t2m, Math.min(input.td2m, input.t2m))
			: undefined;
	const anyRh = finite(surfaceRh) || finite(input.rh850) || finite(input.rh700);

	const rhAt = (level: 925 | 850 | 700 | 500): number => {
		if (level === 850 && finite(input.rh850)) return input.rh850;
		if (level === 700 && finite(input.rh700)) return input.rh700;

		return assumedRh;
	};

	// ---- what was really given, to check it ----------------------------------------------
	const given: Given[] = [];

	if (finite(input.t2m)) given.push({ name: "την επιφάνεια", z: surfaceZ, t: input.t2m });

	for (const level of [925, 850, 700, 500] as const) {
		const t = temps[level];

		if (finite(t)) given.push({ name: `τα ${level} hPa`, z: heights[level], t });
	}

	given.sort((a, b) => a.z - b.z);

	// ---- the profile --------------------------------------------------------------------
	const points: Point[] = [];

	for (const level of [925, 850, 700, 500] as const) {
		const t = temps[level];

		if (finite(t)) {
			points.push({ z: heights[level], t, rh: rhAt(level), p: PRESSURE[level] });
		}
	}

	if (finite(input.t2m)) {
		points.push({
			z: surfaceZ,
			t: input.t2m,
			rh: surfaceRh ?? assumedRh,
			p: pressureAtHeight(surfaceZ),
		});
	} else {
		// no surface value: the lowest level given is carried down to the surface, cooling at the
		// rate of the layer above it when that is known (a steep column above means a steep one below)
		const sorted = [...points].sort((a, b) => a.z - b.z);
		const lowest = sorted[0];
		const next = sorted[1];
		const lapse = next ? sensibleLapse(((lowest.t - next.t) / (next.z - lowest.z)) * 1000) : LAPSE;

		points.push({
			z: surfaceZ,
			t: lowest.t + (lowest.z - surfaceZ) * lapse,
			rh: lowest.rh,
			p: pressureAtHeight(surfaceZ),
		});
	}

	points.sort((a, b) => a.z - b.z);

	// levels below the surface (a high place with a low model level) do not count
	const profile = points.filter((point, index) => index === 0 || point.z > surfaceZ);
	const wetOf = (point: Point) => wetBulb(point.t, point.rh, point.p);

	// ---- settling limit ------------------------------------------------------------------
	const settle = settlingWetBulb(rate);
	const groundWarmth = month
		? (({ 10: -0.5, 11: -0.25, 3: -0.25, 4: -0.5, 5: -0.8, 9: -0.8 } as Record<number, number>)[
				month
			] ?? 0)
		: 0;
	const daytime = finite(input.hour) && input.hour >= 9 && input.hour < 17;
	const sunWarmth = daytime ? -0.2 / (1 + rate) : 0;
	const settleLimit = settle + groundWarmth + sunWarmth;

	// the heights, for a column that is `coolK` colder all the way up
	const evaluate = (coolK: number) => {
		const column =
			coolK === 0 ? profile : profile.map((point) => ({ ...point, t: point.t - coolK }));
		const freezing = crossing(column, (p) => p.t, 0);
		const wet = crossing(column, wetOf, SNOW_WET_BULB);
		const meanRh = column.reduce((sum, p) => sum + p.rh, 0) / column.length;
		const fromFreezing = freezing.z - (FREEZING_TO_SNOW_M + (meanRh < 70 ? 50 : 0));
		const weightWet = anyRh ? 0.7 : 0.4;

		return {
			freezing,
			wet,
			fromFreezing,
			base: weightWet * wet.z + (1 - weightWet) * fromFreezing,
			settling: crossing(column, wetOf, settleLimit),
		};
	};

	const now = evaluate(0);

	// ---- corrections, each rounded to 25 m so that they read like a forecaster's ---------
	const adjustments: Adjustment[] = [];
	let shift = 0;

	const adjust = (label: string, meters: number, note: string) => {
		const rounded = roundTo(meters, 25);

		if (rounded !== 0) {
			adjustments.push({ label, meters: rounded, note });
			shift += rounded;
		}
	};

	if (precipitating) {
		adjust(
			"Ένταση υετού",
			-meltingCooling(rate),
			"Το χιόνι που λιώνει ψύχει τον αέρα από κάτω του: όσο πιο έντονος ο υετός, τόσο χαμηλότερα πέφτει το όριο.",
		);
	}

	if (givenRate !== undefined && tt && tt.value >= 46) {
		adjust(
			"Αστάθεια (δείκτης TT)",
			-(tt.value >= 54 ? 75 : tt.value >= 50 ? 50 : 25),
			`Με TT ${fmt(tt.value, 0)} ο υετός έρχεται σε έντονες ριπές, πιο δυνατές από τον μέσο ρυθμό που έδωσες, και το χιόνι που λιώνει ψύχει περισσότερο τον αέρα.`,
		);
	}

	if (finite(input.hour)) {
		const damp = 1 / (1 + rate);

		adjust(
			"Ώρα της ημέρας",
			50 * Math.cos(((input.hour - 15) * 2 * Math.PI) / 24) * damp,
			"Με ασθενή υετό, το απόγευμα η επιφάνεια ζεσταίνεται και το όριο ανεβαίνει λίγο· τη νύχτα κατεβαίνει.",
		);
	}

	if (finite(input.windDirection) && finite(input.windSpeedKmh) && input.windSpeedKmh >= 15) {
		const toward = Math.cos(((input.windDirection - 30) * Math.PI) / 180);

		if (Math.abs(toward) >= 0.4) {
			adjust(
				"Μεταφορά αέρα (τάση)",
				-Math.min(75, input.windSpeedKmh * 1.5) * Math.sign(toward),
				toward > 0
					? "Ψυχρός αέρας από βορρά ή ανατολή: το όριο τείνει να κατέβει ακόμη."
					: "Ζεστός αέρας από νότο ή δύση: το όριο τείνει να ανέβει.",
			);
		}
	}

	const snowRaw = now.base + shift;
	const snowAtSurface = now.wet.atSurface && snowRaw <= surfaceZ;
	const snowLevel = Math.max(surfaceZ, snowRaw);

	// settling uses the same cooling and trend, but not the time of day (it is in its limit)
	const settleShift = adjustments
		.filter((adjustment) => adjustment.label !== "Ώρα της ημέρας")
		.reduce((sum, adjustment) => sum + adjustment.meters, 0);
	const accumulationRaw = now.settling.z + settleShift;
	const accumulationAtSurface = now.settling.atSurface && accumulationRaw <= surfaceZ;
	const accumulationLevel = Math.max(snowLevel, accumulationRaw, surfaceZ);

	// ---- is it possible at all? ----------------------------------------------------------
	const issues: Issue[] = [];
	const issue = (severity: Issue["severity"], text: string) => issues.push({ severity, text });

	for (let i = 1; i < given.length; i += 1) {
		const low = given[i - 1];
		const high = given[i];
		const km = (high.z - low.z) / 1000;

		if (km <= 0) continue;

		const gamma = (low.t - high.t) / km;
		const surfaceLayer = i === 1 && low.name === "την επιφάνεια";
		const label = `Ανάμεσα σε ${low.name} και ${high.name}`;

		if (gamma > (surfaceLayer ? 12 : 9.8)) {
			issue(
				"error",
				`${label} η θερμοκρασία πέφτει ${fmt(gamma)} °C ανά km, πάνω από το όριο της ξηρής αδιαβατικής (9,8 °C/km): δεν γίνεται στη φύση.`,
			);
		} else if (gamma > (surfaceLayer ? 9.8 : 8.5)) {
			issue(
				"warning",
				surfaceLayer
					? `${label} η πτώση είναι ${fmt(gamma)} °C/km, πάνω από την ξηρή αδιαβατική: γίνεται μόνο με έντονη ηλιακή θέρμανση του εδάφους.`
					: `${label} η πτώση είναι ${fmt(gamma)} °C/km, σχεδόν ξηρή αδιαβατική: πολύ σπάνιο και μόνο σε έντονη αστάθεια.`,
			);
		}

		// aloft the column is rarely stable in a system that gives precipitation
		if (low.z >= z850 - 100 && !surfaceLayer) {
			if (km >= 2 && gamma < 1.6) {
				issue(
					"error",
					`${label} η στήλη είναι σχεδόν ισόθερμη (${fmt(gamma)} °C/km) σε βάθος ${fmt(km)} km: δεν συμβαίνει σε σύστημα που δίνει υετό. Έλεγξε τις τιμές.`,
				);
			} else if (gamma < (km >= 2 ? 3.5 : 1.5)) {
				issue(
					"warning",
					`${label} η πτώση είναι μόλις ${fmt(gamma)} °C/km: εξαιρετικά σταθερή στήλη, πολύ ασυνήθιστη για υετό. Συνήθως είναι 5–7 °C/km.`,
				);
			}
		}
	}

	if (finite(input.t850) && finite(input.t500)) {
		const dz = (z500 - z850) / 1000;
		const wanted = [input.t850 - 5 * dz, input.t850 - 7 * dz];

		if (input.t500 > wanted[0] + 6) {
			issue(
				"warning",
				`Με ${fmt(input.t850 as number)} °C στα 850 hPa, στα 500 hPa θα περίμενες περίπου ${fmt(wanted[1], 0)} έως ${fmt(wanted[0], 0)} °C· έδωσες ${fmt(input.t500 as number)} °C.`,
			);
		}
	}

	if (
		z850Given !== undefined &&
		z500Given !== undefined &&
		finite(input.t850) &&
		finite(input.t500)
	) {
		const impliedMean = (z500Given - z850Given) / (R_OVER_G * Math.log(850 / 500)) - 273.15;
		const givenMean =
			meanOr(input.t850, input.t500, 0) * 0.5 +
			(finite(input.t700) ? input.t700 : meanOr(input.t850, input.t500, 0)) * 0.5;

		if (Math.abs(impliedMean - givenMean) > 5) {
			issue(
				"warning",
				`Τα γεωδυναμικά ύψη δείχνουν μέση θερμοκρασία ${Math.round(impliedMean)} °C στο στρώμα 850–500 hPa, ενώ οι θερμοκρασίες που έδωσες ${Math.round(givenMean)} °C: δεν ταιριάζουν.`,
			);
		}
	}

	if (tt && tt.value < 18) {
		issue(
			"warning",
			`Ο δείκτης TT είναι μόλις ${fmt(tt.value, 0)}: εξαιρετικά σταθερή στήλη, πολύ ασυνήθιστη όταν υπάρχει υετός.`,
		);
	}

	if (month && [6, 7, 8].includes(month) && finite(input.t850) && input.t850 < 0) {
		issue(
			"warning",
			`Τον ${monthName[month]}, ${fmt(input.t850 as number)} °C στα 850 hPa πάνω από την Ελλάδα είναι σχεδόν πρωτοφανές. Έλεγξε την ημερομηνία και τις τιμές.`,
		);
	}

	// ---- ice in the cloud ----------------------------------------------------------------
	const aloft = [input.t850, input.t700, input.t500].filter(finite);
	const coldest = aloft.length > 0 ? Math.min(...aloft) : undefined;
	const hasUpper = finite(input.t700) || finite(input.t500);
	const ice =
		coldest !== undefined && hasUpper
			? (() => {
					const probability = iceProbability(coldest);
					const verdict =
						probability < 0.2
							? "Σχεδόν καθόλου πάγος στα νέφη: ψιλόβροχο ή παγωμένο ψιλόβροχο, όχι χιόνι."
							: probability < 0.6
								? "Δύσκολος σχηματισμός χιονιού: τα νέφη συχνά δεν έχουν πάγο."
								: probability < 0.85
									? "Ο πάγος στα νέφη είναι πιθανός."
									: "Άφθονος πάγος στα νέφη: ευνοείται το χιόνι.";

					return { probability, coldest, verdict };
				})()
			: null;

	// ---- how hard is snow at the height that matters -------------------------------------
	const spreadBase =
		450 -
		60 * coverage +
		(anyRh ? -25 : 25) -
		(finite(input.z850) || finite(input.z500) ? 10 : 0) -
		(precipitating ? 10 : 0);
	const impossible = issues.some((entry) => entry.severity === "error");
	const unusual = issues.filter((entry) => entry.severity === "warning").length;
	const spread = Math.min(
		500,
		Math.max(
			100,
			spreadBase +
				0.4 * Math.abs(now.fromFreezing - now.wet.z) +
				40 * unusual +
				(impossible ? 120 : 0),
		),
	);

	const reasons: string[] = [];
	let step: number;

	if (target >= accumulationLevel) {
		step = 0;
		reasons.push(
			`Το υψόμετρο που σε ενδιαφέρει (${Math.round(target)} m) είναι πάνω από την αρχή της χιονοστρώσης (${roundTo(accumulationLevel, 50)} m).`,
		);
	} else if (target >= snowLevel) {
		step = 1;
		reasons.push(
			`Στα ${Math.round(target)} m πέφτει χιόνι (το όριο είναι ${roundTo(snowLevel, 50)} m), αλλά η χιονοστρώση αρχίζει από ${roundTo(accumulationLevel, 50)} m.`,
		);
	} else {
		const distance = snowLevel - target;
		const ratio = distance / spread;

		step = ratio <= 0.5 ? 2 : ratio <= 1.2 ? 3 : ratio <= 2.5 ? 4 : 5;
		reasons.push(
			`Το όριο χιονόπτωσης είναι γύρω στα ${roundTo(snowLevel, 50)} m, δηλαδή ${roundTo(distance, 25)} m πάνω από το υψόμετρο που σε ενδιαφέρει (${Math.round(target)} m).`,
		);
	}

	// what the snowfalls of Athens had in common (Meteoclub): T850 of -5.5 °C or lower, T500 of -27 to -32 °C
	if (finite(input.t850) && target <= 700) {
		const equivalent = input.t850 + 5.5 * (Math.max(0, target) / 1000);
		const empirical =
			equivalent > -3
				? 5
				: equivalent > -4.5
					? 4
					: equivalent > -5.5
						? 3
						: equivalent > -7
							? 2
							: 0;

		step = Math.max(step, empirical);

		if (empirical >= 3) {
			reasons.push(
				`Στις χιονοπτώσεις που έχουν καταγραφεί στην Αθήνα το T850 ήταν πάντα −5,5 °C ή χαμηλότερο· εδώ είναι ${fmt(input.t850 as number)} °C.`,
			);
		}
	}

	if (tt && step <= 3) {
		if (tt.value >= 46) {
			reasons.push(
				`Ο δείκτης TT είναι ${fmt(tt.value, 0)}: ασταθής στήλη. Οι ριπές χιονιού στρώνουν και κατεβάζουν το όριο πιο εύκολα.`,
			);
		} else if (tt.value < 30) {
			reasons.push(
				`Ο δείκτης TT είναι ${fmt(tt.value, 0)}: πολύ σταθερή στήλη, άρα ασθενής υετός. Το χιόνι θα στρώσει δύσκολα.`,
			);
		}
	}

	if (finite(input.t500) && target <= 400) {
		const extra = input.t500 > -17 ? 2 : input.t500 > -22 ? 1 : 0;

		if (extra > 0) {
			step += extra;
			reasons.push(
				`Στα 500 hPa ο αέρας είναι ζεστός για χιόνι στα πεδινά (${fmt(input.t500 as number)} °C): στις χιονοπτώσεις της Αθήνας ήταν από −27 έως −32 °C. Αυτό σημαίνει ότι η ψυχρή στρώση είναι ρηχή.`,
			);
		}
	}

	if (ice && ice.probability < 0.6) {
		step += ice.probability < 0.2 ? 2 : 1;
		reasons.push(`Το πιο ψυχρό επίπεδο που έδωσες είναι ${fmt(ice.coldest)} °C. ${ice.verdict}`);
	}

	const season = seasonSteps(month, target);

	if (season.reason) {
		step += season.steps;
		reasons.push(season.reason);
	}

	if (impossible) {
		step = 5;
		reasons.unshift(
			"Οι τιμές που έδωσες δεν μπορούν να ισχύουν μαζί. Το αποτέλεσμα είναι θεωρητικό.",
		);
	}

	step = Math.min(5, Math.max(0, step));

	// what it would take: the whole column colder, until the snow level is down to the target
	let needed: Feasibility["needed"] = null;

	if (step >= 2 && !impossible && snowRaw > target) {
		let low = 0;
		let high = 25;

		if (evaluate(high).base + shift <= target) {
			for (let i = 0; i < 30; i += 1) {
				const middle = (low + high) / 2;

				if (evaluate(middle).base + shift <= target) high = middle;
				else low = middle;
			}

			const coolingK = Math.round(high * 2) / 2;

			needed = {
				coolingK,
				t850: finite(input.t850) ? Math.round((input.t850 - coolingK) * 2) / 2 : null,
				t2m: finite(input.t2m) ? Math.round((input.t2m - coolingK) * 2) / 2 : null,
			};
		}
	}

	if (needed && needed.coolingK > 0) {
		reasons.push(
			`Για να χιονίσει στα ${Math.round(target)} m θα έπρεπε ολόκληρη η στήλη να είναι περίπου ${fmt(needed.coolingK)} °C ψυχρότερη${needed.t850 !== null ? ` (T850 γύρω στους ${fmt(needed.t850)} °C)` : ""}.`,
		);
	}

	const feasibility: Feasibility = {
		step,
		label: impossible ? "Μη ρεαλιστικός συνδυασμός" : FEASIBILITY_LABELS[step],
		target: Math.round(target),
		reasons,
		needed,
	};

	// ---- how sure ----------------------------------------------------------------------
	let confidence: Confidence = spread <= 180 ? "good" : spread <= 280 ? "fair" : "low";

	if (unusual > 0 && confidence === "good") confidence = "fair";
	if (impossible) confidence = "low";

	// ---- warnings, tips and notes ---------------------------------------------------------
	const warnings: string[] = [];
	const surfacePoint = profile[0];

	if (
		surfacePoint.t <= 0.5 &&
		profile.slice(1).some((point) => point.z < surfacePoint.z + 1500 && wetOf(point) > 1.5)
	) {
		warnings.push(
			"Υπάρχει ζεστό στρώμα πάνω από κρύο έδαφος: κίνδυνος για πάγο, παγωμένη βροχή ή χιονόνερο.",
		);
	}

	const warmLayer = warnings.length > 0;

	if (rate >= 4 && snowAtSurface === false && snowLevel - surfaceZ < 300) {
		warnings.push("Με τόσο έντονο υετό το όριο μπορεί να πέσει απότομα και χαμηλότερα.");
	}

	// with a warm layer over cold ground the precipitation does not reach the ground as snow
	if (warmLayer) confidence = "low";

	const tips: string[] = [];
	const missing = (flag: boolean, text: string) => {
		if (!flag) tips.push(text);
	};

	missing(
		finite(input.t2m),
		"Θερμοκρασία στα 2 m: δείχνει πόσο ζεστός είναι ο αέρας κοντά στο έδαφος.",
	);
	missing(
		finite(input.t850),
		"Θερμοκρασία στα 850 hPa: είναι το πιο χρήσιμο επίπεδο για το όριο του χιονιού.",
	);
	missing(finite(input.t925), "Θερμοκρασία στα 925 hPa: ακριβεί στα χαμηλά υψόμετρα.");
	missing(
		hasUpper,
		"Θερμοκρασία στα 700 ή 500 hPa: δείχνει αν υπάρχει πάγος στα νέφη και αν το προφίλ είναι ρεαλιστικό.",
	);
	missing(
		tt !== null,
		"Θερμοκρασίες στα 850 και 500 hPa (και υγρασία 850): δίνουν τον δείκτη TT, που δείχνει αν ο υετός θα είναι ήπιος ή σε έντονες ριπές.",
	);
	missing(
		anyRh,
		"Υγρασία (σημείο δρόσου ή RH): με ξηρό αέρα το χιόνι αντέχει σε υψηλότερη θερμοκρασία.",
	);
	missing(
		finite(input.z850) || finite(input.z500),
		"Γεωδυναμικό ύψος: βάζει τα επίπεδα στο σωστό ύψος.",
	);
	missing(
		finite(input.precipitation),
		"Ένταση υετού: η έντονη βροχόπτωση κατεβάζει το όριο και ευνοεί τη χιονοστρώση.",
	);
	missing(month !== undefined, "Ημερομηνία: η εποχή αλλάζει πόσο εύκολα στρώνει το χιόνι.");

	const notes: string[] = [];

	if (!anyRh) {
		notes.push(`Δεν δόθηκε υγρασία: υποθέσαμε ${assumedRh}%, όσο περίπου σε μέρα με υετό.`);
	}

	if (!finite(input.z850) && !finite(input.z500)) {
		notes.push(
			"Δεν δόθηκε γεωδυναμικό ύψος: τα ύψη των επιπέδων υπολογίστηκαν από την τυπική ατμόσφαιρα.",
		);
	}

	if (!finite(input.t2m)) {
		notes.push(
			"Δεν δόθηκε θερμοκρασία στα 2 m: η θερμοκρασία στο έδαφος εκτιμήθηκε από το χαμηλότερο επίπεδο.",
		);
	}

	if (!finite(input.precipitation)) {
		notes.push(
			tt
				? `Δεν δόθηκε υετός: από τον δείκτη TT (${fmt(tt.value, 0)}) εκτιμήσαμε περίπου ${fmt(tt.rateGuess)} mm/ώρα. ${tt.category}`
				: "Δεν δόθηκε υετός: η χιονοστρώση υπολογίστηκε για ασθενή χιονόπτωση.",
		);
	}

	notes.push(
		"Η χιονοστρώση εξαρτάται και από τη θερμοκρασία του εδάφους: το πρώτο χιόνι δεν στρώνει εύκολα σε ζεστό έδαφος, ούτε στη θάλασσα και στα πεδινά με ασθενή υετό.",
	);

	return {
		ok: true,
		snowLevel: roundTo(snowLevel, 50),
		low: Math.max(roundTo(surfaceZ, 50), roundTo(snowLevel - spread, 50)),
		high: roundTo(snowLevel + spread, 50),
		accumulationLevel: roundTo(accumulationLevel, 50),
		snowAtSurface: snowAtSurface && !warmLayer,
		accumulationAtSurface: accumulationAtSurface && !warmLayer,
		warmLayer,
		impossible,
		tt,
		ice,
		feasibility,
		issues,
		freezingLevel: now.freezing.atSurface ? null : roundTo(now.freezing.z, 50),
		wetBulbLevel: now.wet.atSurface ? null : roundTo(now.wet.z, 50),
		adjustments,
		confidence,
		warnings,
		tips,
		notes,
	};
}

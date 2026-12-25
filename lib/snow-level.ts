// What falls at a given height, and where the snow starts to settle, from numbers read off a
// weather model or a sounding. Every input is optional: the more is given, the narrower the
// answer. It is an estimate, NOT a forecast, and says so.
//
// The physics it is built on:
//   - The kind of precipitation follows the wet-bulb temperature near the ground, not the plain
//     temperature: dry air cools the flakes as they evaporate, so snow survives at higher
//     temperatures. Snow is the most likely kind below +0.3 °C wet-bulb, rain above +1.5 °C, and
//     between them it is sleet (rain and snow together). The middle of that band, +0.9 °C, agrees
//     with the +1.0 °C at which half of the precipitation is snow over land (Jennings et al.
//     2018, 6,883 stations); the width, about 1.2 K or 200 – 250 m of height, with the depth of
//     the melting layer (Schauwecker et al. 2017).
//   - The wet-bulb temperature is found from the psychrometer equation with the pressure of each
//     height: it is lower at 850 hPa than at the ground for the same temperature and humidity.
//   - Snow keeps falling 200 – 400 m below the freezing level before it has melted (NWS: about
//     210 m on average). That is a second, simpler estimate and it is blended with the first.
//   - Melting snow cools the air under it, and more so the heavier the precipitation: about 60 m
//     lower for light precipitation, over 300 m for heavy (Minder et al. 2011).
//   - Settling needs a colder surface than falling: the wet-bulb limit for accumulation is about
//     −0.5 °C for light snowfall and rises to about +0.5 °C for heavy snowfall; in autumn and
//     spring, and by day, the ground is warm.
//   - Snow needs ice in the cloud. The coldest level given stands for the cloud top: at −4 °C
//     there is almost no ice, at −10 °C 50 – 60% of the clouds have some, at −12 °C 70%, at
//     −15 °C 90%, at −20 °C almost all (NWS). Warmer than that: rain or drizzle.
//   - A warm layer above cold ground melts the snow, which freezes again as ice pellets or
//     freezing rain (NWS: warm layer under +0.5 °C: snow; +0.5 to +3 °C: ice pellets; above +3 °C:
//     freezing rain).
//   - The Total Totals index (TT = T850 + Td850 − 2·T500) measures how unstable the column is.
//     A high value means bursts of heavy snow, which cool the air more and settle more easily; a
//     low one, weak and steady precipitation. It stands in for the precipitation when none is given.
//   - Whether the numbers can belong together is checked first: the temperature cannot fall with
//     height faster than the dry adiabat (9.8 K/km), and a thick, almost isothermal layer does not
//     occur where there is precipitation.
//   - How much each value matters is measured, not assumed: the estimate is made again without it.
//
// The seasonal remarks are for the middle latitudes of the northern hemisphere.

export type SoundingPoint = {
	/** pressure, hPa */
	p: number;
	/** height above sea level, m */
	z: number;
	/** temperature, °C */
	t: number;
	/** relative humidity, % (or give the dew point) */
	rh?: number;
	/** dew point, °C */
	td?: number;
};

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
	/** geopotential heights, in DECAMETRES (dam): about 146 for 850 hPa and 552 for 500 hPa */
	z850?: number;
	z500?: number;
	/** direction the wind comes FROM, in degrees, and its speed in km/h */
	windDirection?: number;
	windSpeedKmh?: number;
	/** precipitation, mm per hour */
	precipitation?: number;
	/** the height, in metres, at which to say what falls (default: the surface) */
	targetElevation?: number;
	/** local hour, 0–23 (fractions allowed) */
	hour?: number;
	/** month, 1–12 */
	month?: number;
	/** a whole sounding (from a skew-T): used instead of the five levels when it is given */
	sounding?: SoundingPoint[];
};

export type Adjustment = { label: string; meters: number; note: string };

export type Confidence = "good" | "fair" | "low";

export type Issue = { severity: "error" | "warning"; text: string };

export type PrecipKind = "snow" | "sleet" | "rain" | "freezingRain" | "icePellets";

export type PrecipChance = {
	kind: PrecipKind;
	label: string;
	/** 0 – 1 */
	probability: number;
	/** rounded to 5%, the five add up to 100 */
	percent: number;
	/** in words: "πολύ πιθανό", "ενδεχόμενο", … */
	word: string;
};

export type Influence = {
	label: string;
	/** how much the snow level moves because this value is there, m (positive: it raises it) */
	meters: number;
	/** how much the chance of snow at the target moves because it is there, percentage points */
	points: number;
};

export type Verdict = {
	/** 0 very likely snow … 5 practically impossible */
	step: number;
	label: string;
	target: number;
	/** why, in order of importance */
	reasons: string[];
	/** how much colder the whole column would have to be for snow to be the most likely at the target */
	needed: { coolingK: number; t850: number | null; t2m: number | null } | null;
};

export const VERDICT_LABELS = [
	"Χιόνι: πολύ πιθανό",
	"Χιόνι: πιθανό",
	"Χιόνι ή χιονόνερο: οριακά",
	"Χιόνι: δύσκολο",
	"Χιόνι: πολύ δύσκολο",
	"Χιόνι: πρακτικά αδύνατο",
] as const;

export type SnowResult =
	| { ok: false; errors: string[] }
	| {
			ok: true;
			/** snow is the most likely kind of precipitation above this height, rounded to 50 m */
			snowLevel: number;
			/** rain is the most likely kind below this height; between the two it is sleet */
			rainLevel: number;
			/** the uncertainty of the snow level */
			low: number;
			high: number;
			/** where the snow starts to settle on the ground */
			accumulationLevel: number;
			/** it is snow already at the height of the surface values */
			snowAtSurface: boolean;
			accumulationAtSurface: boolean;
			/** what falls at the target height, most likely first */
			chances: PrecipChance[];
			/** the chance (0 – 1) that snow settles at the target height */
			settleChance: number;
			/** a warm layer lies over cold ground */
			warmLayer: boolean;
			/** the numbers cannot belong together: the answer is only a theory */
			impossible: boolean;
			/** the Total Totals index; null without T850 and T500 */
			tt: { value: number; vt: number; ct: number; category: string; rateGuess: number } | null;
			/** how likely there is ice in the cloud; null when not known */
			ice: { probability: number; coldest: number; verdict: string } | null;
			verdict: Verdict;
			issues: Issue[];
			freezingLevel: number | null;
			wetBulbLevel: number | null;
			/** how the two ways of finding the level were weighed */
			methods: { wetBulb: number; freezing: number };
			/** how much each value given moves the result */
			influences: Influence[];
			adjustments: Adjustment[];
			confidence: Confidence;
			warnings: string[];
			tips: string[];
			notes: string[];
	  };

const R_OVER_G = 287.05 / 9.80665; // metres per kelvin, for the hypsometric equation
const ISA_HEIGHTS = { 925: 762, 850: 1457, 700: 3012, 500: 5574 } as const;
const PRESSURE = { 925: 925, 850: 850, 700: 700, 500: 500 } as const;
const LAPSE = 0.0065; // K per metre, used above the highest level that was given

// wet-bulb limits, in °C
const SNOW_WET_BULB = 0.3; // below it snow is the most likely
const MID_WET_BULB = 0.9; // the middle of the sleet band
const RAIN_WET_BULB = 1.5; // above it rain is the most likely
const FREEZING_TO_MID_M = 250; // sleet is still falling this far under the freezing level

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

/** Dew point (°C) from the temperature and the relative humidity (%), Magnus formula. */
export function dewPointFromHumidity(tempC: number, rh: number): number {
	const a = 17.625;
	const b = 243.04;
	const gamma = Math.log(Math.min(100, Math.max(1, rh)) / 100) + (a * tempC) / (b + tempC);

	return (b * gamma) / (a - gamma);
}

/**
 * Wet-bulb temperature (°C) from the temperature, the relative humidity (%) and the pressure
 * (hPa), from the psychrometer equation, so the lower pressure at height is accounted for.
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
 * How far melting snow cools the air under it, as metres of lowering of the levels, for a
 * precipitation of `rate` mm per hour: 60 m at 0.5, 100 m at 1, 170 m at 2, 240 m at 3.5,
 * 280 m at 5, 340 m at 10 (Minder et al. 2011; NWS: 150 – 450 m for heavy precipitation).
 */
export function meltingCooling(rate: number): number {
	return 350 * (1 - Math.exp(-Math.max(0, rate) / 3));
}

/** The wet-bulb temperature at which snow starts to settle: colder for light snowfall. */
export function settlingWetBulb(rate: number): number {
	return -0.9 + 0.7 * (1 - Math.exp(-Math.max(0, rate) / 3));
}

/**
 * How much of the chance to settle is left at an air temperature: all of it at 0 °C and below,
 * 35% at +1 °C, 10% at +2 °C and almost nothing above +3 °C. Snow on warm ground and in warm air
 * melts as fast as it falls, even when it is falling.
 */
export function settleTemperatureFactor(tempC: number): number {
	if (tempC <= 0) return 1;
	if (tempC <= 1) return 1 - 0.65 * tempC;
	if (tempC <= 2) return 0.35 - 0.25 * (tempC - 1);
	if (tempC <= 3) return 0.1 - 0.08 * (tempC - 2);

	return 0.02;
}

/** The air temperature (°C) above which snow does not start to settle: 0 °C for light snowfall, up to +1 °C for heavy. */
export const settlingAirTemperature = (rate: number) => Math.min(1, Math.max(0, rate) / 4);

/**
 * The Total Totals index, TT = (T850 − T500) + (Td850 − T500), and what it says: the kind of
 * precipitation to expect and a guess of its rate in mm per hour.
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
						? ["Ασταθής στήλη: έντονες ριπές χιονιού, πιθανά χιονόκοκκοι (graupel).", 3]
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

const logistic = (x: number) => 1 / (1 + Math.exp(-x));

/** A chance in words, so that the same wording always means the same range. */
export function chanceWord(probability: number): string {
	if (probability >= 0.95) return "σχεδόν βέβαιο";
	if (probability >= 0.8) return "πολύ πιθανό";
	if (probability >= 0.6) return "πιθανό";
	if (probability >= 0.4) return "ενδεχόμενο";
	if (probability >= 0.2) return "λιγότερο πιθανό";
	if (probability >= 0.05) return "απίθανο";

	return "πρακτικά αδύνατο";
}

const KIND_LABEL: Record<PrecipKind, string> = {
	snow: "Χιόνι",
	sleet: "Χιονόνερο (βροχή με χιόνι)",
	rain: "Βροχή ή ψιλόβροχο",
	freezingRain: "Παγωμένη βροχή ή ψιλόβροχο",
	icePellets: "Παγοκόκκοι (ice pellets)",
};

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

/** A remark about the season at `target` metres, for the middle latitudes of the northern hemisphere. */
function seasonRemark(
	month: number | undefined,
	target: number,
): { text: string; steps: number } | undefined {
	if (!month || month < 1 || month > 12) return undefined;

	const name = monthName[month];

	if ([6, 7, 8].includes(month) && target < 2500) {
		return {
			text: `Τον ${name} το χιόνι σε αυτό το υψόμετρο είναι σχεδόν ανύπαρκτο στα μέσα γεωγραφικά πλάτη: αν οι τιμές που δόθηκαν είναι σωστές, πρόκειται για εξαιρετικά σπάνιο φαινόμενο.`,
			steps: 2,
		};
	}

	if ([5, 9].includes(month) && target < 1500) {
		return { text: `Τον ${name} το χιόνι κάτω από τα 1.500 m είναι πολύ σπάνιο.`, steps: 1 };
	}

	if ([4, 10].includes(month) && target < 1000) {
		return {
			text: `Τον ${name} το χιόνι κάτω από τα 1.000 m είναι σπάνιο: το έδαφος και η θάλασσα είναι ακόμη ζεστά.`,
			steps: 1,
		};
	}

	if ([3, 11].includes(month) && target < 300) {
		return { text: `Τον ${name} το χιόνι στα πεδινά είναι λιγότερο συχνό.`, steps: 0 };
	}

	return undefined;
}

type Point = { z: number; t: number; rh: number; p: number };

// The lowest height where `value(point)` goes from above `threshold` to at or below it. Below
// the lowest point the profile is taken as it is, above the highest it keeps cooling at LAPSE.
function crossing(
	points: Point[],
	value: (point: Point) => number,
	threshold: number,
): { z: number; atSurface: boolean } {
	const first = points[0];

	if (value(first) <= threshold) {
		return { z: first.z + (value(first) - threshold) / LAPSE, atSurface: true };
	}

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

// The value of a profile at a height: straight lines between the points, the standard lapse
// rate beyond them.
function valueAt(points: Point[], z: number, value: (point: Point) => number): number {
	const first = points[0];
	const last = points[points.length - 1];

	if (z <= first.z) return value(first) + (first.z - z) * LAPSE;
	if (z >= last.z) return value(last) - (z - last.z) * LAPSE;

	for (let i = 1; i < points.length; i += 1) {
		if (z <= points[i].z) {
			const a = points[i - 1];
			const b = points[i];
			const span = b.z - a.z;

			return span <= 0 ? value(b) : value(a) + ((value(b) - value(a)) * (z - a.z)) / span;
		}
	}

	return value(last);
}

type Given = { name: string; z: number; t: number };

// The cooling rate to use below the lowest level given: that of the layer above it when it is
// known (a steep column above means a steep one below), within sensible limits.
const sensibleLapse = (kPerKm: number) => Math.min(8, Math.max(4.5, kPerKm)) / 1000;

const GROUPS: { label: string; keys: (keyof SnowInput)[] }[] = [
	{ label: "Θερμοκρασία επιφάνειας", keys: ["t2m"] },
	{ label: "Υγρασία επιφάνειας", keys: ["td2m", "rh2m"] },
	{ label: "Θερμοκρασία 925 hPa", keys: ["t925"] },
	{ label: "Θερμοκρασία 850 hPa", keys: ["t850"] },
	{ label: "Υγρασία 850 hPa", keys: ["rh850"] },
	{ label: "Θερμοκρασία και υγρασία 700 hPa", keys: ["t700", "rh700"] },
	{ label: "Θερμοκρασία 500 hPa", keys: ["t500"] },
	{ label: "Γεωδυναμικά ύψη", keys: ["z850", "z500"] },
	{ label: "Υετός", keys: ["precipitation"] },
	{ label: "Άνεμος", keys: ["windDirection", "windSpeedKmh"] },
	{ label: "Ώρα", keys: ["hour"] },
	{ label: "Ημερομηνία", keys: ["month"] },
];

export function estimateSnowLevel(input: SnowInput, measuring = false): SnowResult {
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

	check("Γεωδυναμικό ύψος 850 hPa", input.z850, 50, 250, " dam");
	check("Γεωδυναμικό ύψος 500 hPa", input.z500, 400, 650, " dam");
	check("Κατεύθυνση ανέμου", input.windDirection, 0, 360, "°");
	check("Ένταση ανέμου", input.windSpeedKmh, 0, 300, " km/h");
	check("Υετός", input.precipitation, 0, 200, " mm/ώρα");
	check("Ώρα", input.hour, 0, 24);
	check("Υψόμετρο των τιμών επιφάνειας", input.surfaceElevation, -100, 3000, " m");
	check("Υψόμετρο που σε ενδιαφέρει", input.targetElevation, -100, 3000, " m");

	if (finite(input.td2m) && finite(input.t2m) && input.td2m > input.t2m + 0.5) {
		errors.push("Το σημείο δρόσου δεν μπορεί να είναι υψηλότερο από τη θερμοκρασία.");
	}

	const temps = { 925: input.t925, 850: input.t850, 700: input.t700, 500: input.t500 };
	const soundingUsable = (
		input.sounding?.filter((s) => finite(s.z) && finite(s.t) && finite(s.p)) ?? []
	).length;
	const useSounding = soundingUsable >= 6;
	const coverage = useSounding
		? 5
		: Object.values(temps).filter(finite).length + (finite(input.t2m) ? 1 : 0);

	if (coverage === 0) {
		errors.push("Χρειάζεται τουλάχιστον μία θερμοκρασία (στα 2 m ή σε κάποιο επίπεδο πίεσης).");
	}

	if (errors.length > 0) return { ok: false, errors };

	const sounding = useSounding
		? [...(input.sounding ?? [])]
				.filter((s) => finite(s.z) && finite(s.t) && finite(s.p) && s.p >= 300)
				.sort((a, b) => a.z - b.z)
		: [];

	const surfaceZ = finite(input.surfaceElevation)
		? input.surfaceElevation
		: useSounding
			? Math.max(-100, sounding[0].z)
			: 0;
	const target = finite(input.targetElevation) ? input.targetElevation : surfaceZ;
	const givenRate = finite(input.precipitation) ? input.precipitation : undefined;
	const month = finite(input.month) ? Math.round(input.month) : undefined;

	// ---- instability ---------------------------------------------------------------------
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

	// ---- heights of the pressure levels --------------------------------------------------
	const meanOr = (a: number | undefined, b: number | undefined, fallback: number) => {
		const known = [a, b].filter(finite);

		return known.length > 0 ? known.reduce((sum, v) => sum + v, 0) / known.length : fallback;
	};

	const z850 =
		z850Given ??
		// only the 500 hPa height nudges it (the two levels move partly together); the
		// temperature aloft says nothing about how high the low levels are
		ISA_HEIGHTS[850] + (z500Given !== undefined ? 0.35 * (z500Given - ISA_HEIGHTS[500]) : 0);
	const z925 = z850 - thickness(meanOr(input.t925, input.t850, 8), 925, 850);
	const z700 = z850 + thickness(meanOr(input.t850, input.t700, -3), 850, 700);
	const z500 = z500Given ?? z700 + thickness(meanOr(input.t700, input.t500, -14), 700, 500);
	const heights = { 925: z925, 850: z850, 700: z700, 500: z500 };

	// ---- humidity ------------------------------------------------------------------------
	const surfaceRh = finite(input.rh2m)
		? input.rh2m
		: finite(input.td2m) && finite(input.t2m)
			? humidityFromDewPoint(input.t2m, Math.min(input.td2m, input.t2m))
			: undefined;
	const soundingHasHumidity = sounding.some((s) => finite(s.rh) || finite(s.td));
	const anyRh =
		finite(surfaceRh) || finite(input.rh850) || finite(input.rh700) || soundingHasHumidity;

	const rhAt = (level: 925 | 850 | 700 | 500): number => {
		if (level === 850 && finite(input.rh850)) return input.rh850;
		if (level === 700 && finite(input.rh700)) return input.rh700;

		return assumedRh;
	};

	// ---- what was really given, to check it -----------------------------------------------
	const given: Given[] = [];

	if (finite(input.t2m)) given.push({ name: "επιφάνεια", z: surfaceZ, t: input.t2m });

	for (const level of [925, 850, 700, 500] as const) {
		const t = temps[level];

		if (finite(t)) given.push({ name: `${level} hPa`, z: heights[level], t });
	}

	given.sort((a, b) => a.z - b.z);

	// ---- the profile -----------------------------------------------------------------------
	const points: Point[] = [];

	if (useSounding) {
		for (const s of sounding) {
			const rh = finite(s.rh)
				? s.rh
				: finite(s.td)
					? humidityFromDewPoint(s.t, Math.min(s.td, s.t))
					: assumedRh;

			points.push({ z: s.z, t: s.t, rh, p: s.p });
		}
	} else {
		for (const level of [925, 850, 700, 500] as const) {
			const t = temps[level];

			if (finite(t)) points.push({ z: heights[level], t, rh: rhAt(level), p: PRESSURE[level] });
		}

		if (finite(input.t2m)) {
			points.push({
				z: surfaceZ,
				t: input.t2m,
				rh: surfaceRh ?? assumedRh,
				p: pressureAtHeight(surfaceZ),
			});
		} else {
			// no surface value: the lowest level given is carried down to the surface
			const sorted = [...points].sort((a, b) => a.z - b.z);
			const lowest = sorted[0];
			const next = sorted[1];
			const lapse = next
				? sensibleLapse(((lowest.t - next.t) / (next.z - lowest.z)) * 1000)
				: LAPSE;

			points.push({
				z: surfaceZ,
				t: lowest.t + (lowest.z - surfaceZ) * lapse,
				rh: lowest.rh,
				p: pressureAtHeight(surfaceZ),
			});
		}
	}

	points.sort((a, b) => a.z - b.z);

	// levels below the surface (a high place with a low model level) do not count
	const profile = points.filter((point, index) => index === 0 || point.z > surfaceZ);
	const wetOf = (point: Point) => wetBulb(point.t, point.rh, point.p);
	const tempOf = (point: Point) => point.t;

	// ---- settling limit ------------------------------------------------------------------
	const groundWarmth = month
		? (({ 10: -0.5, 11: -0.25, 3: -0.25, 4: -0.5, 5: -0.8, 9: -0.8 } as Record<number, number>)[
				month
			] ?? 0)
		: 0;
	const daytime = finite(input.hour) && input.hour >= 9 && input.hour < 17;
	const sunWarmth = daytime ? -0.2 / (1 + rate) : 0;
	const settleLimit = settlingWetBulb(rate) + groundWarmth + sunWarmth;

	// the heights, for a column that is `coolK` colder all the way up
	const evaluate = (coolK: number) => {
		const column =
			coolK === 0 ? profile : profile.map((point) => ({ ...point, t: point.t - coolK }));
		const freezing = crossing(column, tempOf, 0);
		const snow = crossing(column, wetOf, SNOW_WET_BULB);
		const mid = crossing(column, wetOf, MID_WET_BULB);
		const rain = crossing(column, wetOf, RAIN_WET_BULB);
		const meanRh = column.reduce((sum, p) => sum + p.rh, 0) / column.length;
		const fromFreezing = freezing.z - (FREEZING_TO_MID_M + (meanRh < 70 ? 50 : 0));
		const weightWet = anyRh ? 0.7 : 0.4;

		return {
			freezing,
			snow,
			mid,
			rain,
			fromFreezing,
			weightWet,
			// the two ways of finding the middle of the sleet band, weighed; the difference moves all three levels
			disagreement: (1 - weightWet) * (fromFreezing - mid.z),
			settling: crossing(column, wetOf, settleLimit),
			// snow does not settle in air above about 0 – 1 °C, whatever the wet-bulb says
			settlingDry: crossing(column, tempOf, settlingAirTemperature(rate)),
		};
	};

	const now = evaluate(0);

	// ---- corrections, each rounded to 25 m -----------------------------------------------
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
			"Το χιόνι που λιώνει ψύχει τον αέρα από κάτω του: όσο εντονότερος ο υετός, τόσο χαμηλότερα κατεβαίνουν τα όρια.",
		);
	}

	if (givenRate !== undefined && tt && tt.value >= 46) {
		adjust(
			"Αστάθεια (δείκτης TT)",
			-(tt.value >= 54 ? 75 : tt.value >= 50 ? 50 : 25),
			`Με TT ${fmt(tt.value, 0)} ο υετός έρχεται σε έντονες ριπές, ισχυρότερες από τον μέσο ρυθμό που δόθηκε, και το χιόνι που λιώνει ψύχει περισσότερο τον αέρα.`,
		);
	}

	if (finite(input.hour)) {
		const damp = 1 / (1 + rate);

		adjust(
			"Ώρα της ημέρας",
			50 * Math.cos(((input.hour - 15) * 2 * Math.PI) / 24) * damp,
			"Με ασθενή υετό, το απόγευμα η επιφάνεια ζεσταίνεται και τα όρια ανεβαίνουν λίγο· τη νύχτα κατεβαίνουν.",
		);
	}

	if (finite(input.windDirection) && finite(input.windSpeedKmh) && input.windSpeedKmh >= 15) {
		const toward = Math.cos(((input.windDirection - 30) * Math.PI) / 180);

		if (Math.abs(toward) >= 0.4) {
			adjust(
				"Μεταφορά αέρα (τάση)",
				-Math.min(75, input.windSpeedKmh * 1.5) * Math.sign(toward),
				toward > 0
					? "Ψυχρός αέρας από βορρά ή ανατολή: τα όρια τείνουν να κατέβουν ακόμη."
					: "Ζεστός αέρας από νότο ή δύση: τα όρια τείνουν να ανέβουν.",
			);
		}
	}

	// every level moves by the same amount: the blend of the two methods, then the corrections
	const total = now.disagreement + shift;
	const snowRaw = now.snow.z + total;
	const rainRaw = now.rain.z + total;
	const midRaw = now.mid.z + total;
	const snowAtSurface = snowRaw <= surfaceZ;
	const snowLevel = Math.max(surfaceZ, snowRaw);
	const rainLevel = Math.max(surfaceZ, rainRaw);

	// settling uses the same cooling and trend, but not the time of day (it is in its limit)
	// (night-time cooling is left out; afternoon warming counts for settling too)
	const settleShift =
		total -
		adjustments
			.filter((adjustment) => adjustment.label === "Ώρα της ημέρας")
			.reduce((sum, adjustment) => sum + Math.min(0, adjustment.meters), 0);
	const accumulationRaw = Math.max(now.settling.z, now.settlingDry.z) + settleShift;
	const accumulationAtSurface = accumulationRaw <= surfaceZ;
	const accumulationLevel = Math.max(snowLevel, accumulationRaw, surfaceZ);

	// ---- is it possible at all? ------------------------------------------------------------
	const issues: Issue[] = [];
	const issue = (severity: Issue["severity"], text: string) => issues.push({ severity, text });

	for (let i = 1; i < given.length; i += 1) {
		const low = given[i - 1];
		const high = given[i];
		const km = (high.z - low.z) / 1000;

		if (km <= 0) continue;

		const gamma = (low.t - high.t) / km;
		const surfaceLayer = i === 1 && low.name === "επιφάνεια";
		const layer = `Στο στρώμα ${low.name}–${high.name}`;

		if (gamma > (surfaceLayer ? 12 : 9.8)) {
			issue(
				"error",
				`${layer} η θερμοκρασία πέφτει ${fmt(gamma)} °C ανά km, περισσότερο από την ξηρή αδιαβατική (9,8 °C/km). Αυτό δεν συμβαίνει στην ατμόσφαιρα.`,
			);
		} else if (gamma > (surfaceLayer ? 9.8 : 8.5)) {
			issue(
				"warning",
				surfaceLayer
					? `${layer} η πτώση είναι ${fmt(gamma)} °C/km και ξεπερνά την ξηρή αδιαβατική: συμβαίνει μόνο με έντονη ηλιακή θέρμανση του εδάφους.`
					: `${layer} η πτώση είναι ${fmt(gamma)} °C/km και πλησιάζει την ξηρή αδιαβατική: σπάνιο και μόνο με έντονη αστάθεια.`,
			);
		}

		// aloft the column is rarely stable where there is precipitation
		if (low.z >= z850 - 100 && !surfaceLayer) {
			if (km >= 2 && gamma < 1.6) {
				issue(
					"error",
					`${layer} (βάθος ${fmt(km)} km) η θερμοκρασία σχεδόν δεν αλλάζει με το ύψος (${fmt(gamma)} °C/km). Μια τέτοια στήλη δεν υπάρχει όταν υπάρχει υετός. Έλεγξε τις τιμές.`,
				);
			} else if (gamma < (km >= 2 ? 3.5 : 1.5)) {
				issue(
					"warning",
					`${layer} η πτώση είναι μόλις ${fmt(gamma)} °C/km: εξαιρετικά σταθερή στήλη, πολύ ασυνήθιστη όταν υπάρχει υετός (συνήθως 5–7 °C/km).`,
				);
			}
		}
	}

	// cold air holds very little water (Clausius–Clapeyron): about half for every 10 °C less
	const rain = input.precipitation;
	if (finite(rain) && finite(input.t850) && input.t850 <= -15 && rain > 5)
		issue(
			"warning",
			"Πολύ δύσκολο: τόσο ψυχρός αέρας κρατά πολύ λίγο υδρατμό για τόσο έντονο υετό.",
		);
	if (finite(rain) && finite(input.t2m) && input.t2m <= -5 && rain > 8)
		issue(
			"warning",
			"Πολύ δύσκολο: τόσο έντονος υετός με τέτοιο παγετό είναι εξαιρετικά σπάνιος.",
		);
	if (finite(rain) && finite(input.rh2m) && rain > 1 && input.rh2m < 40)
		issue(
			"warning",
			"Πολύ δύσκολο: με τόσο ξηρό αέρα ο υετός εξατμίζεται πριν φτάσει στο έδαφος.",
		);
	if (
		finite(input.month) &&
		input.month >= 6 &&
		input.month <= 9 &&
		finite(input.t850) &&
		input.t850 <= -5
	)
		issue(
			"warning",
			"Πολύ δύσκολο: τέτοια θερμοκρασία στα 850 hPa το καλοκαίρι δεν συνηθίζεται στην Ελλάδα.",
		);
	if (finite(input.t500) && input.t500 < -45)
		issue("warning", "Πολύ δύσκολο: κάτω από −45 °C στα 500 hPa είναι ακραίο για την Ελλάδα.");

	if (finite(input.t850) && finite(input.t500)) {
		const dz = (z500 - z850) / 1000;
		const wanted = [input.t850 - 5 * dz, input.t850 - 7 * dz];

		if (input.t500 > wanted[0] + 6) {
			issue(
				"warning",
				`Με ${fmt(input.t850)} °C στα 850 hPa, η θερμοκρασία στα 500 hPa είναι συνήθως ${fmt(wanted[1], 0)} έως ${fmt(wanted[0], 0)} °C· δόθηκαν ${fmt(input.t500)} °C.`,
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
		const ends = (input.t850 + input.t500) / 2;
		const givenMean = finite(input.t700) ? (ends + input.t700) / 2 : ends;

		if (Math.abs(impliedMean - givenMean) > 5) {
			issue(
				"warning",
				`Τα γεωδυναμικά ύψη δείχνουν μέση θερμοκρασία ${fmt(impliedMean, 0)} °C στο στρώμα 850–500 hPa, ενώ οι θερμοκρασίες που δόθηκαν δίνουν ${fmt(givenMean, 0)} °C: δεν ταιριάζουν.`,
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
			`Τον ${monthName[month]}, ${fmt(input.t850)} °C στα 850 hPa είναι σχεδόν πρωτοφανές στα μέσα γεωγραφικά πλάτη. Έλεγξε την ημερομηνία και τις τιμές.`,
		);
	}

	const impossible = issues.some((entry) => entry.severity === "error");
	const unusual = issues.filter((entry) => entry.severity === "warning").length;

	// ---- ice in the cloud ------------------------------------------------------------------
	const aloft = useSounding
		? sounding.filter((s) => s.p <= 850).map((s) => s.t)
		: [input.t850, input.t700, input.t500].filter(finite);
	const coldest = aloft.length > 0 ? Math.min(...aloft) : undefined;
	const hasUpper = useSounding || finite(input.t700) || finite(input.t500);
	const ice =
		coldest !== undefined && hasUpper
			? (() => {
					const probability = iceProbability(coldest);
					const verdict =
						probability < 0.2
							? "Σχεδόν καθόλου πάγος στα νέφη: ψιλόβροχο ή παγωμένο ψιλόβροχο, όχι χιόνι."
							: probability < 0.6
								? "Δύσκολος σχηματισμός χιονιού: συχνά τα νέφη δεν έχουν πάγο."
								: probability < 0.85
									? "Ο πάγος στα νέφη είναι πιθανός."
									: "Άφθονος πάγος στα νέφη: ευνοείται το χιόνι.";

					return { probability, coldest, verdict };
				})()
			: null;

	// ---- how sure ----------------------------------------------------------------------
	const spread = Math.min(
		500,
		Math.max(
			100,
			450 -
				60 * coverage +
				(anyRh ? -25 : 25) -
				(finite(input.z850) || finite(input.z500) || useSounding ? 10 : 0) -
				(precipitating ? 10 : 0) +
				0.4 * Math.abs(now.fromFreezing - now.mid.z) +
				40 * unusual +
				(impossible ? 120 : 0),
		),
	);

	// ---- what falls at the target height ----------------------------------------------------
	// the corrections move the levels, which is the same as reading the profile higher up
	const lookup = target - total;
	const twTarget = valueAt(profile, lookup, wetOf);
	const tTarget = valueAt(profile, lookup, tempOf);

	// the uncertainty of the profile (as wet-bulb) and of the phase change itself add up
	const scale = Math.hypot(0.35, spread * 0.0055 * 0.4);
	const cdf = (x: number) => logistic(x / scale);

	let pSnow = cdf(SNOW_WET_BULB - twTarget);
	let pRain = 1 - cdf(RAIN_WET_BULB - twTarget);
	let pSleet = Math.max(0, 1 - pSnow - pRain);

	// without ice in the cloud the precipitation is liquid
	const pIce = ice ? ice.probability : 1;
	const noIce = (pSnow + pSleet) * (1 - pIce);

	pSnow *= pIce;
	pSleet *= pIce;

	let pFreezing = 0;
	let pPellets = 0;
	const colderThanFreezing = tTarget <= 0.5;

	if (colderThanFreezing) pFreezing += noIce;
	else pRain += noIce;

	// a warm layer above cold ground: the snow melts and freezes again
	let warmMax = 0;

	for (const point of profile) {
		if (point.z > lookup && point.z <= lookup + 3000 && point.t > warmMax) warmMax = point.t;
	}

	const warmWeight = colderThanFreezing ? Math.min(1, Math.max(0, (warmMax - 0.5) / 2.5)) : 0;

	if (warmWeight > 0) {
		const moved = (pSnow + pSleet) * warmWeight;
		const freezingShare = Math.min(1, Math.max(0, (warmMax - 1.5) / 2));

		pSnow *= 1 - warmWeight;
		pSleet *= 1 - warmWeight;
		pPellets += moved * (1 - freezingShare);
		pFreezing += moved * freezingShare;
	}

	const sum = pSnow + pSleet + pRain + pFreezing + pPellets || 1;
	const raw: Record<PrecipKind, number> = {
		snow: pSnow / sum,
		sleet: pSleet / sum,
		rain: pRain / sum,
		freezingRain: pFreezing / sum,
		icePellets: pPellets / sum,
	};

	// rounded to 5%, and made to add up to 100
	const rounded = (Object.keys(raw) as PrecipKind[]).map((kind) => ({
		kind,
		percent: Math.round((raw[kind] * 100) / 5) * 5,
	}));
	const roundedSum = rounded.reduce((total, item) => total + item.percent, 0);

	if (roundedSum !== 100) {
		const biggest = [...rounded].sort((a, b) => raw[b.kind] - raw[a.kind])[0];

		biggest.percent += 100 - roundedSum;
	}

	const chances: PrecipChance[] = rounded
		.map((item) => ({
			kind: item.kind,
			label: KIND_LABEL[item.kind],
			probability: raw[item.kind],
			percent: item.percent,
			// the word follows the percentage that is shown, so the two never disagree
			word: chanceWord(item.percent / 100),
		}))
		.filter((item) => item.percent > 0)
		.sort((a, b) => b.probability - a.probability);

	const settleChance =
		Math.min(cdf(settleLimit - twTarget), raw.snow + raw.sleet) *
		(1 - warmWeight) *
		settleTemperatureFactor(tTarget);

	// ---- the verdict ---------------------------------------------------------------------
	const reasons: string[] = [];
	const snowChance = raw.snow;
	const remark = seasonRemark(month, target);
	const physical =
		snowChance >= 0.9
			? 0
			: snowChance >= 0.7
				? 1
				: snowChance >= 0.4
					? 2
					: snowChance >= 0.15
						? 3
						: snowChance >= 0.03
							? 4
							: 5;
	// a season in which snow is rare makes it harder than the numbers alone say
	const step = Math.min(5, physical + (remark?.steps ?? 0));

	reasons.push(
		`Στα ${Math.round(target)} m το υγρό θερμόμετρο υπολογίζεται γύρω στους ${fmt(twTarget)} °C. Το χιόνι είναι το πιθανότερο κάτω από ${fmt(SNOW_WET_BULB)} °C, η βροχή πάνω από ${fmt(RAIN_WET_BULB)} °C, και ανάμεσα είναι χιονόνερο.`,
	);

	if (ice && ice.probability < 0.6) {
		reasons.push(`Το πιο ψυχρό επίπεδο που δόθηκε είναι ${fmt(ice.coldest)} °C. ${ice.verdict}`);
	}

	if (warmWeight > 0.05) {
		reasons.push(
			`Πάνω από το έδαφος υπάρχει στρώμα με θερμοκρασία έως ${fmt(warmMax)} °C: το χιόνι που πέφτει λιώνει και ξαναπαγώνει κοντά στο έδαφος.`,
		);
	}

	if (tt && step <= 3) {
		if (tt.value >= 46) {
			reasons.push(
				`Ο δείκτης TT είναι ${fmt(tt.value, 0)}: ασταθής στήλη. Οι ριπές χιονιού στρώνουν και κατεβάζουν τα όρια πιο εύκολα.`,
			);
		} else if (tt.value < 30) {
			reasons.push(
				`Ο δείκτης TT είναι ${fmt(tt.value, 0)}: πολύ σταθερή στήλη, άρα ασθενής υετός. Το χιόνι θα στρώσει δύσκολα.`,
			);
		}
	}

	if (remark) reasons.push(remark.text);

	if (impossible) {
		reasons.unshift(
			"Οι τιμές που δόθηκαν δεν μπορούν να ισχύουν μαζί. Το αποτέλεσμα είναι θεωρητικό.",
		);
	}

	// what it would take: the whole column colder, until snow is the most likely kind at the target
	let needed: Verdict["needed"] = null;

	if (!measuring && !impossible && raw.snow < 0.5) {
		const wanted = (coolK: number) => {
			const cooled = evaluate(coolK);

			return cooled.snow.z + cooled.disagreement + shift >= target;
		};
		let low = 0;
		let high = 25;

		if (wanted(high)) {
			for (let i = 0; i < 30; i += 1) {
				const middle = (low + high) / 2;

				if (wanted(middle)) high = middle;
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
			`Για να είναι το χιόνι το πιθανότερο στα ${Math.round(target)} m, ολόκληρη η στήλη θα έπρεπε να είναι περίπου ${fmt(needed.coolingK)} °C ψυχρότερη${needed.t850 !== null ? ` (θερμοκρασία στα 850 hPa γύρω στους ${fmt(needed.t850)} °C)` : ""}.`,
		);
	}

	const verdict: Verdict = {
		step: impossible ? 5 : step,
		label: impossible
			? "Μη ρεαλιστικός συνδυασμός τιμών"
			: `${VERDICT_LABELS[step]}${remark && remark.steps > 0 ? " (ασυνήθιστο για την εποχή)" : ""}`,
		target: Math.round(target),
		reasons,
		needed,
	};

	// ---- confidence, warnings, tips and notes -----------------------------------------------
	let confidence: Confidence = spread <= 180 ? "good" : spread <= 280 ? "fair" : "low";

	if (unusual > 0 && confidence === "good") confidence = "fair";
	if (impossible) confidence = "low";

	const warnings: string[] = [];
	const warmLayer = warmWeight > 0.3;

	if (warmLayer) {
		warnings.push(
			"Υπάρχει ζεστό στρώμα πάνω από κρύο έδαφος: κίνδυνος για πάγο, παγωμένη βροχή ή παγοκόκκους.",
		);
		confidence = "low";
	}

	if (rate >= 4 && snowRaw - target > 0 && snowRaw - target < 300) {
		warnings.push("Με τόσο έντονο υετό τα όρια μπορεί να πέσουν απότομα και χαμηλότερα.");
	}

	const tips: string[] = [];
	const missing = (flag: boolean, text: string) => {
		if (!flag) tips.push(text);
	};

	missing(
		finite(input.t2m) || useSounding,
		"Θερμοκρασία στα 2 m: δείχνει πόσο ζεστός είναι ο αέρας κοντά στο έδαφος.",
	);
	missing(
		finite(input.t850) || useSounding,
		"Θερμοκρασία στα 850 hPa: είναι το πιο χρήσιμο επίπεδο για τα όρια του χιονιού.",
	);
	missing(
		finite(input.t925) || useSounding,
		"Θερμοκρασία στα 925 hPa: κάνει πιο ακριβή τα χαμηλά υψόμετρα.",
	);
	missing(
		hasUpper,
		"Θερμοκρασία στα 700 ή 500 hPa: δείχνει αν υπάρχει πάγος στα νέφη και αν το προφίλ είναι ρεαλιστικό.",
	);
	missing(
		tt !== null || useSounding,
		"Θερμοκρασίες στα 850 και 500 hPa (και υγρασία 850): δίνουν τον δείκτη TT, που δείχνει αν ο υετός θα είναι ήπιος ή σε έντονες ριπές.",
	);
	missing(
		anyRh,
		"Υγρασία (σημείο δρόσου ή RH): με ξηρό αέρα το χιόνι αντέχει σε υψηλότερη θερμοκρασία.",
	);
	missing(
		finite(input.z850) || finite(input.z500) || useSounding,
		"Γεωδυναμικό ύψος: βάζει τα επίπεδα στο σωστό ύψος.",
	);
	missing(
		finite(input.precipitation),
		"Ένταση υετού: ο έντονος υετός κατεβάζει τα όρια και βοηθά το χιόνι να στρώσει.",
	);
	missing(month !== undefined, "Ημερομηνία: η εποχή αλλάζει πόσο εύκολα στρώνει το χιόνι.");

	const notes: string[] = [];

	if (useSounding) {
		notes.push(`Χρησιμοποιήθηκε ολόκληρο το ηχητικό, με ${sounding.length} επίπεδα.`);
	}

	if (!anyRh) {
		notes.push(`Δεν δόθηκε υγρασία: υποθέσαμε ${assumedRh}%, όσο περίπου σε μέρα με υετό.`);
	}

	if (!finite(input.z850) && !finite(input.z500) && !useSounding) {
		notes.push(
			"Δεν δόθηκε γεωδυναμικό ύψος: τα ύψη των επιπέδων υπολογίστηκαν από την τυπική ατμόσφαιρα.",
		);
	}

	if (!finite(input.t2m) && !useSounding) {
		notes.push(
			"Δεν δόθηκε θερμοκρασία στα 2 m: η θερμοκρασία στο έδαφος εκτιμήθηκε από το χαμηλότερο επίπεδο.",
		);
	}

	if (!finite(input.precipitation)) {
		notes.push(
			tt
				? `Δεν δόθηκε υετός: από τον δείκτη TT (${fmt(tt.value, 0)}) εκτιμήθηκαν περίπου ${fmt(tt.rateGuess)} mm/ώρα. ${tt.category}`
				: "Δεν δόθηκε υετός: η χιονοστρώση υπολογίστηκε για ασθενή χιονόπτωση.",
		);
	}

	notes.push(
		"Η χιονοστρώση εξαρτάται και από τη θερμοκρασία του αέρα: πάνω από 0 °C μειώνεται γρήγορα (στον 1 °C μένει περίπου το 35% των πιθανοτήτων, στους 2 °C περίπου το 10%). Το πρώτο χιόνι δεν στρώνει εύκολα σε ζεστό έδαφος, ούτε στα πεδινά με ασθενή υετό.",
	);

	const result: SnowResult = {
		ok: true,
		snowLevel: Math.floor(snowLevel / 50) * 50,
		rainLevel: roundTo(rainLevel, 50),
		low: Math.max(roundTo(surfaceZ, 50), roundTo(snowLevel - spread, 50)),
		high: roundTo(snowLevel + spread, 50),
		accumulationLevel: Math.ceil(accumulationLevel / 50) * 50,
		snowAtSurface: snowAtSurface && !warmLayer,
		accumulationAtSurface: accumulationAtSurface && !warmLayer,
		chances,
		settleChance,
		warmLayer,
		impossible,
		tt,
		ice,
		verdict,
		issues,
		freezingLevel: now.freezing.atSurface ? null : roundTo(now.freezing.z, 50),
		wetBulbLevel: now.mid.atSurface ? null : roundTo(midRaw, 50),
		methods: { wetBulb: now.weightWet, freezing: 1 - now.weightWet },
		influences: [],
		adjustments,
		confidence,
		warnings,
		tips,
		notes,
	};

	// ---- how much each value given matters: the estimate again, without it --------------------
	if (!measuring) {
		const influences: Influence[] = [];
		const chanceOf = (r: SnowResult) =>
			r.ok ? (r.chances.find((entry) => entry.kind === "snow")?.probability ?? 0) : 0;

		// with only one or two temperatures the rest is a guess from them: nothing to compare
		const measurable = coverage >= 3 || useSounding;

		for (const group of GROUPS) {
			if (!measurable) break;
			if (!group.keys.some((key) => finite(input[key] as number | undefined))) continue;

			const without: SnowInput = { ...input, sounding: undefined };

			for (const key of group.keys) (without as Record<string, unknown>)[key] = undefined;

			// a value that was the only temperature cannot be taken away
			const other = estimateSnowLevel(without, true);

			if (!other.ok) continue;

			const meters = result.snowLevel - other.snowLevel;
			const points = Math.round(((chanceOf(result) - chanceOf(other)) * 100) / 5) * 5;

			if (Math.abs(meters) >= 25 || Math.abs(points) >= 5) {
				influences.push({ label: group.label, meters: roundTo(meters, 25), points });
			}
		}

		result.influences = influences
			.sort(
				(a, b) =>
					Math.abs(b.meters) +
					Math.abs(b.points) * 10 -
					(Math.abs(a.meters) + Math.abs(a.points) * 10),
			)
			.slice(0, 8);
	}

	return result;
}

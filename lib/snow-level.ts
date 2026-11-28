// Estimates the height above which precipitation falls as snow ("snow level"), from numbers
// read off a weather model. Every input is optional: the more that is given, the narrower the
// answer. It is a rule-of-thumb estimate, NOT a forecast, and says so (see `confidence`).
//
// How it works:
//   1. A temperature profile is built from the levels that were given (2 m, 925, 850, 700, 500
//      hPa). The heights of those levels come from the geopotential heights if given, otherwise
//      from the standard atmosphere, corrected with the hypsometric equation.
//   2. Two heights are found in that profile:
//        - the freezing level (0 °C), minus the layer in which falling snow still melts
//        - the wet-bulb level (about +1 °C), which already includes how dry the air is
//   3. The two are blended, then small, labelled adjustments are applied for precipitation
//      intensity, time of day, the wind and the time of year.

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
	/** geopotential heights, in metres */
	z850?: number;
	z500?: number;
	/** direction the wind comes FROM, in degrees, and its speed in km/h */
	windDirection?: number;
	windSpeedKmh?: number;
	/** precipitation, mm per hour */
	precipitation?: number;
	/** local hour, 0–23 (fractions allowed) */
	hour?: number;
	/** month, 1–12 */
	month?: number;
};

export type Adjustment = { label: string; meters: number; note: string };

export type Confidence = "good" | "fair" | "low";

export type SnowResult =
	| { ok: false; errors: string[] }
	| {
			ok: true;
			/** the estimate, rounded to 50 m */
			snowLevel: number;
			low: number;
			high: number;
			/** the whole profile is at or below freezing: it snows down to the surface height */
			snowAtSurface: boolean;
			freezingLevel: number | null;
			wetBulbLevel: number | null;
			adjustments: Adjustment[];
			confidence: Confidence;
			/** what would make the estimate better */
			tips: string[];
			/** facts about how it was calculated, shown under the result */
			notes: string[];
	  };

const R_OVER_G = 287.05 / 9.80665; // metres per kelvin, for the hypsometric equation
const ISA_HEIGHTS = { 925: 762, 850: 1457, 700: 3012, 500: 5574 } as const;
const LAPSE = 0.0065; // K per metre, used above the highest level that was given

const finite = (value: number | undefined): value is number =>
	typeof value === "number" && Number.isFinite(value);

const round50 = (value: number) => Math.round(value / 50) * 50;

// Thickness of the layer between two pressure levels, for a mean temperature in °C.
const thickness = (meanC: number, low: number, high: number) =>
	R_OVER_G * (meanC + 273.15) * Math.log(low / high);

/** Relative humidity (%) from temperature and dew point (°C), Magnus formula. */
export function humidityFromDewPoint(tempC: number, dewC: number): number {
	const a = 17.625;
	const b = 243.04;
	const rh = 100 * Math.exp((a * dewC) / (b + dewC) - (a * tempC) / (b + tempC));

	return Math.min(100, Math.max(1, rh));
}

/** Wet-bulb temperature (°C) from temperature and relative humidity, Stull (2011). */
export function wetBulb(tempC: number, rh: number): number {
	const h = Math.min(99, Math.max(5, rh));

	return (
		tempC * Math.atan(0.151977 * Math.sqrt(h + 8.313659)) +
		Math.atan(tempC + h) -
		Math.atan(h - 1.676331) +
		0.00391838 * h ** 1.5 * Math.atan(0.023101 * h) -
		4.686035
	);
}

type Point = { z: number; t: number; rh: number; rhGiven: boolean };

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

export function estimateSnowLevel(input: SnowInput): SnowResult {
	const errors: string[] = [];
	const check = (name: string, value: number | undefined, min: number, max: number) => {
		if (finite(value) && (value < min || value > max)) {
			errors.push(`${name}: η τιμή πρέπει να είναι από ${min} έως ${max}.`);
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
		check(name, value, -70, 50);
	}

	for (const [name, value] of [
		["Υγρασία 2 m", input.rh2m],
		["Υγρασία 850 hPa", input.rh850],
		["Υγρασία 700 hPa", input.rh700],
	] as const) {
		check(name, value, 0, 100);
	}

	check("Γεωδυναμικό 850 hPa", input.z850, 500, 2500);
	check("Γεωδυναμικό 500 hPa", input.z500, 4000, 6500);
	check("Κατεύθυνση ανέμου", input.windDirection, 0, 360);
	check("Ένταση ανέμου", input.windSpeedKmh, 0, 300);
	check("Υετός", input.precipitation, 0, 200);
	check("Ώρα", input.hour, 0, 24);
	check("Υψόμετρο σημείου", input.surfaceElevation, -100, 3000);

	const temps = {
		925: input.t925,
		850: input.t850,
		700: input.t700,
		500: input.t500,
	};
	const levelTemps = Object.values(temps).filter(finite);
	const coverage = levelTemps.length + (finite(input.t2m) ? 1 : 0);

	if (coverage === 0) {
		errors.push("Χρειάζεται τουλάχιστον μία θερμοκρασία (στα 2 m ή σε κάποιο επίπεδο πίεσης).");
	}

	if (errors.length > 0) return { ok: false, errors };

	const surfaceZ = finite(input.surfaceElevation) ? input.surfaceElevation : 0;
	const precipitating = finite(input.precipitation) && input.precipitation > 0;
	const heavy = finite(input.precipitation) ? input.precipitation : 0;
	const assumedRh = precipitating ? (heavy >= 2 ? 95 : 92) : 80;

	// ---- heights of the pressure levels -------------------------------------------------
	const meanOr = (a: number | undefined, b: number | undefined, fallback: number) => {
		const known = [a, b].filter(finite);

		return known.length > 0 ? known.reduce((sum, v) => sum + v, 0) / known.length : fallback;
	};

	const z850 =
		input.z850 ??
		(finite(input.z500)
			? input.z500 -
				thickness(meanOr(input.t850, input.t500, -12), 850, 500)
			: ISA_HEIGHTS[850]);
	const z925 = z850 - thickness(meanOr(input.t925, input.t850, 8), 925, 850);
	const z700 = z850 + thickness(meanOr(input.t850, input.t700, -3), 850, 700);
	const z500 = input.z500 ?? z700 + thickness(meanOr(input.t700, input.t500, -14), 700, 500);

	const heights = { 925: z925, 850: z850, 700: z700, 500: z500 };

	// ---- humidity -----------------------------------------------------------------------
	const surfaceRh = finite(input.rh2m)
		? input.rh2m
		: finite(input.td2m) && finite(input.t2m)
			? humidityFromDewPoint(input.t2m, Math.min(input.td2m, input.t2m))
			: undefined;
	const rhGiven = {
		surface: finite(surfaceRh),
		850: finite(input.rh850),
		700: finite(input.rh700),
	};
	const anyRh = rhGiven.surface || rhGiven[850] || rhGiven[700];

	const rhAt = (level: 925 | 850 | 700 | 500): number => {
		if (level === 850 && finite(input.rh850)) return input.rh850;
		if (level === 700 && finite(input.rh700)) return input.rh700;

		return assumedRh;
	};

	// ---- the profile --------------------------------------------------------------------
	const points: Point[] = [];

	for (const level of [925, 850, 700, 500] as const) {
		const t = temps[level];

		if (finite(t)) {
			points.push({
				z: heights[level],
				t,
				rh: rhAt(level),
				rhGiven: (level === 850 && rhGiven[850]) || (level === 700 && rhGiven[700]),
			});
		}
	}

	if (finite(input.t2m)) {
		points.push({
			z: surfaceZ,
			t: input.t2m,
			rh: surfaceRh ?? assumedRh,
			rhGiven: rhGiven.surface,
		});
	} else {
		// no surface value: the lowest level given is carried down to the surface
		const lowest = [...points].sort((a, b) => a.z - b.z)[0];

		points.push({
			z: surfaceZ,
			t: lowest.t + (lowest.z - surfaceZ) * LAPSE,
			rh: lowest.rh,
			rhGiven: false,
		});
	}

	points.sort((a, b) => a.z - b.z);

	// levels below the surface (a high place with a low model level) do not count
	const profile = points.filter((point, index) => index === 0 || point.z > surfaceZ);

	// ---- the two heights ----------------------------------------------------------------
	const freezing = crossing(profile, (p) => p.t, 0);
	const meanRh = profile.reduce((sum, p) => sum + p.rh, 0) / profile.length;
	const meltLayer = Math.max(120, 400 - 2.5 * meanRh);
	const fromFreezing = freezing.z - meltLayer;

	const monthShift = [0, 0, 0, 25, 50, 80, 0, 0, 0, 0, 80, 25, 10]; // index = month; 1..12
	const month = finite(input.month) ? Math.round(input.month) : undefined;
	const monthMeters = month && month >= 1 && month <= 12 ? monthShift[month] : 0;

	const wetThreshold = 1.0;
	const wet = crossing(profile, (p) => wetBulb(p.t, p.rh), wetThreshold);
	const wetBulbLevel = wet.z;

	const weightWet = anyRh ? 0.6 : 0.3;
	let level = weightWet * wetBulbLevel + (1 - weightWet) * fromFreezing;

	const snowAtSurface = freezing.atSurface || (wet.atSurface && fromFreezing <= surfaceZ);

	// ---- adjustments --------------------------------------------------------------------
	const adjustments: Adjustment[] = [];
	const adjust = (label: string, meters: number, note: string) => {
		if (Math.abs(meters) >= 5) {
			adjustments.push({ label, meters: Math.round(meters), note });
			level += meters;
		}
	};

	if (precipitating) {
		adjust(
			"Ένταση υετού",
			-Math.min(300, 45 * Math.sqrt(heavy)),
			"Η ισχυρή βροχόπτωση ψύχει τον αέρα καθώς λιώνει το χιόνι και κατεβάζει το όριο.",
		);
	}

	if (finite(input.hour)) {
		const damp = 1 - Math.min(1, heavy / 5);
		const season = month ? (month === 12 || month <= 2 ? 0.6 : 1) : 1;

		adjust(
			"Ώρα της ημέρας",
			60 * Math.cos(((input.hour - 15) * 2 * Math.PI) / 24) * damp * season,
			"Το απόγευμα η επιφάνεια ζεσταίνεται και το όριο ανεβαίνει· τη νύχτα κατεβαίνει.",
		);
	}

	if (finite(input.windDirection) && finite(input.windSpeedKmh)) {
		const amplitude = Math.min(120, 2 * input.windSpeedKmh);
		const toward = Math.cos(((input.windDirection - 30) * Math.PI) / 180);

		adjust(
			"Άνεμος",
			-amplitude * toward,
			"Ψυχροί βόρειοι/βορειοανατολικοί άνεμοι κατεβάζουν το όριο· νότιοι και νοτιοδυτικοί το ανεβάζουν.",
		);
	}

	if (monthMeters !== 0) {
		adjust(
			"Εποχή του χρόνου",
			monthMeters,
			"Σε φθινόπωρο και άνοιξη το έδαφος και η θάλασσα είναι θερμότερα και το χιόνι λιώνει πιο εύκολα.",
		);
	}

	if (snowAtSurface) level = surfaceZ;

	level = Math.max(surfaceZ <= 0 ? 0 : surfaceZ, level);

	// ---- how sure ----------------------------------------------------------------------
	let spread = 380 - 45 * coverage;

	if (anyRh) spread -= 30;
	if (finite(input.z850) || finite(input.z500)) spread -= 20;
	if (precipitating) spread -= 15;

	spread += 0.5 * Math.abs(fromFreezing - wetBulbLevel);
	spread = Math.min(450, Math.max(100, spread));

	const confidence: Confidence = spread <= 190 ? "good" : spread <= 270 ? "fair" : "low";
	const snowLevel = round50(level);

	const tips: string[] = [];
	const missing = (flag: boolean, text: string) => {
		if (!flag) tips.push(text);
	};

	missing(finite(input.t2m), "Θερμοκρασία στα 2 m: δείχνει πόσο ζεστός είναι ο αέρας κοντά στο έδαφος.");
	missing(finite(input.t850), "Θερμοκρασία στα 850 hPa: είναι το πιο χρήσιμο επίπεδο για το όριο του χιονιού.");
	missing(finite(input.t925), "Θερμοκρασία στα 925 hPa: ακριβεί στα χαμηλά υψόμετρα.");
	missing(anyRh, "Υγρασία (σημείο δρόσου ή RH): με ξηρό αέρα το χιόνι λιώνει πιο χαμηλά.");
	missing(finite(input.z850) || finite(input.z500), "Γεωδυναμικό ύψος: βάζει τα επίπεδα στο σωστό ύψος.");
	missing(finite(input.precipitation), "Ένταση υετού: η ισχυρή βροχόπτωση κατεβάζει το όριο.");

	const notes: string[] = [];

	if (!anyRh) {
		notes.push(`Δεν δόθηκε υγρασία: υποθέσαμε ${assumedRh}% στα επίπεδα και στο έδαφος.`);
	}

	if (!finite(input.z850) && !finite(input.z500)) {
		notes.push("Δεν δόθηκε γεωδυναμικό ύψος: τα ύψη των επιπέδων υπολογίστηκαν από την τυπική ατμόσφαιρα.");
	}

	if (!finite(input.t2m)) {
		notes.push("Δεν δόθηκε θερμοκρασία στα 2 m: η θερμοκρασία στο έδαφος εκτιμήθηκε από το χαμηλότερο επίπεδο.");
	}

	return {
		ok: true,
		snowLevel,
		low: Math.max(0, round50(level - spread)),
		high: round50(level + spread),
		snowAtSurface,
		freezingLevel: snowAtSurface && freezing.atSurface ? null : round50(freezing.z),
		wetBulbLevel: round50(wetBulbLevel),
		adjustments,
		confidence,
		tips,
		notes,
	};
}

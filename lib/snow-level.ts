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
	const rate = finite(input.precipitation) ? input.precipitation : 0;
	const precipitating = rate > 0;
	const assumedRh = precipitating ? (rate >= 2 ? 95 : 92) : 80;
	const z850Given = finite(input.z850) ? input.z850 * 10 : undefined;
	const z500Given = finite(input.z500) ? input.z500 * 10 : undefined;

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
		// no surface value: the lowest level given is carried down to the surface
		const lowest = [...points].sort((a, b) => a.z - b.z)[0];

		points.push({
			z: surfaceZ,
			t: lowest.t + (lowest.z - surfaceZ) * LAPSE,
			rh: lowest.rh,
			p: pressureAtHeight(surfaceZ),
		});
	}

	points.sort((a, b) => a.z - b.z);

	// levels below the surface (a high place with a low model level) do not count
	const profile = points.filter((point, index) => index === 0 || point.z > surfaceZ);
	const wetOf = (point: Point) => wetBulb(point.t, point.rh, point.p);

	// ---- the heights, before any correction -----------------------------------------------
	const freezing = crossing(profile, (p) => p.t, 0);
	const wet = crossing(profile, wetOf, SNOW_WET_BULB);

	const meanRh = profile.reduce((sum, p) => sum + p.rh, 0) / profile.length;
	const fromFreezing = freezing.z - (FREEZING_TO_SNOW_M + (meanRh < 70 ? 50 : 0));
	const weightWet = anyRh ? 0.7 : 0.4;
	const base = weightWet * wet.z + (1 - weightWet) * fromFreezing;

	const settle = settlingWetBulb(rate);
	const month = finite(input.month) ? Math.round(input.month) : undefined;
	const groundWarmth = month
		? (({ 10: -0.5, 11: -0.25, 3: -0.25, 4: -0.5, 5: -0.8, 9: -0.8 } as Record<number, number>)[
				month
			] ?? 0)
		: 0;
	const daytime = finite(input.hour) && input.hour >= 9 && input.hour < 17;
	const sunWarmth = daytime ? -0.2 / (1 + rate) : 0;
	const settleLimit = settle + groundWarmth + sunWarmth;
	const settling = crossing(profile, wetOf, settleLimit);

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

	const snowRaw = base + shift;
	const snowAtSurface = wet.atSurface && snowRaw <= surfaceZ;
	const snowLevel = Math.max(surfaceZ, snowRaw);

	// settling uses the same cooling and trend, but not the time of day (it is in its limit)
	const settleShift = adjustments
		.filter((adjustment) => adjustment.label !== "Ώρα της ημέρας")
		.reduce((sum, adjustment) => sum + adjustment.meters, 0);
	const accumulationRaw = settling.z + settleShift;
	const accumulationAtSurface = settling.atSurface && accumulationRaw <= surfaceZ;
	const accumulationLevel = Math.max(snowLevel, accumulationRaw, surfaceZ);

	// ---- how sure ----------------------------------------------------------------------
	let spread = 450 - 60 * coverage;

	if (anyRh) spread -= 25;
	else spread += 25;
	if (finite(input.z850) || finite(input.z500)) spread -= 10;
	if (precipitating) spread -= 10;

	spread += 0.4 * Math.abs(fromFreezing - wet.z);
	spread = Math.min(450, Math.max(100, spread));

	let confidence: Confidence = spread <= 180 ? "good" : spread <= 280 ? "fair" : "low";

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

	const notes: string[] = [];

	if (!anyRh) {
		notes.push(`Δεν δόθηκε υγρασία: υποθέσαμε ${assumedRh}% στα επίπεδα και στο έδαφος.`);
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
		notes.push("Δεν δόθηκε υετός: η χιονοστρώση υπολογίστηκε για ασθενή χιονόπτωση.");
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
		freezingLevel: freezing.atSurface ? null : roundTo(freezing.z, 50),
		wetBulbLevel: wet.atSurface ? null : roundTo(wet.z, 50),
		adjustments,
		confidence,
		warnings,
		tips,
		notes,
	};
}

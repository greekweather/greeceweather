// Surface-based parcel estimate from a few levels. Indicative, not a full sounding analysis.
export type ProfileInput = Record<
	"t" | "td" | "t850" | "td850" | "t700" | "td700" | "t500" | "ws" | "wd" | "ws500" | "wd500",
	number
>;

const es = (t: number) => 6.112 * Math.exp((17.62 * t) / (243.12 + t));
const ratio = (t: number, p: number) => (0.622 * es(t)) / (p - es(t));

export function analyseStorm(i: ProfileInput) {
	const env: [number, number][] = [
		[1013, i.t],
		[850, i.t850],
		[700, i.t700],
		[500, i.t500],
		[300, i.t500 - 27],
		[200, i.t500 - 40],
	];
	const envAt = (p: number) => {
		const n = Math.max(
			1,
			env.findIndex(([level]) => level <= p),
		);
		const [p1, t1] = env[n - 1];
		const [p2, t2] = env[n];
		return t1 + ((t2 - t1) * Math.log(p1 / p)) / Math.log(p1 / p2);
	};

	let T = i.t + 273.15;
	const w = ratio(i.td, 1013);
	let cape = 0;
	let cin = 0;
	let li = 0;
	for (let p = 1013; p > 200; p -= 5) {
		const c = T - 273.15;
		const rs = ratio(c, p);
		const L = 2.5e6;
		// dry adiabat until saturation, then the pseudo-adiabat
		const dTdp =
			rs > w
				? (0.2857 * T) / p
				: (287 * T + L * rs) / (1004 + (L * L * rs * 0.622) / (287 * T * T)) / p;
		const buoyancy = 287 * (c - envAt(p)) * (5 / p);
		if (buoyancy > 0) cape += buoyancy;
		else if (cape === 0) cin += buoyancy;
		if (p >= 500 && p < 505) li = i.t500 - c;
		T -= dTdp * 5;
	}

	const k = i.t850 - i.t500 + i.td850 - (i.t700 - i.td700);
	const tt = i.t850 + i.td850 - 2 * i.t500;
	const wind = (s: number, d: number) => [
		s * Math.sin((d * Math.PI) / 180),
		s * Math.cos((d * Math.PI) / 180),
	];
	const a = wind(i.ws, i.wd);
	const b = wind(i.ws500, i.wd500);
	const shear = Math.hypot(b[0] - a[0], b[1] - a[1]); // km/h, surface to 500 hPa
	const lcl = Math.max(0, 125 * (i.t - i.td));

	return { cape, cin, li, k, tt, shear, lcl };
}

// [label, unit, min, max, description]
export const INDICES = {
	cape: [
		"CAPE",
		"J/kg",
		0,
		8000,
		"Η ενέργεια για ανοδικά ρεύματα. Κάτω από 500 μικρή, 1000–2500 σημαντική, πάνω από 2500 πολύ μεγάλη.",
	],
	cin: [
		"CIN",
		"J/kg",
		-1000,
		0,
		"Το «καπάκι» που εμποδίζει την έναρξη (αρνητική τιμή). Από 0 έως −50 σπάει εύκολα, κάτω από −200 σχεδόν ποτέ.",
	],
	li: [
		"Lifted Index",
		"°C",
		-15,
		30,
		"Διαφορά θερμοκρασίας περιβάλλοντος και ανυψούμενου αέρα στα 500 hPa. Αρνητικό σημαίνει αστάθεια, κάτω από −6 έντονη.",
	],
	k: [
		"K index",
		"",
		-40,
		50,
		"Πόσο ευνοούνται καταιγίδες με πολλή βροχή. Πάνω από 30 συχνές, πάνω από 35 κίνδυνος πλημμύρας.",
	],
	tt: [
		"Total Totals",
		"",
		0,
		70,
		"Αστάθεια από τη θερμοκρασία και υγρασία 850–500 hPa. Πάνω από 44 καταιγίδες, πάνω από 52 ισχυρές.",
	],
	shear: [
		"Διάτμηση 0–6 km",
		"km/h",
		0,
		250,
		"Μεταβολή του ανέμου με το ύψος. Πάνω από 35 πολυκυτταρικές, πάνω από 65 πιθανές υπερκυτταρικές.",
	],
	srh: [
		"SRH 0–3 km",
		"m²/s²",
		-500,
		1000,
		"Πόσο στρίβει ο άνεμος χαμηλά, άρα η τάση για περιστροφή. Πάνω από 150 αξιόλογη.",
	],
	lcl: [
		"LCL",
		"m",
		0,
		5000,
		"Το ύψος της βάσης του νέφους. Χαμηλή βάση (κάτω από 1200 m) ευνοεί ανεμοστρόβιλο, ψηλή ευνοεί ριπές.",
	],
	pwat: [
		"Υετίσιμο νερό (PWAT)",
		"mm",
		0,
		80,
		"Όλος ο υδρατμός της στήλης. Πάνω από 30 mm δυνατή βροχή, πάνω από 40 mm πολύ δυνατή.",
	],
	zero: [
		"Ύψος ισόθερμης 0 °C",
		"m",
		0,
		6000,
		"Όσο ψηλότερα, τόσο περισσότερο λιώνει το χαλάζι πριν φτάσει στο έδαφος.",
	],
	lapse: [
		"Πτώση θερμοκρασίας 700–500 hPa",
		"°C/km",
		-5,
		15,
		"Πάνω από 7 ισχυρά ανοδικά και χαλάζι. Πάνω από 9,8 είναι αδύνατο.",
	],
} as const;

export type Key = keyof typeof INDICES;

export function estimateStorm(input: Partial<Record<Key, number>>) {
	const errors = (Object.keys(input) as Key[]).flatMap((key) => {
		const [label, , min, max] = INDICES[key];
		const value = input[key] as number;
		return value < min || value > max
			? [`${label}: η τιμή πρέπει να είναι από ${min} έως ${max}.`]
			: [];
	});
	if (errors.length) return { ok: false as const, errors };

	const { cape, cin, li, k, tt, shear, srh, lcl, pwat, zero, lapse } = input;
	const issues: { severity: "error" | "warning"; text: string }[] = [];
	const issue = (when: boolean, text: string, severity: "error" | "warning" = "warning") => {
		if (when) issues.push({ severity, text });
	};
	issue(
		(lapse ?? 0) > 9.8,
		"Η πτώση θερμοκρασίας ξεπερνά την ξηρή αδιαβατική (9,8 °C/km). Αυτό δεν συμβαίνει σε τέτοιο στρώμα.",
		"error",
	);
	issue(
		(cape ?? 0) > 1500 && (li ?? 0) > 2,
		"Μεγάλο CAPE με θετικό Lifted Index: οι δύο τιμές αντιφάσκουν.",
		"error",
	);
	issue(
		(li ?? 0) < -5 && cape !== undefined && cape < 200,
		"Πολύ αρνητικό Lifted Index με ελάχιστο CAPE: έλεγξε τις τιμές.",
	);
	const impossible = issues.some((i) => i.severity === "error");

	const clamp = (x: number) => Math.min(1, Math.max(0, x));
	const ramp = (x: number, low: number, high: number) => clamp((x - low) / (high - low));

	// instability from whatever was given; CAPE counts double
	const signs: number[] = [];
	if (cape !== undefined) signs.push(ramp(cape, 100, 1500), ramp(cape, 100, 1500));
	if (li !== undefined) signs.push(ramp(-li, -1, 5));
	if (k !== undefined) signs.push(ramp(k, 20, 36));
	if (tt !== undefined) signs.push(ramp(tt, 42, 54));
	const unstable = signs.length ? signs.reduce((a, b) => a + b, 0) / signs.length : undefined;

	// without CAPE, a rough equivalent from the other indices
	const energy = cape ?? (unstable ?? 0) * 1500;
	const cap = cin === undefined ? 1 : 1 - 0.9 * ramp(-cin, 50, 250);
	const storm = (unstable ?? 0) * cap;
	const wind = shear ?? 0;
	const organised = ramp(wind, 30, 75);

	// a high freezing level melts hail; steep mid-level lapse rates feed it
	const melt = zero === undefined ? 1 : 1.15 - 0.45 * ramp(zero, 3000, 4800);
	const steep = lapse === undefined ? 1 : 0.8 + 0.4 * ramp(lapse, 5.5, 8);
	const hail = clamp(storm * (0.6 * ramp(energy, 500, 2500) + 0.4 * organised) * melt * steep);
	const gusts = clamp(
		storm * (0.4 * ramp(energy, 500, 2500) + 0.4 * organised + 0.2 * ramp(lcl ?? 1000, 800, 2500)),
	);
	const flood = clamp(
		storm * (0.4 * ramp(pwat ?? 28, 20, 45) + 0.3 * ramp(k ?? 28, 24, 40) + 0.3 * (1 - organised)),
	);
	const supercell =
		storm *
		ramp(wind, 55, 80) *
		ramp(energy, 500, 1500) *
		(srh === undefined ? 0.8 : 0.4 + 0.6 * ramp(srh, 50, 250));
	const tornado = supercell * ramp(srh ?? 100, 80, 300) * (1 - ramp(lcl ?? 1200, 1000, 2000));

	const percent = (p: number) => Math.round(p * 20) * 5;
	const chances: [string, number][] = [
		["Καταιγίδα (αν υπάρξει έναυσμα)", percent(storm)],
		["Μεγάλο χαλάζι (2 cm και άνω)", percent(hail)],
		["Καταστροφικές ριπές (90 km/h και άνω)", percent(gusts)],
		["Τοπικές πλημμύρες", percent(flood)],
		["Υπερκυτταρική", percent(supercell)],
		["Ανεμοστρόβιλος", percent(tornado)],
	];

	const active = storm >= 0.2;
	const type = !active
		? unstable !== undefined && unstable >= 0.3
			? "Αστάθεια με ισχυρό καπάκι: δύσκολα ξεσπά καταιγίδα"
			: "Δεν ευνοούνται καταιγίδες"
		: supercell >= 0.3
			? "Οργανωμένες, πιθανές υπερκυτταρικές"
			: wind >= 35
				? "Πολυκυτταρικές ή γραμμές καταιγίδων"
				: "Μεμονωμένες, σύντομες καταιγίδες";
	const level = !active ? 0 : Math.max(hail, gusts, flood, supercell) >= 0.5 ? 3 : 2;

	const reasons: string[] = [];
	const say = (when: boolean, text: string) => when && reasons.push(text);
	say(
		energy >= 1500,
		"Υπάρχει πολλή ενέργεια, άρα δυνατά ανοδικά ρεύματα που κρατούν μεγάλο χαλάζι στον αέρα.",
	);
	say(
		(cin ?? 0) <= -100,
		"Το καπάκι είναι ισχυρό: χρειάζεται έναυσμα, όπως μέτωπο, βουνό ή σύγκλιση ανέμων. Αν σπάσει, η έκρηξη μπορεί να είναι απότομη.",
	);
	say(
		wind >= 65,
		"Η ισχυρή διάτμηση χωρίζει τα ανοδικά από τα καθοδικά ρεύματα, έτσι η καταιγίδα διαρκεί περισσότερο.",
	);
	say(
		active && shear !== undefined && wind < 30,
		"Με ασθενή διάτμηση οι καταιγίδες σβήνουν γρήγορα, αλλά κινούνται αργά και ρίχνουν πολύ νερό στο ίδιο σημείο.",
	);
	say((zero ?? 0) >= 4000, "Η ψηλή ισόθερμη 0 °C λιώνει μέρος του χαλαζιού.");
	say(
		active && (lcl ?? 0) >= 2000,
		"Η ψηλή βάση σημαίνει ξηρό αέρα από κάτω: ευνοούνται απότομες ριπές.",
	);

	const missing = (["cape", "cin", "shear"] as const)
		.filter((key) => input[key] === undefined)
		.map((key) => INDICES[key][0]);
	const confidence =
		impossible || unstable === undefined
			? "low"
			: !missing.length
				? "good"
				: missing.length === 1
					? "fair"
					: "low";

	return {
		ok: true as const,
		type,
		level,
		chances,
		reasons,
		issues,
		impossible,
		missing,
		confidence,
	};
}

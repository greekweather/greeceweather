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
		11000,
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
		if (when)
			issues.push({
				severity,
				text: `${severity === "error" ? "Αδύνατο" : "Πολύ δύσκολο"}: ${text}`,
			});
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
	// combinations that the atmosphere all but never produces
	const has = (v: number | undefined, test: (x: number) => boolean) => v !== undefined && test(v);
	issue(
		has(zero, (z) => z < 500) && has(cape, (c) => c > 1000),
		"Με την ισόθερμη 0 °C σχεδόν στο έδαφος, τόσο μεγάλο CAPE δεν συμβαίνει.",
		"error",
	);
	issue(
		has(zero, (z) => z >= 500 && z < 1800) && has(cape, (c) => c > 2000),
		"Τόσο ισχυρή αστάθεια με τόσο χαμηλή ισόθερμη 0 °C είναι εξαιρετικά σπάνια.",
	);
	issue(
		has(zero, (z) => z < 1000) && has(pwat, (p) => p > 30),
		"Πολύ ψυχρή ατμόσφαιρα δεν χωράει τόσο υδρατμό (PWAT).",
		"error",
	);
	issue(
		has(pwat, (p) => p < 12) && has(cape, (c) => c > 3000),
		"Πολύ μεγάλο CAPE με τόσο ξηρή στήλη: έλεγξε τις τιμές.",
	);
	issue(
		has(pwat, (p) => p < 15) && has(k, (v) => v > 38),
		"Τόσο υψηλό K με τόσο λίγο υδρατμό δεν συνηθίζεται.",
	);
	issue(
		has(cape, (c) => c > 6000),
		"CAPE πάνω από 6000 J/kg είναι ακραίο, σπάνιο ακόμη και στα πιο εκρηκτικά περιβάλλοντα.",
	);
	issue(
		has(lapse, (l) => l < 4) && has(cape, (c) => c > 3000),
		"Με τόσο ασθενή πτώση θερμοκρασίας, τόσο μεγάλο CAPE είναι απίθανο.",
	);
	issue(
		has(zero, (z) => z > 5200),
		"Ισόθερμη 0 °C πάνω από τα 5200 m είναι ακραία τιμή.",
	);
	// rules that follow from how the indices are defined
	issue(
		has(li, (l) => l < 0) && has(cape, (c) => c < -(li as number) * 40),
		"Τόσο αρνητικό Lifted Index σημαίνει αισθητή άνωση, άρα μεγαλύτερο CAPE.",
	);
	issue(
		has(li, (l) => l < 0) && has(cape, (c) => c > -(li as number) * 600),
		"Τόσο μεγάλο CAPE θέλει πολύ πιο αρνητικό Lifted Index.",
	);
	issue(
		has(li, (l) => l > 3) && has(cape, (c) => c > 500),
		"Με σαφώς θετικό Lifted Index δεν βγαίνει τέτοιο CAPE.",
	);
	issue(
		has(tt, (t) => t >= 55) && has(cape, (c) => c < 500),
		"TT από 55 και πάνω δείχνει πολύ απότομη πτώση θερμοκρασίας με υγρασία: με τόσο μικρό CAPE σχεδόν δεν συνδυάζεται.",
	);
	issue(
		has(tt, (t) => t >= 55) && has(li, (l) => l > 1),
		"Τόσο υψηλό TT με θετικό Lifted Index σχεδόν δεν συνδυάζεται.",
	);
	issue(
		has(lapse, (l) => l > 0) && has(tt, (t) => t > 2 * 4.1 * (lapse as number) + 6),
		"Το TT δεν μπορεί να είναι τόσο υψηλό με αυτή την πτώση θερμοκρασίας (TT ≤ 2 × διαφορά T850 − T500).",
	);
	issue(
		has(tt, (t) => t > 70),
		"TT πάνω από 70 δεν παρατηρείται.",
	);
	issue(
		has(k, (v) => v > 35) && has(tt, (t) => t < 40),
		"K πάνω από 35 με TT κάτω από 40 σχεδόν δεν συνδυάζεται.",
	);
	const shearMs = (shear ?? 0) / 3.6;
	issue(
		shear !== undefined && has(srh, (v) => Math.abs(v) > 1.5 * shearMs * shearMs + 80),
		"Τόσο μεγάλο SRH χρειάζεται πολύ ισχυρότερη διάτμηση.",
	);
	issue(
		has(lcl, (v) => v > 3000) && has(pwat, (p) => p > 40),
		"Βάση νέφους πάνω από 3000 m σημαίνει ξηρό αέρα χαμηλά (περίπου 125 m ανά °C διαφοράς T − Td), όχι τόσο υγρή στήλη.",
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

	// parcel theory: the fastest possible updraft is sqrt(2 CAPE); entrainment roughly halves it
	const updraft = Math.sqrt(2 * Math.max(0, energy));
	const U = wind / 3.6;
	const sig = (x: number) => 1 / (1 + Math.exp(-x));
	// a 2 cm hailstone falls at about 24 m/s, so the updraft has to be faster than that
	const melt = zero === undefined ? 1 : 1.1 - 0.5 * ramp(zero, 3000, 5000);
	const snowy = zero !== undefined && zero < 600;
	const hail = clamp(storm * sig((0.5 * updraft - 23.7) / 5) * (0.6 + 0.4 * organised) * melt);
	// downdraft from evaporation under the cloud base, plus part of the wind aloft (m/s)
	const depth = (lcl ?? 1000) / 1000;
	const down = Math.sqrt((2 * 9.81 * (3.8 * depth) * depth * 500) / 290);
	const gust = Math.hypot(down + 0.2 * updraft, 0.5 * U);
	const gusts = clamp(storm * sig((gust - 25) / 4));
	const flood = clamp(
		(snowy ? 0.2 : 1) * storm * (0.6 * ramp(pwat ?? 28, 20, 45) + 0.4 * (1 - organised)),
	);
	// bulk Richardson number (Weisman and Klemp): supercells mostly between 10 and 45
	const brn = U > 0 ? energy / (0.5 * U * U) : undefined;
	const balance =
		brn === undefined ? 0 : brn < 10 ? brn / 10 : brn <= 45 ? 1 : clamp(1 - (brn - 45) / 55);
	const supercell = storm * sig((U - 18) / 2.5) * balance;
	// significant tornado parameter (Thompson et al.)
	const stp =
		srh === undefined || U < 12.5
			? 0
			: (energy / 1500) *
				clamp((2000 - (lcl ?? 1200)) / 1000) *
				(Math.max(0, srh) / 150) *
				Math.min(1.5, U / 20) *
				clamp((200 + (cin ?? 0)) / 150);
	const tornado = storm * Math.min(0.95, 0.35 * stp);

	// the largest stone the updraft can hold up: its fall speed equals the updraft
	// (ice 900 kg/m3, air 0.7 kg/m3, drag 0.6), then some of it melts on the way down
	const hailCm =
		(((0.5 * updraft) ** 2 * 3 * 0.6 * 0.7) / (4 * 9.81 * 900)) * 100 * Math.min(1, melt);
	const hailSize =
		storm < 0.2 || snowy || hailCm < 0.5
			? "δεν αναμένεται"
			: `έως περίπου ${hailCm < 2 ? hailCm.toFixed(1).replace(".", ",") : Math.min(20, Math.round(hailCm))} cm`;

	const physics: [string, string][] = [
		["Μέγιστο θεωρητικό ανοδικό", `${Math.round(updraft)} m/s`],
		["Εκτιμώμενη ριπή καθοδικού", `${Math.round((gust * 3.6) / 5) * 5} km/h`],
		["Εκτιμώμενο μέγεθος χαλαζιού", hailSize],
		["Bulk Richardson (BRN)", brn === undefined ? "—" : String(Math.round(brn))],
		["Δείκτης ανεμοστρόβιλου (STP)", srh === undefined ? "χρειάζεται SRH" : stp.toFixed(1)],
	];

	// never 100: nothing in the weather is certain
	const percent = (p: number) => Math.min(95, Math.round(p * 20) * 5);
	const chances: [string, number][] = [
		["Καταιγίδα (αν υπάρξει έναυσμα)", percent(storm)],
		["Μεγάλο χαλάζι (2 cm και άνω)", percent(hail)],
		["Καταστροφικές ριπές (90 km/h και άνω)", percent(gusts)],
		["Πλημμύρες", percent(flood)],
		["Υπερκυτταρική", percent(supercell)],
		["Πιθανότητα ανεμοστρόβιλου", percent(tornado)],
	];

	const active = storm >= 0.2;
	const type = !active
		? unstable !== undefined && unstable >= 0.3
			? "Αστάθεια με ισχυρό καπάκι: δύσκολα ξεσπά καταιγίδα"
			: "Δεν ευνοούνται καταιγίδες"
		: supercell >= 0.3
			? supercell >= 0.7
				? "Καλά οργανωμένες, πολύ ευνοϊκό περιβάλλον για υπερκύτταρα"
				: "Οργανωμένες, ευνοείται η ανάπτυξη υπερκυττάρων"
			: wind >= 35
				? "Πολυκυτταρικές ή γραμμές καταιγίδων"
				: "Μεμονωμένες, σύντομες καταιγίδες";
	const level = !active ? 0 : Math.max(hail, gusts, flood, supercell) >= 0.5 ? 3 : 2;

	const reasons: string[] = [];
	const say = (when: boolean, text: string) => when && reasons.push(text);
	say(
		snowy,
		"Με την ισόθερμη 0 °C τόσο χαμηλά ο υετός πέφτει κυρίως ως χιόνι. Πλημμύρα μπορεί να ακολουθήσει όταν λιώσει ή αν βρέξει πάνω στο χιόνι.",
	);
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
		physics,
		reasons,
		issues,
		impossible,
		missing,
		confidence,
	};
}

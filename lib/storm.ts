// Surface-based parcel estimate from a few levels. Indicative, not a full sounding analysis.
export type StormInput = Record<
	"t" | "td" | "t850" | "td850" | "t700" | "td700" | "t500" | "ws" | "wd" | "ws500" | "wd500",
	number
>;

const es = (t: number) => 6.112 * Math.exp((17.62 * t) / (243.12 + t));
const ratio = (t: number, p: number) => (0.622 * es(t)) / (p - es(t));

export function analyseStorm(i: StormInput) {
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

	const storms = cape >= 100 && cin > -150;
	const severe = shear >= 65 && cape >= 800;
	const hail =
		!storms || cape < 500
			? "απίθανο"
			: cape > 2500 && shear >= 60
				? "πάνω από 5 cm πιθανό"
				: cape > 1500 || severe
					? "2–5 cm"
					: "μικρό, έως 2 cm";
	const dry = i.t700 - i.td700;
	const gust = !storms
		? 0
		: Math.round((35 + Math.sqrt(cape) * 0.9 + Math.min(dry, 20) * 1.5 + shear * 0.25) / 5) * 5;
	const rain = !storms
		? "—"
		: k >= 35 || (i.td >= 20 && shear < 40)
			? "πολύ ισχυρή, κίνδυνος πλημμύρας"
			: k >= 28
				? "ισχυρή"
				: "μέτρια";
	const lightning = !storms
		? "απίθανοι"
		: cape > 1500
			? "πολύ συχνοί"
			: cape > 500
				? "συχνοί"
				: "σποραδικοί";
	const type = !storms
		? "Δεν ευνοούνται καταιγίδες"
		: severe
			? "Οργανωμένες, πιθανές υπερκυτταρικές"
			: shear >= 35
				? "Πολυκυτταρικές ή γραμμές"
				: "Μεμονωμένες, σύντομες";
	const tornado = severe && lcl < 1200 && cape > 1000 ? "αυξημένος" : "χαμηλός";

	return {
		indices: [
			["CAPE", `${Math.round(cape)} J/kg`],
			["CIN", `${Math.round(cin)} J/kg`],
			["Lifted Index", li.toFixed(1)],
			["K", k.toFixed(0)],
			["Total Totals", tt.toFixed(0)],
			["Διάτμηση 0–6 km", `${Math.round(shear)} km/h`],
			["LCL", `${Math.round(lcl)} m`],
		],
		threats: [
			["Τύπος", type],
			["Χαλάζι", hail],
			["Ριπές ανέμου", gust ? `έως περίπου ${gust} km/h` : "—"],
			["Βροχή", rain],
			["Κεραυνοί", lightning],
			["Ανεμοστρόβιλος", tornado],
		],
	};
}

type Key = keyof StormInput;
const NAMES: Record<Key, string> = {
	t: "Θερμοκρασία 2 m",
	td: "Σημείο δρόσου 2 m",
	t850: "T 850 hPa",
	td850: "Td 850 hPa",
	t700: "T 700 hPa",
	td700: "Td 700 hPa",
	t500: "T 500 hPa",
	ws: "Άνεμος εδάφους",
	wd: "Διεύθυνση εδάφους",
	ws500: "Άνεμος 500 hPa",
	wd500: "Διεύθυνση 500 hPa",
};

// Like the snow tool: any value is enough; the rest are filled in and reported.
export function estimateStorm(input: Partial<StormInput>) {
	const errors: string[] = [];
	for (const key of Object.keys(input) as Key[]) {
		const v = input[key];
		if (v === undefined) continue;
		const [min, max] = key.startsWith("wd")
			? [0, 360]
			: key.startsWith("ws")
				? [0, 400]
				: [-80, 55];
		if (v < min || v > max)
			errors.push(`${NAMES[key]}: η τιμή πρέπει να είναι από ${min} έως ${max}.`);
	}
	for (const [t, td] of [
		["t", "td"],
		["t850", "td850"],
		["t700", "td700"],
	] as const) {
		if ((input[td] ?? -99) > (input[t] ?? 99))
			errors.push(`${NAMES[td]}: δεν γίνεται να ξεπερνά τη θερμοκρασία.`);
	}
	if (errors.length) return { ok: false as const, errors };

	const assumed: string[] = [];
	const full = {} as StormInput;
	const fill = (key: Key, guess: number) => {
		const given = input[key];
		if (given === undefined) assumed.push(`${NAMES[key]}: ${Math.round(guess)}`);
		full[key] = given ?? guess;
	};
	fill("t", input.t850 !== undefined ? input.t850 + 11 : Math.max(22, input.td ?? 22));
	fill("td", full.t - 9);
	fill("t850", full.t - 11);
	fill("td850", Math.min(full.t850, full.td - 5));
	fill("t700", full.t850 - 10);
	fill("td700", full.t700 - 10);
	fill("t500", full.t700 - 19);
	fill("ws", 10);
	fill("wd", 180);
	fill("ws500", full.ws);
	fill("wd500", input.ws500 === undefined ? full.wd : 250);

	const issues: string[] = [];
	for (const [low, high, km] of [
		["t850", "t700", 1.55],
		["t700", "t500", 2.6],
	] as const) {
		if ((full[low] - full[high]) / km > 9.8)
			issues.push(
				`${NAMES[low]} – ${NAMES[high]}: η πτώση ξεπερνά την ξηρή αδιαβατική. Έλεγξε τις τιμές.`,
			);
	}

	const result = analyseStorm(full);
	const value = (i: number) => Number.parseFloat(result.indices[i][1]);
	const [cape, cin, shear] = [value(0), value(1), value(5)];
	const sig = (x: number) => 1 / (1 + Math.exp(-x));
	const storm = sig((cape - 500) / 250) * sig((cin + 100) / 30);
	const percent = (p: number) => Math.round((p * 100) / 5) * 5;
	const chances = [
		["Καταιγίδα (αν υπάρξει έναυσμα)", percent(storm)],
		["Χαλάζι 2 cm και άνω", percent(storm * sig((cape - 1700) / 450 + (shear - 55) / 25))],
		["Ριπές άνω των 90 km/h", percent(storm * sig((cape - 1500) / 600 + (shear - 60) / 25))],
		["Υπερκυτταρική", percent(storm * sig((shear - 70) / 10) * sig((cape - 800) / 300))],
	] as [string, number][];

	const core: Key[] = ["t", "td", "t850", "t500", "ws500"];
	const known = core.filter((key) => input[key] !== undefined).length;
	const confidence = known === 5 && !issues.length ? "good" : known >= 3 ? "fair" : "low";

	return { ok: true as const, ...result, chances, assumed, issues, confidence };
}

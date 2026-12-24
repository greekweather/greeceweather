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
		const n = Math.max(1, env.findIndex(([level]) => level <= p));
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
				: ((287 * T + L * rs) / (1004 + (L * L * rs * 0.622) / (287 * T * T))) / p;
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
	const hail = !storms || cape < 500 ? "απίθανο" : cape > 2500 && shear >= 60 ? "πάνω από 5 cm πιθανό" : cape > 1500 || severe ? "2–5 cm" : "μικρό, έως 2 cm";
	const dry = i.t700 - i.td700;
	const gust = !storms ? 0 : Math.round((35 + Math.sqrt(cape) * 0.9 + Math.min(dry, 20) * 1.5 + shear * 0.25) / 5) * 5;
	const rain = !storms ? "—" : k >= 35 || (i.td >= 20 && shear < 40) ? "πολύ ισχυρή, κίνδυνος πλημμύρας" : k >= 28 ? "ισχυρή" : "μέτρια";
	const lightning = !storms ? "απίθανοι" : cape > 1500 ? "πολύ συχνοί" : cape > 500 ? "συχνοί" : "σποραδικοί";
	const type = !storms ? "Δεν ευνοούνται καταιγίδες" : severe ? "Οργανωμένες, πιθανές υπερκυτταρικές" : shear >= 35 ? "Πολυκυτταρικές ή γραμμές" : "Μεμονωμένες, σύντομες";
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

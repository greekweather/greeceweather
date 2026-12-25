"use client";

import { useState } from "react";
import { parseSounding, soundingToFields } from "@/lib/sounding";
import { analyseStorm, estimateStorm, INDICES, type Key, type ProfileInput } from "@/lib/storm";

const WIND = [
	{ id: "kmh", label: "km/h", factor: 1 },
	{ id: "kt", label: "kt", factor: 1.852 },
	{ id: "ms", label: "m/s", factor: 3.6 },
];

const GROUPS: { title: string; hint: string; keys: Key[] }[] = [
	{
		title: "Αστάθεια",
		hint: "Πόση ενέργεια έχει η ατμόσφαιρα και πόσο εύκολα θα απελευθερωθεί. Ξεκίνα από CAPE και CIN.",
		keys: ["cape", "cin", "li", "k", "tt"],
	},
	{
		title: "Άνεμος και οργάνωση",
		hint: "Καθορίζουν αν η καταιγίδα θα σβήσει γρήγορα ή θα οργανωθεί, θα διαρκέσει και θα περιστραφεί.",
		keys: ["shear", "srh", "lcl"],
	},
	{
		title: "Υγρασία και χαλάζι",
		hint: "Πόσο νερό μπορεί να πέσει και αν το χαλάζι θα φτάσει στο έδαφος. Προαιρετικά.",
		keys: ["pwat", "zero", "lapse"],
	},
];
// a typical strong summer afternoon
const EXAMPLE: Record<string, string> = {
	cape: "1800",
	cin: "-40",
	li: "-5",
	k: "32",
	tt: "50",
	shear: "60",
	srh: "120",
	lcl: "1200",
	pwat: "32",
	zero: "3800",
	lapse: "7",
};
const CONFIDENCE = {
	good: "Καλή αξιοπιστία",
	fair: "Μέτρια αξιοπιστία",
	low: "Χαμηλή αξιοπιστία",
};

export function StormCalculator() {
	const [text, setText] = useState<Record<string, string>>({});
	const [unit, setUnit] = useState("kmh");
	const [pasted, setPasted] = useState("");
	const [status, setStatus] = useState("");
	const [copied, setCopied] = useState(false);

	const factor = WIND.find((w) => w.id === unit)?.factor ?? 1;
	const values: Partial<Record<Key, number>> = {};
	for (const key of Object.keys(INDICES) as Key[]) {
		const raw = text[key]?.trim();
		if (raw)
			values[key] =
				Number(raw.replace(",", ".").replace("−", "-")) * (key === "shear" ? factor : 1);
	}
	const typed = Object.keys(values).length > 0;
	const notNumbers = Object.values(values).some(Number.isNaN);
	const result = typed && !notNumbers ? estimateStorm(values) : null;
	const impossible = result?.ok ? result.impossible : false;
	const type = result?.ok ? result.type : "";
	const step = impossible ? 5 : result?.ok ? result.level : 0;

	// a sounding does not carry the indices, so they are worked out from its levels
	function importText(raw: string) {
		const parsed = parseSounding(raw);
		if (!parsed.ok) {
			setStatus(parsed.error);
			return;
		}
		const f = soundingToFields(parsed.values);
		const needed = [
			f.t2m,
			f.td2m,
			f.t850,
			f.td850,
			f.t700,
			f.td700,
			f.t500,
			f.windSpeed,
			f.windDirection,
			f.windSpeed500Kmh,
			f.windDirection500,
		];
		if (needed.some((v) => !v)) {
			setStatus(
				"Από το ηχητικό λείπουν τιμές (θερμοκρασία, υγρασία ή άνεμος): γράψε τους δείκτες με το χέρι.",
			);
			return;
		}
		const [t, td, t850, td850, t700, td700, t500, ws, wd, ws500, wd500] = needed.map(Number);
		const profile: ProfileInput = { t, td, t850, td850, t700, td700, t500, ws, wd, ws500, wd500 };
		const r = analyseStorm(profile);
		const whole = (v: number) => String(Math.round(v));
		setUnit("kmh");
		setText({
			cape: whole(r.cape),
			cin: whole(r.cin),
			li: r.li.toFixed(1),
			k: whole(r.k),
			tt: whole(r.tt),
			shear: whole(r.shear),
			lcl: whole(r.lcl),
		});
		setStatus(
			"Οι δείκτες υπολογίστηκαν κατά προσέγγιση από το ηχητικό. Μπορείς να τους διορθώσεις.",
		);
	}

	async function copy() {
		if (!result?.ok) return;
		try {
			await navigator.clipboard.writeText(
				`${type} · χαλάζι: ${result.chances[1][1]}% · ριπές: ${result.chances[2][1]}% (εκτίμηση, GreeceWeather.gr/tools/storm)`,
			);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 2000);
		} catch {}
	}

	return (
		<div className="tool-layout">
			<aside className="tool-result" aria-live="polite">
				<h2>Αποτέλεσμα</h2>

				{!typed ? (
					<p className="tool-muted">
						Γράψε όσα στοιχεία έχεις ή εισήγαγε ένα ηχητικό. Ένα στοιχείο αρκεί, αλλά όσα
						περισσότερα δώσεις, τόσο ακριβέστερη είναι η εκτίμηση.
					</p>
				) : notNumbers ? (
					<p className="form-warning" role="alert">
						Σε κάποιο πεδίο υπάρχει κείμενο που δεν είναι αριθμός.
					</p>
				) : !result?.ok ? (
					<ul className="tool-errors" role="alert">
						{result?.errors.map((error) => (
							<li key={error}>{error}</li>
						))}
					</ul>
				) : (
					<>
						<div className={`tool-verdict step-${step}`}>
							<p className="tool-verdict-title">
								<span>Τύπος καταιγίδας</span>
								<strong>{impossible ? "Αδύνατος συνδυασμός τιμών" : type}</strong>
							</p>
						</div>

						<ul className="tool-chances" aria-label="Πιθανότητες">
							{result.chances.map(([label, percent]) => (
								<li key={label} className="rain">
									<span>{label}</span>
									<span>{percent}%</span>
									<span className="bar">
										<i style={{ width: `${percent}%` }} />
									</span>
								</li>
							))}
						</ul>

						{result.issues.length > 0 && (
							<ul className="tool-warnings" role="alert">
								{result.issues.map((issue) => (
									<li key={issue.text} className={issue.severity}>
										{issue.text}
									</li>
								))}
							</ul>
						)}

						{impossible && (
							<p className="tool-muted">Θεωρητικό αποτέλεσμα, αν οι τιμές ήταν σωστές:</p>
						)}

						<dl className="tool-facts">
							{result.physics.map(([name, value]) => (
								<div key={name}>
									<dt>{name}</dt>
									<dd>{value}</dd>
								</div>
							))}
						</dl>

						{result.reasons.length > 0 && (
							<ul className="tool-notes">
								{result.reasons.map((reason) => (
									<li key={reason}>{reason}</li>
								))}
							</ul>
						)}

						<p className={`tool-confidence ${result.confidence}`}>
							{CONFIDENCE[result.confidence as keyof typeof CONFIDENCE]}
						</p>

						{result.missing.length > 0 && (
							<p className="tool-muted">
								Για καλύτερη εκτίμηση συμπλήρωσε: {result.missing.join(", ")}.
							</p>
						)}

						<button type="button" className="button secondary" onClick={copy}>
							{copied ? "Αντιγράφηκε" : "Αντιγραφή αποτελέσματος"}
						</button>
					</>
				)}
			</aside>

			<form className="tool-form" onSubmit={(event) => event.preventDefault()} noValidate>
				<fieldset className="tool-group tool-import">
					<legend>Εισαγωγή ηχητικού (skew-T)</legend>
					<p className="tool-muted">Επικόλλησε τον πίνακα του ηχητικού ή άνοιξε το αρχείο του.</p>
					<textarea
						value={pasted}
						onChange={(event) => setPasted(event.target.value)}
						aria-label="Πίνακας ηχητικού"
						spellCheck={false}
					/>
					<div className="tool-import-actions">
						<button
							type="button"
							className="button"
							onClick={() => importText(pasted)}
							disabled={!pasted.trim()}
						>
							Εισαγωγή
						</button>
						<input
							type="file"
							accept=".txt,.csv,.tsv,.html,.htm,.snd,text/*"
							aria-label="Αρχείο ηχητικού"
							onChange={async (event) => {
								const file = event.target.files?.[0];
								event.target.value = "";
								if (file) {
									const raw = (await file.text()).slice(0, 200_000);
									setPasted(raw);
									importText(raw);
								}
							}}
						/>
					</div>
					{status && <p className="tool-import-status">{status}</p>}
				</fieldset>

				{GROUPS.map((group) => (
					<fieldset className="tool-group" key={group.title}>
						<legend>{group.title}</legend>
						<p className="tool-muted">{group.hint}</p>

						<div className="tool-grid">
							{group.keys.map((key) => {
								const [label, symbol, , , description] = INDICES[key];
								return (
									<label className="tool-field" key={key}>
										<span>{label}</span>
										<span className="tool-input">
											<input
												type="text"
												inputMode="text"
												autoComplete="off"
												value={text[key] ?? ""}
												onChange={(event) => setText({ ...text, [key]: event.target.value })}
											/>
											{key === "shear" ? (
												<select
													aria-label="Μονάδα διάτμησης"
													value={unit}
													onChange={(e) => setUnit(e.target.value)}
												>
													{WIND.map((w) => (
														<option key={w.id} value={w.id}>
															{w.label}
														</option>
													))}
												</select>
											) : (
												<small>{symbol}</small>
											)}
										</span>
										<small className="tool-muted">{description}</small>
									</label>
								);
							})}
						</div>
					</fieldset>
				))}

				<div className="tool-actions">
					<button
						type="button"
						className="button secondary"
						onClick={() => {
							setUnit("kmh");
							setText(EXAMPLE);
						}}
					>
						Δες ένα παράδειγμα
					</button>
					<button
						type="button"
						className="button secondary"
						onClick={() => {
							setText({});
							setPasted("");
							setStatus("");
						}}
						disabled={!typed}
					>
						Καθαρισμός
					</button>
				</div>

				{result?.ok && (
					<div className="tool-sticky" aria-hidden="true">
						<span>{type}</span>
					</div>
				)}
			</form>
		</div>
	);
}

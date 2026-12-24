"use client";

import { useState } from "react";
import { parseSounding, soundingToFields } from "@/lib/sounding";
import { estimateStorm, type StormInput } from "@/lib/storm";

const FIELDS: [keyof StormInput, string, number, string][] = [
	["t", "Θερμοκρασία 2 m", 28, "°C"],
	["td", "Σημείο δρόσου 2 m", 18, "°C"],
	["t850", "T 850 hPa", 17, "°C"],
	["td850", "Td 850 hPa", 12, "°C"],
	["t700", "T 700 hPa", 6, "°C"],
	["td700", "Td 700 hPa", -2, "°C"],
	["t500", "T 500 hPa", -15, "°C"],
	["ws", "Άνεμος εδάφους", 10, "km/h"],
	["wd", "Διεύθυνση εδάφους", 160, "°"],
	["ws500", "Άνεμος 500 hPa", 70, "km/h"],
	["wd500", "Διεύθυνση 500 hPa", 240, "°"],
];

const GROUPS: { title: string; hint: string; keys: (keyof StormInput)[] }[] = [
	{
		title: "Στο έδαφος",
		hint: "Η θερμοκρασία και η υγρασία κοντά στο έδαφος, το «καύσιμο» της καταιγίδας. Όσο ψηλότερο το σημείο δρόσου, τόσο περισσότερη ενέργεια.",
		keys: ["t", "td"],
	},
	{
		title: "Ανώτερα στρώματα",
		hint: "Δείχνουν πόσο γρήγορα ψύχεται ο αέρας με το ύψος. Ο ψυχρός αέρας στα 500 hPa αυξάνει την αστάθεια, ο ξηρός στα 700 hPa τις ριπές.",
		keys: ["t850", "td850", "t700", "td700", "t500"],
	},
	{
		title: "Άνεμος",
		hint: "Η διαφορά του ανέμου εδάφους και 500 hPa (διάτμηση) δείχνει αν η καταιγίδα θα οργανωθεί και θα κρατήσει. Κατεύθυνση: από πού φυσάει (0° = βορράς, 90° = ανατολή).",
		keys: ["ws", "wd", "ws500", "wd500"],
	},
];

const EXAMPLE = Object.fromEntries(FIELDS.map(([key, , value]) => [key, String(value)]));

const WIND = [
	{ id: "kmh", label: "km/h", factor: 1 },
	{ id: "kt", label: "kt", factor: 1.852 },
	{ id: "ms", label: "m/s", factor: 3.6 },
];
// sounding field name -> field of this tool
const FROM_SOUNDING: Record<string, keyof StormInput> = {
	t2m: "t",
	td2m: "td",
	t850: "t850",
	td850: "td850",
	t700: "t700",
	td700: "td700",
	t500: "t500",
	windSpeed: "ws",
	windDirection: "wd",
	windSpeed500Kmh: "ws500",
	windDirection500: "wd500",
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
	const number = (value = "") => (value.trim() ? Number(value.replace(",", ".")) : undefined);
	const values: Partial<StormInput> = {};
	for (const [key] of FIELDS) {
		const value = number(text[key]);
		if (value !== undefined) values[key] = key.startsWith("ws") ? value * factor : value;
	}
	const typed = Object.values<string>(text).some((value) => value.trim() !== "");
	const notNumbers = Object.values(values).some(Number.isNaN);
	const result = typed && !notNumbers ? estimateStorm(values) : null;
	const type = result?.ok ? result.threats[0][1] : "";
	// the same colours as the snow verdict: calm, caution, danger
	const impossible = result?.ok ? result.impossible : false;
	const step = impossible
		? 5
		: type.startsWith("Οργανωμένες")
			? 3
			: type.startsWith("Δεν")
				? 0
				: 2;

	function importText(raw: string) {
		const parsed = parseSounding(raw);
		if (!parsed.ok) {
			setStatus(parsed.error);
			return;
		}
		const next: Record<string, string> = {};
		for (const [from, value] of Object.entries(soundingToFields(parsed.values))) {
			if (FROM_SOUNDING[from]) next[FROM_SOUNDING[from]] = value;
		}
		setUnit("kmh");
		setText(next);
		setStatus(`Διαβάστηκαν ${parsed.points.length} επίπεδα. ${parsed.notes.join(" ")}`);
	}

	async function copy() {
		if (!result?.ok) return;
		try {
			await navigator.clipboard.writeText(
				`${type} · χαλάζι: ${result.threats[1][1]} · ριπές: ${result.threats[2][1]} (εκτίμηση, GreeceWeather.gr/tools/storm)`,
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

						{[result.threats.slice(impossible ? 0 : 1), result.indices].map((rows) => (
							<dl className="tool-facts" key={rows[0][0]}>
								{rows.map(([name, value]) => (
									<div key={name}>
										<dt>{name}</dt>
										<dd>{value}</dd>
									</div>
								))}
							</dl>
						))}

						<p className={`tool-confidence ${result.confidence}`}>
							{CONFIDENCE[result.confidence as keyof typeof CONFIDENCE]}
						</p>

						{result.assumed.length > 0 && (
							<details className="tool-block">
								<summary>Τι υποτέθηκε</summary>
								<ul className="tool-notes">
									{result.assumed.map((note) => (
										<li key={note}>{note}</li>
									))}
								</ul>
							</details>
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
							{FIELDS.filter(([key]) => group.keys.includes(key)).map(([key, label, , symbol]) => (
								<label className="tool-field" key={key}>
									<span>{label}</span>
									<span className="tool-input">
										<input
											type="text"
											inputMode={key.startsWith("t") ? "text" : "decimal"}
											autoComplete="off"
											value={text[key] ?? ""}
											onChange={(event) => setText({ ...text, [key]: event.target.value })}
										/>
										{key.startsWith("ws") ? (
											<select
												aria-label="Μονάδα ανέμου"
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
								</label>
							))}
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

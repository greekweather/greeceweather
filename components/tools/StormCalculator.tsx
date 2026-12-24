"use client";

import { useState } from "react";
import { analyseStorm, type StormInput } from "@/lib/storm";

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
	{ title: "Στο έδαφος", hint: "Τιμές στα 2 m.", keys: ["t", "td"] },
	{ title: "Ανώτερα στρώματα", hint: "Θερμοκρασία και σημείο δρόσου από το μοντέλο.", keys: ["t850", "td850", "t700", "td700", "t500"] },
	{ title: "Άνεμος", hint: "Κατεύθυνση: από πού φυσάει (0° = βορράς, 90° = ανατολή).", keys: ["ws", "wd", "ws500", "wd500"] },
];

const EXAMPLE = Object.fromEntries(FIELDS.map(([key, , value]) => [key, String(value)]));

export function StormCalculator() {
	const [text, setText] = useState<Record<string, string>>({});
	const values = Object.fromEntries(
		FIELDS.map(([key]) => [key, text[key]?.trim() ? Number(text[key].replace(",", ".")) : Number.NaN]),
	) as StormInput;
	const typed = Object.values(text).some((value) => value.trim());
	const result = Object.values(values).every(Number.isFinite) ? analyseStorm(values) : null;
	const type = result?.threats[0][1] ?? "";
	// the same colours as the snow verdict: calm, caution, danger
	const step = type.startsWith("Οργανωμένες") ? 3 : type.startsWith("Δεν") ? 0 : 2;

	return (
		<div className="tool-layout">
			<aside className="tool-result" aria-live="polite">
				<h2>Αποτέλεσμα</h2>

				{!result ? (
					<p className="tool-muted">Συμπλήρωσε όλα τα πεδία με αριθμούς ή δες ένα παράδειγμα.</p>
				) : (
					<>
						<div className={`tool-verdict step-${step}`}>
							<p className="tool-verdict-title">
								<span>Τύπος καταιγίδας</span>
								<strong>{type}</strong>
							</p>
						</div>

						{[result.threats.slice(1), result.indices].map((rows) => (
							<dl className="tool-facts" key={rows[0][0]}>
								{rows.map(([name, value]) => (
									<div key={name}>
										<dt>{name}</dt>
										<dd>{value}</dd>
									</div>
								))}
							</dl>
						))}

						<p className="tool-muted">Ενδεικτική εκτίμηση. Δεν αντικαθιστά τις προειδοποιήσεις της ΕΜΥ.</p>
					</>
				)}
			</aside>

			<form className="tool-form" onSubmit={(event) => event.preventDefault()} noValidate>
				{GROUPS.map((group) => (
					<fieldset className="tool-group" key={group.title}>
						<legend>{group.title}</legend>
						<p className="tool-muted">{group.hint}</p>

						<div className="tool-grid">
							{FIELDS.filter(([key]) => group.keys.includes(key)).map(([key, label, , unit]) => (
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
										<small>{unit}</small>
									</span>
								</label>
							))}
						</div>
					</fieldset>
				))}

				<div className="tool-actions">
					<button type="button" className="button secondary" onClick={() => setText(EXAMPLE)}>
						Δες ένα παράδειγμα
					</button>
					<button type="button" className="button secondary" onClick={() => setText({})} disabled={!typed}>
						Καθαρισμός
					</button>
				</div>
			</form>
		</div>
	);
}

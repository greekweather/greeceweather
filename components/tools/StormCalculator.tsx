"use client";

import { useState } from "react";
import { analyseStorm, type StormInput } from "@/lib/storm";

const FIELDS: [keyof StormInput, string, number][] = [
	["t", "Θερμοκρασία 2 m (°C)", 28],
	["td", "Σημείο δρόσου 2 m (°C)", 18],
	["t850", "T 850 hPa", 17],
	["td850", "Td 850 hPa", 12],
	["t700", "T 700 hPa", 6],
	["td700", "Td 700 hPa", -2],
	["t500", "T 500 hPa", -15],
	["ws", "Άνεμος εδάφους (km/h)", 10],
	["wd", "Διεύθυνση εδάφους (°)", 160],
	["ws500", "Άνεμος 500 hPa (km/h)", 70],
	["wd500", "Διεύθυνση 500 hPa (°)", 240],
];

export function StormCalculator() {
	const [text, setText] = useState(() => Object.fromEntries(FIELDS.map(([k, , v]) => [k, String(v)])));
	const values = Object.fromEntries(
		FIELDS.map(([k]) => [k, text[k].trim() ? Number(text[k].replace(",", ".")) : Number.NaN]),
	) as StormInput;
	const result = Object.values(values).every(Number.isFinite) ? analyseStorm(values) : null;

	return (
		<>
			<div className="storm-grid">
				{FIELDS.map(([k, label]) => (
					<label key={k}>
						{label}
						<input inputMode="text" value={text[k]} onChange={(e) => setText({ ...text, [k]: e.target.value })} />
					</label>
				))}
			</div>
			{result ? (
				[result.threats, result.indices].map((rows) => (
					<dl className="storm-grid" key={rows[0][0]}>
						{rows.map(([name, value]) => (
							<div key={name}>
								<dt>{name}</dt>
								<dd>
									<strong>{value}</strong>
								</dd>
							</div>
						))}
					</dl>
				))
			) : (
				<p>Συμπλήρωσε όλα τα πεδία με αριθμούς.</p>
			)}
			<p>Ενδεικτική εκτίμηση. Δεν αντικαθιστά τις προειδοποιήσεις της ΕΜΥ.</p>
		</>
	);
}

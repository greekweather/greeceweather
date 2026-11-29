"use client";

import { useMemo, useState } from "react";
import { SnowIcon } from "@/components/tools/ToolIcons";
import { type Confidence, estimateSnowLevel, type SnowInput } from "@/lib/snow-level";

type Field = {
	key: string;
	label: string;
	unit: string;
	placeholder?: string;
};

type Group = { title: string; hint: string; fields: Field[] };

// What the visitor can type in. Every field is optional.
const GROUPS: Group[] = [
	{
		title: "Θερμοκρασίες",
		hint: "Από το μοντέλο, στο σημείο που σε ενδιαφέρει.",
		fields: [
			{ key: "t2m", label: "Στα 2 m (επιφάνεια)", unit: "°C" },
			{ key: "t925", label: "925 hPa", unit: "°C" },
			{ key: "t850", label: "850 hPa", unit: "°C" },
			{ key: "t700", label: "700 hPa", unit: "°C" },
			{ key: "t500", label: "500 hPa", unit: "°C" },
		],
	},
	{
		title: "Υγρασία",
		hint: "Όσο πιο ξηρός ο αέρας, τόσο πιο ψηλά αντέχει το χιόνι.",
		fields: [
			{ key: "td2m", label: "Σημείο δρόσου 2 m", unit: "°C" },
			{ key: "rh2m", label: "Σχετική υγρασία 2 m", unit: "%" },
			{ key: "rh850", label: "Σχετική υγρασία 850 hPa", unit: "%" },
			{ key: "rh700", label: "Σχετική υγρασία 700 hPa", unit: "%" },
		],
	},
	{
		title: "Γεωδυναμικό ύψος",
		hint: "Σε δεκάμετρα (dam), όπως τα δείχνουν οι χάρτες: συνήθως περίπου 146 dam στα 850 hPa και 552 dam στα 500 hPa.",
		fields: [
			{ key: "z850", label: "850 hPa", unit: "dam", placeholder: "146" },
			{ key: "z500", label: "500 hPa", unit: "dam", placeholder: "552" },
		],
	},
	{
		title: "Υετός και σημείο",
		hint: "Η έντονη βροχόπτωση κατεβάζει το όριο και βοηθά το χιόνι να στρώσει.",
		fields: [
			{ key: "precipitation", label: "Υετός", unit: "mm/ώρα" },
			{
				key: "surfaceElevation",
				label: "Υψόμετρο των τιμών επιφάνειας",
				unit: "m",
				placeholder: "0",
			},
			{
				key: "targetElevation",
				label: "Υψόμετρο που σε ενδιαφέρει",
				unit: "m",
				placeholder: "όπως των τιμών",
			},
		],
	},
];

const WIND_UNITS = [
	{ id: "kmh", label: "km/h", factor: 1 },
	{ id: "ms", label: "m/s", factor: 3.6 },
	{ id: "kn", label: "κόμβοι", factor: 1.852 },
] as const;

const COMPASS = ["Β", "ΒΑ", "Α", "ΝΑ", "Ν", "ΝΔ", "Δ", "ΒΔ"];

const compassName = (degrees: number) =>
	COMPASS[Math.round((((degrees % 360) + 360) % 360) / 45) % 8];

const CONFIDENCE: Record<Confidence, { label: string; text: string }> = {
	good: { label: "Καλή", text: "Δόθηκαν αρκετά στοιχεία και οι δύο μέθοδοι συμφωνούν." },
	fair: {
		label: "Μέτρια",
		text: "Η εκτίμηση βγαίνει, αλλά με περιθώριο. Περισσότερα στοιχεία τη στενεύουν.",
	},
	low: {
		label: "Χαμηλή",
		text: "Λίγα στοιχεία ή οι μέθοδοι διαφέρουν: πάρε το αποτέλεσμα ως πρώτη ιδέα.",
	},
};

const EXAMPLE: Record<string, string> = {
	t2m: "3",
	t925: "0",
	t850: "-3",
	t700: "-10",
	t500: "-24",
	rh2m: "88",
	rh850: "90",
	z850: "138",
	z500: "540",
	precipitation: "2",
	windDirection: "30",
	windSpeed: "30",
	time: "03:00",
};

const number = (value: string | undefined) => {
	if (value === undefined || value.trim() === "") return undefined;

	const parsed = Number(value.replace(",", "."));

	return Number.isFinite(parsed) ? parsed : Number.NaN;
};

export function SnowLevelCalculator() {
	const [values, setValues] = useState<Record<string, string>>({});
	const [windUnit, setWindUnit] = useState<(typeof WIND_UNITS)[number]["id"]>("kmh");
	const [date, setDate] = useState("");
	const [copied, setCopied] = useState(false);

	const set = (key: string, value: string) =>
		setValues((current) => ({ ...current, [key]: value }));

	const input = useMemo<SnowInput>(() => {
		const factor = WIND_UNITS.find((unit) => unit.id === windUnit)?.factor ?? 1;
		const speed = number(values.windSpeed);
		const [hours, minutes] = (values.time ?? "").split(":").map(Number);
		const month = date ? Number(date.split("-")[1]) : undefined;

		return {
			surfaceElevation: number(values.surfaceElevation),
			targetElevation: number(values.targetElevation),
			t2m: number(values.t2m),
			t925: number(values.t925),
			t850: number(values.t850),
			t700: number(values.t700),
			t500: number(values.t500),
			td2m: number(values.td2m),
			rh2m: number(values.rh2m),
			rh850: number(values.rh850),
			rh700: number(values.rh700),
			z850: number(values.z850),
			z500: number(values.z500),
			windDirection: number(values.windDirection),
			windSpeedKmh: speed === undefined ? undefined : speed * factor,
			precipitation: number(values.precipitation),
			hour: Number.isFinite(hours)
				? hours + (Number.isFinite(minutes) ? minutes / 60 : 0)
				: undefined,
			month: Number.isFinite(month) ? month : undefined,
		};
	}, [values, windUnit, date]);

	const typedAnything =
		Object.values<string>(values).some((value) => value.trim() !== "") || date !== "";
	// a field with text that is not a number is an error of its own
	const notNumbers = Object.entries<string>(values)
		.filter(([key, value]) => key !== "time" && value.trim() !== "" && Number.isNaN(number(value)))
		.map(([key]) => key);

	const result = useMemo(() => estimateSnowLevel(input), [input]);
	const surface = input.surfaceElevation ?? 0;

	const everywhere = result.ok && (result.snowAtSurface || result.snowLevel <= surface);
	const settlesEverywhere =
		result.ok && (result.accumulationAtSurface || result.accumulationLevel <= surface);

	// where the answer sits on a 0 – top scale, for the picture under it
	const gauge = result.ok
		? (() => {
				const max = Math.min(
					4000,
					Math.max(
						1000,
						Math.ceil((Math.max(result.high, result.accumulationLevel) * 1.2) / 500) * 500,
					),
				);
				const pct = (meters: number) => Math.min(100, Math.max(0, (meters / max) * 100));

				return {
					max,
					level: pct(result.snowLevel),
					settle: pct(result.accumulationLevel),
					low: pct(result.low),
					high: pct(result.high),
				};
			})()
		: null;

	const settleText = result.ok
		? settlesEverywhere
			? "σε όλα τα υψόμετρα"
			: `από ${result.accumulationLevel} m`
		: "";

	async function copy() {
		if (!result.ok) return;

		const snow = everywhere ? "σε όλα τα υψόμετρα" : `πάνω από ${result.snowLevel} m`;

		try {
			await navigator.clipboard.writeText(
				`Χιόνι ${snow}, χιονοστρώση ${settleText} (εκτίμηση, GreeceWeather.gr/tools/snow-level)`,
			);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 2000);
		} catch {}
	}

	return (
		<div className="tool-layout">
			<aside className="tool-result" aria-live="polite">
				<h2>Αποτέλεσμα</h2>

				{!typedAnything ? (
					<p className="tool-muted">
						Γράψε όσα στοιχεία έχεις από το μοντέλο. Ένα αρκεί, αλλά όσα περισσότερα δώσεις, τόσο
						πιο ακριβής είναι η εκτίμηση.
					</p>
				) : notNumbers.length > 0 ? (
					<p className="form-warning" role="alert">
						Σε κάποιο πεδίο υπάρχει κείμενο που δεν είναι αριθμός.
					</p>
				) : !result.ok ? (
					<ul className="tool-errors" role="alert">
						{result.errors.map((error) => (
							<li key={error}>{error}</li>
						))}
					</ul>
				) : (
					<>
						<div className={`tool-verdict step-${result.feasibility.step}`}>
							<p className="tool-verdict-title">
								<span>Στα {result.feasibility.target} m</span>
								<strong>{result.feasibility.label}</strong>
							</p>

							<ul>
								{result.feasibility.reasons.map((reason) => (
									<li key={reason}>{reason}</li>
								))}
							</ul>
						</div>

						{result.issues.length > 0 && (
							<ul className="tool-warnings" role="alert">
								{result.issues.map((entry) => (
									<li key={entry.text} className={entry.severity}>
										{entry.text}
									</li>
								))}
							</ul>
						)}

						{result.tt && <p className="tool-ice">{result.tt.category}</p>}

						{result.ice && (
							<p className="tool-ice">
								<strong>Πάγος στα νέφη: {Math.round(result.ice.probability * 100)}%.</strong>{" "}
								{result.ice.verdict}
							</p>
						)}

						{result.warnings.length > 0 && (
							<ul className="tool-warnings" role="alert">
								{result.warnings.map((warning) => (
									<li key={warning}>{warning}</li>
								))}
							</ul>
						)}

						{result.impossible && (
							<p className="tool-muted">Θεωρητικό αποτέλεσμα, αν οι τιμές ήταν σωστές:</p>
						)}

						<p className="tool-answer">
							{everywhere ? (
								<strong>Χιόνι σε όλα τα υψόμετρα</strong>
							) : (
								<>
									Χιόνι πάνω από <strong>{result.snowLevel} m</strong>
								</>
							)}
						</p>

						<p className="tool-range">
							{everywhere
								? "Και στο υψόμετρο των τιμών επιφάνειας."
								: `Πιθανό εύρος ${result.low}–${result.high} m`}
						</p>

						{gauge && (
							<div className="tool-gauge">
								<div
									className="tool-gauge-track"
									style={{ "--level": `${gauge.level}%` } as React.CSSProperties}
									role="img"
									aria-label={`Χιονόπτωση πάνω από ${result.snowLevel} m, χιονοστρώση ${settleText}`}
								>
									{!everywhere && (
										<span
											className="tool-gauge-band"
											style={{ left: `${gauge.low}%`, width: `${gauge.high - gauge.low}%` }}
										/>
									)}
									<span className="tool-gauge-marker" style={{ left: `${gauge.level}%` }} />
									<span className="tool-gauge-settle" style={{ left: `${gauge.settle}%` }} />
									<span className="tool-gauge-labels" aria-hidden="true">
										<span>Βροχή</span>
										<span>Χιόνι</span>
									</span>
								</div>

								<div className="tool-gauge-scale" aria-hidden="true">
									<span>0 m</span>
									<span>{gauge.max / 2} m</span>
									<span>{gauge.max} m</span>
								</div>

								<div className="tool-gauge-key" aria-hidden="true">
									<span className="key-line">Όριο χιονόπτωσης</span>
									<span className="key-dash">Αρχή χιονοστρώσης</span>
								</div>
							</div>
						)}

						<dl className="tool-facts">
							<div>
								<dt>Χιονοστρώση</dt>
								<dd>{settleText}</dd>
							</div>

							{result.tt && (
								<div>
									<dt>Δείκτης TT</dt>
									<dd>{Math.round(result.tt.value)}</dd>
								</div>
							)}

							{result.freezingLevel !== null && (
								<div>
									<dt>Ισόθερμη 0 °C</dt>
									<dd>{result.freezingLevel} m</dd>
								</div>
							)}

							{result.wetBulbLevel !== null && (
								<div>
									<dt>Υγρό θερμόμετρο +1 °C</dt>
									<dd>{result.wetBulbLevel} m</dd>
								</div>
							)}
						</dl>

						<p className={`tool-confidence ${result.confidence}`}>
							<strong>Αξιοπιστία: {CONFIDENCE[result.confidence].label}.</strong>{" "}
							{CONFIDENCE[result.confidence].text}
						</p>

						{result.adjustments.length > 0 && (
							<div className="tool-block">
								<h3>Διορθώσεις στο όριο</h3>
								<ul>
									{result.adjustments.map((adjustment) => (
										<li key={adjustment.label}>
											<strong>
												{adjustment.label}: {adjustment.meters > 0 ? "+" : "−"}
												{Math.abs(adjustment.meters)} m
											</strong>
											<span>{adjustment.note}</span>
										</li>
									))}
								</ul>
							</div>
						)}

						{result.notes.length > 0 && (
							<ul className="tool-notes">
								{result.notes.map((note) => (
									<li key={note}>{note}</li>
								))}
							</ul>
						)}

						{result.tips.length > 0 && (
							<details className="tool-block">
								<summary>Τι θα την έκανε πιο ακριβή</summary>
								<ul>
									{result.tips.map((tip) => (
										<li key={tip}>{tip}</li>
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
				{GROUPS.map((group) => (
					<fieldset className="tool-group" key={group.title}>
						<legend>{group.title}</legend>
						<p className="tool-muted">{group.hint}</p>

						<div className="tool-grid">
							{group.fields.map((field) => (
								<label className="tool-field" key={field.key}>
									<span>{field.label}</span>
									<span className="tool-input">
										<input
											type="text"
											inputMode="decimal"
											autoComplete="off"
											value={values[field.key] ?? ""}
											placeholder={field.placeholder}
											onChange={(event) => set(field.key, event.target.value)}
										/>
										<small>{field.unit}</small>
									</span>
								</label>
							))}
						</div>
					</fieldset>
				))}

				<fieldset className="tool-group">
					<legend>Άνεμος</legend>
					<p className="tool-muted">
						Κατεύθυνση: από πού φυσάει (0° = βόρειος, 90° = ανατολικός).
					</p>

					<div className="tool-grid">
						<label className="tool-field">
							<span>
								Κατεύθυνση
								{number(values.windDirection) !== undefined &&
									Number.isFinite(number(values.windDirection)) &&
									` · ${compassName(number(values.windDirection) as number)}`}
							</span>
							<span className="tool-input">
								<input
									type="text"
									inputMode="decimal"
									autoComplete="off"
									value={values.windDirection ?? ""}
									onChange={(event) => set("windDirection", event.target.value)}
								/>
								<small>°</small>
							</span>
						</label>

						<label className="tool-field">
							<span>Ένταση</span>
							<span className="tool-input">
								<input
									type="text"
									inputMode="decimal"
									autoComplete="off"
									value={values.windSpeed ?? ""}
									onChange={(event) => set("windSpeed", event.target.value)}
								/>
								<select
									aria-label="Μονάδα έντασης ανέμου"
									value={windUnit}
									onChange={(event) => setWindUnit(event.target.value as typeof windUnit)}
								>
									{WIND_UNITS.map((unit) => (
										<option key={unit.id} value={unit.id}>
											{unit.label}
										</option>
									))}
								</select>
							</span>
						</label>
					</div>
				</fieldset>

				<fieldset className="tool-group">
					<legend>Πότε</legend>
					<p className="tool-muted">
						Η ώρα και ο μήνας μετράνε κυρίως για τη χιονοστρώση: το χιόνι στρώνει πιο δύσκολα την
						ημέρα και το φθινόπωρο και την άνοιξη, που το έδαφος είναι ζεστό.
					</p>

					<div className="tool-grid">
						<label className="tool-field">
							<span>Ημερομηνία</span>
							<span className="tool-input">
								<input
									type="date"
									value={date}
									onChange={(event) => setDate(event.target.value)}
								/>
							</span>
						</label>

						<label className="tool-field">
							<span>Ώρα</span>
							<span className="tool-input">
								<input
									type="time"
									value={values.time ?? ""}
									onChange={(event) => set("time", event.target.value)}
								/>
							</span>
						</label>
					</div>
				</fieldset>

				<div className="tool-actions">
					<button
						type="button"
						className="button secondary"
						onClick={() => {
							setValues(EXAMPLE);
							setDate("2026-01-15");
							setWindUnit("kmh");
						}}
					>
						Δες ένα παράδειγμα
					</button>

					<button
						type="button"
						className="button secondary"
						onClick={() => {
							setValues({});
							setDate("");
						}}
						disabled={!typedAnything}
					>
						Καθαρισμός
					</button>
				</div>
			</form>

			{typedAnything && notNumbers.length === 0 && result.ok && (
				<div className="tool-sticky" aria-hidden="true">
					<SnowIcon size={22} />
					<span>
						{everywhere ? "Χιόνι σε όλα τα υψόμετρα" : `Χιόνι πάνω από ${result.snowLevel} m`}
						{" · "}
						{settlesEverywhere ? "στρώνει παντού" : `στρώνει από ${result.accumulationLevel} m`}
					</span>
				</div>
			)}
		</div>
	);
}

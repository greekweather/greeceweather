"use client";

import { useEffect, useMemo, useState } from "react";
import { SkewT } from "@/components/tools/SkewT";
import { SnowIcon } from "@/components/tools/ToolIcons";
import {
	type Confidence,
	estimateSnowLevel,
	type PrecipKind,
	type SnowInput,
	type SoundingPoint,
} from "@/lib/snow-level";
import { parseSounding, soundingToFields } from "@/lib/sounding";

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
		hint: "Από το μοντέλο, για το σημείο που σε ενδιαφέρει.",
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
		hint: "Όσο πιο ξηρός είναι ο αέρας, τόσο περισσότερο ψύχεται το χιόνι που πέφτει και αντέχει σε υψηλότερη θερμοκρασία.",
		fields: [
			{ key: "td2m", label: "Σημείο δρόσου 2 m", unit: "°C" },
			{ key: "rh2m", label: "Σχετική υγρασία 2 m", unit: "%" },
			{ key: "rh850", label: "Σχετική υγρασία 850 hPa", unit: "%" },
			{ key: "rh700", label: "Σχετική υγρασία 700 hPa", unit: "%" },
		],
	},
	{
		title: "Γεωδυναμικό ύψος",
		hint: "Σε δεκάμετρα (dam), όπως εμφανίζονται στους χάρτες: συνήθως περίπου 146 dam στα 850 hPa και 552 dam στα 500 hPa.",
		fields: [
			{ key: "z850", label: "850 hPa", unit: "dam", placeholder: "146" },
			{ key: "z500", label: "500 hPa", unit: "dam", placeholder: "552" },
		],
	},
	{
		title: "Υετός και υψόμετρο",
		hint: "Ο έντονος υετός κατεβάζει τα όρια και βοηθά το χιόνι να στρώσει.",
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

// the fields that a sounding fills in
const SOUNDING_FIELDS = [
	"surfaceElevation",
	"t2m",
	"td2m",
	"rh2m",
	"t925",
	"t850",
	"rh850",
	"t700",
	"rh700",
	"t500",
	"z850",
	"z500",
	"windDirection",
	"windSpeed",
];

const number = (value: string | undefined) => {
	if (value === undefined || value.trim() === "") return undefined;

	const parsed = Number(value.replace(",", "."));

	return Number.isFinite(parsed) ? parsed : Number.NaN;
};

type Imported = { points: SoundingPoint[]; fields: Record<string, string>; notes: string[] };

export function SnowLevelCalculator() {
	const [values, setValues] = useState<Record<string, string>>({});
	const [windUnit, setWindUnit] = useState<(typeof WIND_UNITS)[number]["id"]>("kmh");
	const [date, setDate] = useState("");
	const [copied, setCopied] = useState(false);
	const [pasted, setPasted] = useState("");
	const [imported, setImported] = useState<Imported | null>(null);
	const [importError, setImportError] = useState("");

	const set = (key: string, value: string) =>
		setValues((current) => ({ ...current, [key]: value }));

	// the whole sounding counts for as long as nothing it filled in has been changed
	const soundingChanged =
		imported !== null &&
		SOUNDING_FIELDS.some((key) => (values[key] ?? "") !== (imported.fields[key] ?? ""));
	const sounding = imported && !soundingChanged ? imported.points : undefined;

	function importText(text: string) {
		const parsed = parseSounding(text);

		if (!parsed.ok) {
			setImportError(parsed.error);
			setImported(null);

			return;
		}

		const fields = soundingToFields(parsed.values);

		setImportError("");
		setImported({ points: parsed.points, fields, notes: parsed.notes });
		setWindUnit("kmh");
		setValues((current) => {
			const next = { ...current };

			// what the sounding does not have is cleared, so nothing of an older one stays behind
			for (const key of SOUNDING_FIELDS) next[key] = fields[key] ?? "";

			return next;
		});
	}

	async function importFile(file: File | undefined) {
		if (!file) return;

		const text = await file.text();

		setPasted(text.slice(0, 200_000));
		importText(text);
	}

	// a point chosen on the snow map arrives in the address: fetch its sounding and fill in
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs once, when the page opens
	useEffect(() => {
		const query = new URLSearchParams(window.location.search);
		if (!query.has("lat")) return;
		const controller = new AbortController();

		fetch(`/api/weather/sounding?${query}`, { signal: controller.signal })
			.then(async (response) => {
				const body = await response.json();
				if (!response.ok) throw new Error(body.error);

				setPasted(body.text);
				importText(body.text);

				const [day, clock] = new Date(body.time * 1000)
					.toLocaleString("sv-SE", { timeZone: "Europe/Athens" })
					.split(" ");
				setDate(day);
				set("time", clock.slice(0, 5));
				set("precipitation", String(body.precipitation ?? ""));
			})
			.catch((error) => {
				if (!controller.signal.aborted) setImportError(error.message);
			});

		return () => controller.abort();
	}, []);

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
			sounding,
		};
	}, [values, windUnit, date, sounding]);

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
						Math.ceil((Math.max(result.snowLevel, result.accumulationLevel) * 1.25) / 500) * 500,
					),
				);
				const pct = (meters: number) => Math.min(100, Math.max(0, (meters / max) * 100));

				return {
					max,
					level: pct(result.snowLevel),
					rain: pct(result.rainLevel),
					settle: pct(result.accumulationLevel),
				};
			})()
		: null;

	const settleText = result.ok
		? settlesEverywhere
			? "σε όλα τα υψόμετρα"
			: `από ${result.accumulationLevel} m`
		: "";

	const sleetText = result.ok
		? result.rainLevel <= surface
			? `Χιονόνερο από το υψόμετρο των τιμών μέχρι τα ${result.snowLevel} m`
			: `Χιονόνερο ανάμεσα σε ${result.rainLevel} και ${result.snowLevel} m · βροχή κάτω από ${result.rainLevel} m`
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

	const kindClass = (kind: PrecipKind) => kind;

	return (
		<div className="tool-layout">
			<aside className="tool-result" aria-live="polite">
				<h2>Αποτέλεσμα</h2>

				{!typedAnything ? (
					<p className="tool-muted">
						Γράψε όσα στοιχεία έχεις από το μοντέλο ή εισήγαγε ένα ηχητικό (skew-T). Ένα στοιχείο
						αρκεί, αλλά όσα περισσότερα δώσεις, τόσο ακριβέστερη είναι η εκτίμηση.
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
						<div className={`tool-verdict step-${result.verdict.step}`}>
							<p className="tool-verdict-title">
								<span>Στα {result.verdict.target} m</span>
								<strong>{result.verdict.label}</strong>
							</p>

							<ul>
								{result.verdict.reasons.map((reason) => (
									<li key={reason}>{reason}</li>
								))}
							</ul>
						</div>

						<ul className="tool-chances" aria-label={`Τι πέφτει στα ${result.verdict.target} m`}>
							{result.chances.map((chance) => (
								<li key={chance.kind} className={kindClass(chance.kind)}>
									<span>
										{chance.label} <small>· {chance.word}</small>
									</span>
									<span>{chance.percent}%</span>
									<span className="bar">
										<i style={{ width: `${chance.percent}%` }} />
									</span>
								</li>
							))}
						</ul>

						{result.issues.length > 0 && (
							<ul className="tool-warnings" role="alert">
								{result.issues.map((entry) => (
									<li key={entry.text} className={entry.severity}>
										{entry.text}
									</li>
								))}
							</ul>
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

						<ul className="tool-levels">
							{!everywhere && <li>{sleetText}</li>}
							{!everywhere && (
								<li>
									Αβεβαιότητα του ορίου:{" "}
									<strong>
										{result.low}–{result.high} m
									</strong>
								</li>
							)}
						</ul>

						{gauge && (
							<div className="tool-gauge">
								<div
									className="tool-gauge-track"
									style={
										{
											"--level": `${gauge.level}%`,
											"--rain": `${gauge.rain}%`,
										} as React.CSSProperties
									}
									role="img"
									aria-label={`Χιόνι πάνω από ${result.snowLevel} m, χιονόνερο ανάμεσα σε ${result.rainLevel} και ${result.snowLevel} m, χιονοστρώση ${settleText}`}
								>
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
									<span className="key-line">Όριο χιονιού</span>
									<span className="key-dash">Αρχή χιονοστρώσης</span>
								</div>
							</div>
						)}

						<dl className="tool-facts">
							<div>
								<dt>Χιονοστρώση</dt>
								<dd>{settleText}</dd>
							</div>

							<div>
								<dt>Πιθανότητα να στρώσει στα {result.verdict.target} m</dt>
								<dd>{Math.round(result.settleChance * 20) * 5}%</dd>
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
									<dt>Κέντρο του χιονονέρου</dt>
									<dd>{result.wetBulbLevel} m</dd>
								</div>
							)}
						</dl>

						{result.tt && <p className="tool-ice">{result.tt.category}</p>}

						{result.ice && (
							<p className="tool-ice">
								<strong>Πάγος στα νέφη: {Math.round(result.ice.probability * 100)}%.</strong>{" "}
								{result.ice.verdict}
							</p>
						)}

						<p className={`tool-confidence ${result.confidence}`}>
							<strong>Αξιοπιστία: {CONFIDENCE[result.confidence].label}.</strong>{" "}
							{CONFIDENCE[result.confidence].text}
						</p>

						{result.influences.length > 0 && (
							<details className="tool-block" open>
								<summary>Πόσο μετράει κάθε τιμή</summary>
								<p className="tool-muted">
									Το αποτέλεσμα υπολογίστηκε ξανά χωρίς την κάθε τιμή. Το + σημαίνει ότι η τιμή
									ανεβάζει το όριο του χιονιού ή την πιθανότητα για χιόνι.
								</p>
								<ul className="tool-influences">
									{result.influences.map((influence) => (
										<li key={influence.label}>
											<span>{influence.label}</span>
											<span>
												{influence.meters > 0 ? "+" : influence.meters < 0 ? "−" : ""}
												{Math.abs(influence.meters)} m ·{" "}
												{influence.points > 0 ? "+" : influence.points < 0 ? "−" : ""}
												{Math.abs(influence.points)} μονάδες χιονιού
											</span>
										</li>
									))}
								</ul>
							</details>
						)}

						<p className="tool-muted">
							Συνδυασμός δύο μεθόδων: υγρό θερμόμετρο {Math.round(result.methods.wetBulb * 100)}%,
							ισόθερμη 0 °C {Math.round(result.methods.freezing * 100)}%.
						</p>

						{result.adjustments.length > 0 && (
							<div className="tool-block">
								<h3>Διορθώσεις στα όρια</h3>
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
								<summary>Τι θα την έκανε ακριβέστερη</summary>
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
				<fieldset className="tool-group tool-import">
					<legend>Εισαγωγή ηχητικού (skew-T)</legend>
					<p className="tool-muted">
						Επικόλλησε τον πίνακα του ηχητικού ή άνοιξε το αρχείο του: όπως τον δίνουν το
						University of Wyoming (TEXT:LIST ή CSV), το SHARPpy και οι περισσότεροι ιστότοποι με
						skew-T. Χρειάζεται πίεση, θερμοκρασία και σημείο δρόσου ή υγρασία, και προαιρετικά ύψος
						και άνεμο. Οι τιμές μπαίνουν μόνες τους στα πεδία. Μια εικόνα του διαγράμματος δεν
						μπορεί να διαβαστεί με ακρίβεια, γι' αυτό χρησιμοποίησε τον πίνακα που δίνει ο ίδιος
						ιστότοπος.
					</p>

					<textarea
						value={pasted}
						onChange={(event) => setPasted(event.target.value)}
						placeholder={
							"   PRES   HGHT   TEMP   DWPT\n    hPa      m      C      C\n   1000     12    5.2    3.9\n    ..."
						}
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
							onChange={(event) => {
								importFile(event.target.files?.[0]);
								event.target.value = "";
							}}
						/>

						{imported && (
							<button
								type="button"
								className="button secondary"
								onClick={() => {
									setImported(null);
									setPasted("");
								}}
							>
								Αφαίρεση ηχητικού
							</button>
						)}
					</div>

					{importError && (
						<p className="tool-import-status error" role="alert">
							{importError}
						</p>
					)}

					{imported && (
						<>
							<p className="tool-import-status">
								Διαβάστηκαν <strong>{imported.points.length} επίπεδα</strong>, από{" "}
								{Math.round(imported.points[0].p)} έως{" "}
								{Math.round(imported.points[imported.points.length - 1].p)} hPa.{" "}
								{soundingChanged
									? "Άλλαξες κάποια τιμή: ο υπολογισμός χρησιμοποιεί πια τα πεδία και όχι ολόκληρο το ηχητικό."
									: "Ο υπολογισμός χρησιμοποιεί ολόκληρο το ηχητικό, όχι μόνο τα επίπεδα που φαίνονται στα πεδία."}
							</p>

							{imported.notes.length > 0 && (
								<ul className="tool-import-notes">
									{imported.notes.map((note) => (
										<li key={note}>{note}</li>
									))}
								</ul>
							)}

							<SkewT
								points={imported.points}
								levels={
									result.ok && !everywhere
										? [
												{ label: `Χιόνι ${result.snowLevel} m`, z: result.snowLevel },
												...(result.freezingLevel !== null
													? [{ label: `0 °C ${result.freezingLevel} m`, z: result.freezingLevel }]
													: []),
											]
										: []
								}
							/>
						</>
					)}
				</fieldset>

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
					<p className="tool-muted">Κατεύθυνση: από πού φυσάει (0° = βορράς, 90° = ανατολή).</p>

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
						Η ώρα και ο μήνας επηρεάζουν κυρίως τη χιονοστρώση: το χιόνι στρώνει πιο δύσκολα την
						ημέρα, καθώς και το φθινόπωρο και την άνοιξη, όταν το έδαφος είναι ζεστό.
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
							setImported(null);
							setPasted("");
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
							setImported(null);
							setPasted("");
							setImportError("");
						}}
						disabled={!typedAnything && !pasted}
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

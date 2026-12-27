import type { Metadata } from "next";
import Link from "next/link";
import { LAND_PATH } from "@/lib/outlook/basemap";
import { toUnits } from "@/lib/outlook/geo";
import { GUIDE, type Kind, kindsFor, LEVELS, RAIN_GUIDE } from "@/lib/severe";
import { getArchivedOutlook, getSevereOutlook, listArchiveDays } from "@/lib/severe-store";

export const metadata: Metadata = {
	title: "Ισχυρές καταιγίδες στην Ευρώπη (πειραματικός) · GreeceWeather",
	alternates: { canonical: "/outlooks/severe" },
};

export const dynamic = "force-dynamic";

const NAMES: Record<Kind, string> = {
	cat: "Κατηγορία",
	any: "Ισχυρά φαινόμενα",
	tornado: "Ανεμοστρόβιλοι",
	wind: "Άνεμοι",
	hail: "Χαλάζι",
	rain: "Ακραία βροχή",
};

const when = new Intl.DateTimeFormat("el-GR", {
	timeZone: "Europe/Athens",
	dateStyle: "medium",
	timeStyle: "short",
});

export default async function SeverePage({
	searchParams,
}: {
	searchParams: Promise<{ day?: string; kind?: string; date?: string }>;
}) {
	const params = await searchParams;
	const day = [1, 2, 3, 4, 5].includes(Number(params.day)) ? Number(params.day) - 1 : 0;
	const kind = kindsFor(day).find((k) => k === params.kind) ?? kindsFor(day)[0];
	const date = /^\d{4}-\d{2}-\d{2}$/.test(params.date ?? "") ? params.date : undefined;
	const keep = date ? `&date=${date}` : "";
	const [outlook, archive] = await Promise.all([
		date && !Number.isNaN(Date.parse(date)) ? getArchivedOutlook(date) : getSevereOutlook(),
		listArchiveDays(),
	]);
	if (!outlook) {
		return (
			<section className="section">
				<div className="container">
					<p>Δεν υπάρχει διαθέσιμος χάρτης.</p>
					<p>
						<Link href="/outlooks/severe">Τρέχων χάρτης</Link>
					</p>
				</div>
			</section>
		);
	}
	const levels = LEVELS[kind];
	const { paths = [], hatch = "" } = outlook.days[day][kind] ?? {};
	const [left, top] = toUnits(-14, 72);
	const [right, bottom] = toUnits(44, 34);
	const start = (outlook.start + day * 86400) * 1000;

	return (
		<>
			<section className="page-header">
				<div className="container">
					<p className="eyebrow">
						<Link href="/outlooks">ΧΑΡΤΕΣ</Link>
					</p>
					<h1>Ισχυρές καταιγίδες στην Ευρώπη (πειραματικός)</h1>
					<p>
						Ισχύει {when.format(start)} – {when.format(start + 86400000)}. Υπολογίστηκε{" "}
						{when.format(new Date(outlook.issued))}.
					</p>
				</div>
			</section>

			<section className="section">
				<div className="container">
					<nav className="tool-jump" aria-label="Ημέρα">
						{[0, 1, 2, 3, 4].map((d) => (
							<Link
								className={d === day ? "button" : "button secondary"}
								href={`?day=${d + 1}${keep}`}
								key={d}
							>
								Ημέρα {d + 1}
							</Link>
						))}
					</nav>
					<nav className="tool-jump" aria-label="Είδος χάρτη">
						{kindsFor(day).map((k) => (
							<Link
								className={k === kind ? "button" : "button secondary"}
								href={`?day=${day + 1}&kind=${k}${keep}`}
								key={k}
							>
								{NAMES[k]}
							</Link>
						))}
					</nav>

					<svg
						viewBox={`${left} ${top} ${right - left} ${bottom - top}`}
						style={{ width: "100%", height: "auto", background: "#cfe3f1" }}
						role="img"
						aria-label={`${NAMES[kind]}, ημέρα ${day + 1}`}
					>
						<path d={LAND_PATH} fill="#f4f1e8" stroke="#6b7280" strokeWidth="0.6" />
						<g opacity="0.7">
							{levels.map((level, n) => (
								<path d={paths[n]} fill={level.color} fillRule="evenodd" key={level.min} />
							))}
						</g>
						<pattern
							id="severe-hatch"
							width="6"
							height="6"
							patternUnits="userSpaceOnUse"
							patternTransform="rotate(45)"
						>
							<line x1="0" y1="0" x2="0" y2="6" stroke="#111827" strokeWidth="1.5" />
						</pattern>
						<path d={hatch} fill="url(#severe-hatch)" fillRule="evenodd" />
						<path d={LAND_PATH} fill="none" stroke="#374151" strokeWidth="0.6" />
					</svg>

					<h2>Τι σημαίνει κάθε επίπεδο</h2>
					{kind === "rain" && (
						<p>
							Όριο ακραίας βροχής: 60 mm σε έως 3 ώρες, 85 mm σε 6, 120 mm σε 12, 147 mm σε 18 και
							170 mm σε 24 ώρες.
						</p>
					)}
					{LEVELS[kind === "rain" ? "rain" : "cat"].map((level, n) => (
						<div
							key={level.min}
							style={{ borderLeft: `0.75rem solid ${level.color}`, paddingLeft: "1rem" }}
						>
							<h3>{level.label}</h3>
							{(kind === "rain" ? RAIN_GUIDE : GUIDE)[n].map((text) => (
								<p key={text}>{text}</p>
							))}
						</div>
					))}

					{kind !== "cat" && kind !== "rain" && (
						<>
							<h2>Πιθανότητες σε αυτόν τον χάρτη</h2>
							<ul className="tool-chips">
								{levels.map((level) => (
									<li key={level.min} style={{ borderLeft: `1rem solid ${level.color}` }}>
										{level.label}
									</li>
								))}
							</ul>
						</>
					)}
					{kind !== "rain" && (
						<p>
							Η πιθανότητα αφορά φαινόμενο σε απόσταση έως 40 km από ένα σημείο. «Ισχυρό» θεωρείται
							χαλάζι από 2 cm, ριπή από 90 km/h ή ανεμοστρόβιλος. Η διαγράμμιση δείχνει πιθανότητα
							για πολύ ισχυρά φαινόμενα: χαλάζι από 5 cm, ριπές από 120 km/h ή ανεμοστρόβιλο F2 και
							άνω.
						</p>
					)}

					<p>
						<strong>Πειραματικός χάρτης.</strong> Βγαίνει αυτόματα από αλγόριθμο με δεδομένα των
						μοντέλων ICON, ECMWF και GFS (Open-Meteo) και δεν αποτελεί προειδοποίηση. Την ανθρώπινη
						εκτίμηση θα τη βρεις στα <Link href="/">άρθρα</Link>. Για επίσημες προειδοποιήσεις
						απευθύνσου στην εθνική μετεωρολογική υπηρεσία.
					</p>

					<h2>Αρχείο</h2>
					<form method="get">
						<label>
							Ημερομηνία <input type="date" name="date" defaultValue={date} required />
						</label>{" "}
						<button className="button secondary" type="submit">
							Προβολή
						</button>
					</form>
					<ul className="tool-chips">
						<li>
							<Link href="/outlooks/severe">Τρέχων χάρτης</Link>
						</li>
						{archive.map((d) => (
							<li key={d}>
								<Link href={`?date=${d}`}>{d.split("-").reverse().join("/")}</Link>
							</li>
						))}
					</ul>
				</div>
			</section>
		</>
	);
}

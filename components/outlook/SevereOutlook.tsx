import Link from "next/link";
import { EmptyState } from "@/components/EmptyState";
import { OutlookViewer } from "@/components/outlook/OutlookViewer";
import { SevereMap } from "@/components/outlook/SevereMap";
import { type Kind, kindsFor, LEVELS, type Outlook } from "@/lib/severe";
import { GUIDE } from "@/lib/severe-text";

const NAMES: Record<Kind, string> = {
	cat: "Γενικός",
	any: "Επικίνδυνα φαινόμενα",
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

export function SevereOutlook({
	outlook,
	day,
	kind: wanted,
	date,
	rain = false,
}: {
	outlook: Outlook | null;
	day?: string;
	kind?: string;
	date?: string;
	/** The excessive rain map, which is separate from the thunderstorm maps. */
	rain?: boolean;
}) {
	if (!outlook) {
		return <EmptyState>Ο χάρτης δεν είναι διαθέσιμος αυτή τη στιγμή</EmptyState>;
	}

	const index = [1, 2, 3, 4, 5].includes(Number(day)) ? Number(day) - 1 : 0;
	// the chosen hazard stays when the day changes; where a day lacks it, the closest map is shown
	const chosen = (Object.keys(NAMES) as Kind[]).find((k) => k === wanted) ?? "cat";
	const available: Kind[] = rain ? ["rain"] : kindsFor(index);
	const map = rain ? "map=rain&" : "";
	const kind = available.includes(chosen)
		? chosen
		: chosen !== "cat" && available.includes("any")
			? "any"
			: available[0];
	const keep = date ? `&date=${date}` : "";
	const start = outlook.start * 1000 + index * 86400000;
	const button = (active: boolean) => (active ? "button" : "button secondary");

	return (
		<section aria-labelledby="severe-title">
			<h2 id="severe-title">
				{rain ? "Ακραία βροχή στην Ευρώπη" : "Πιθανότητα επικίνδυνων καταιγίδων στην Ευρώπη"}
			</h2>
			<p className="post-meta">
				Έκδοση: {when.format(new Date(outlook.issued))} · Ισχύει {when.format(start)} –{" "}
				{when.format(start + 86400000)}
			</p>

			<nav className="tool-jump" aria-label="Ημέρα">
				{[0, 1, 2, 3, 4].map((d) => (
					<Link
						className={button(d === index)}
						href={`?${map}day=${d + 1}&kind=${chosen}${keep}`}
						scroll={false}
						key={d}
					>
						Ημέρα {d + 1}
					</Link>
				))}
			</nav>
			{!rain && (
				<nav className="tool-jump" aria-label="Είδος χάρτη">
					{kindsFor(index).map((k) => (
						<Link
							className={button(k === kind)}
							href={`?day=${index + 1}&kind=${k}${keep}`}
							scroll={false}
							key={k}
						>
							{NAMES[k]}
						</Link>
					))}
				</nav>
			)}

			<OutlookViewer fileName={`severe-day${index + 1}-${kind}`}>
				<SevereMap
					area={outlook.days[index][kind]}
					kind={kind}
					label={`${NAMES[kind]}, ημέρα ${index + 1}`}
				/>
			</OutlookViewer>

			{rain ? (
				<p className="outlook-hint">
					Όριο ακραίας βροχής: 60 mm σε έως 3 ώρες, 85 mm σε 6, 120 mm σε 12, 147 mm σε 18 και 170
					mm σε 24 ώρες. Μετρά κάθε βροχή, με ή χωρίς καταιγίδες.
				</p>
			) : (
				<>
					<h3>Τι σημαίνει κάθε επίπεδο</h3>
					{LEVELS.cat.map((level, n) => (
						<div className="severe-level" style={{ borderColor: level.line }} key={level.min}>
							<h4>{level.label}</h4>
							<p>{GUIDE[n][0]}</p>
							<p>
								<strong>Φαινόμενα:</strong> {GUIDE[n][1]}
							</p>
							<p>
								<strong>Σύσταση:</strong> {GUIDE[n][2]}
							</p>
						</div>
					))}
					<p className="outlook-hint">
						«Επικίνδυνο» θεωρείται χαλάζι από 2 cm, ριπή από 90 km/h ή ανεμοστρόβιλος. Η
						διαγράμμιση δείχνει πιθανότητα για σφοδρά φαινόμενα (χαλάζι από 5 cm, ριπές από 119
						km/h ή ανεμοστρόβιλος F2+).
					</p>
				</>
			)}
			<p className="outlook-disclaimer" role="note">
				<strong>Πειραματικός χάρτης.</strong> Βγαίνει αυτόματα από τα μοντέλα ICON, ECMWF και GFS
				και δεν αποτελεί προειδοποίηση. Την ανθρώπινη εκτίμηση θα τη βρεις στα{" "}
				<Link href="/">άρθρα</Link>.
			</p>
		</section>
	);
}

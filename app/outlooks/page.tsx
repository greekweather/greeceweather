import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/EmptyState";
import { ArchiveSearch } from "@/components/outlook/ArchiveSearch";
import { OutlookGraphic } from "@/components/outlook/OutlookGraphic";
import { OutlookViewer } from "@/components/outlook/OutlookViewer";
import { SevereOutlook } from "@/components/outlook/SevereOutlook";
import { PushToggle } from "@/components/PushToggle";
import { formatOutlookDate, outlookDateKey } from "@/lib/outlook/format";
import { UNOFFICIAL_NOTE } from "@/lib/outlook/types";
import { getPublishedOutlooks } from "@/lib/outlooks";
import { getArchivedOutlook, getSevereOutlook, listArchiveDays } from "@/lib/severe-store";

export const metadata: Metadata = {
	title: "Χάρτες · GreeceWeather",
	description:
		"Ανεπίσημοι χάρτες για την ανάπτυξη καταιγίδων και βαρομετρικών χαμηλών στη Μεσόγειο και την Ευρώπη.",
};

export default async function OutlooksPage({
	searchParams,
}: {
	searchParams: Promise<{ map?: string; day?: string; kind?: string; date?: string }>;
}) {
	const { map, day, kind, date } = await searchParams;
	const named = map === "named";
	const rain = map === "rain";
	const past = /^\d{4}-\d{2}-\d{2}$/.test(date ?? "") ? date : undefined;
	const [outlooks, severe, days] = await Promise.all([
		getPublishedOutlooks(),
		named ? null : past ? getArchivedOutlook(past) : getSevereOutlook(),
		listArchiveDays(),
	]);
	const [latest] = outlooks;
	const archive = [
		...outlooks
			.filter((outlook) => outlook.id !== latest?.id)
			.map((outlook) => ({
				id: outlook.id,
				title: outlook.title,
				slug: outlook.slug,
				href: undefined as string | undefined,
				dateKey: outlookDateKey(outlook.issued_at),
				label: formatOutlookDate(outlook.issued_at),
			})),
		...days.map((d) => ({
			id: d,
			title: "Επικίνδυνες καταιγίδες",
			slug: d,
			href: `/outlooks?date=${d}`,
			dateKey: d,
			label: d.split("-").reverse().join("/"),
		})),
		...days.map((d) => ({
			id: `rain-${d}`,
			title: "Ακραία βροχή",
			slug: `rain-${d}`,
			href: `/outlooks?map=rain&date=${d}`,
			dateKey: d,
			label: d.split("-").reverse().join("/"),
		})),
	].sort((a, b) => b.dateKey.localeCompare(a.dateKey));

	return (
		<div className="container outlook-page">
			<header className="outlook-page-header">
				<p className="eyebrow">ΧΑΡΤΕΣ</p>
				<h1>Χάρτες καιρού</h1>
				<p className="outlook-disclaimer" role="note">
					<strong>Ανεπίσημο:</strong> {UNOFFICIAL_NOTE}
				</p>
			</header>

			<PushToggle variant="card" />

			<nav className="tool-jump" aria-label="Χάρτης">
				<Link className={named || rain ? "button secondary" : "button"} href="/outlooks">
					Επικίνδυνες καταιγίδες
				</Link>
				<Link className={rain ? "button" : "button secondary"} href="/outlooks?map=rain">
					Ακραία βροχή
				</Link>
				<Link className={named ? "button" : "button secondary"} href="/outlooks?map=named">
					Ονοματοδοσία κακοκαιριών
				</Link>
			</nav>

			{!named ? (
				<SevereOutlook outlook={severe} day={day} kind={kind} date={past} rain={rain} />
			) : !latest ? (
				<EmptyState>Δεν υπάρχει δημοσιευμένος χάρτης αυτή τη στιγμή</EmptyState>
			) : (
				<section aria-labelledby="latest-title">
					<h2 id="latest-title">
						<Link href={`/outlooks/${latest.slug}`}>{latest.title}</Link>
					</h2>

					<p className="post-meta">Έκδοση: {formatOutlookDate(latest.issued_at)}</p>

					<OutlookViewer fileName={latest.slug}>
						<OutlookGraphic
							title={latest.title}
							data={latest.map_data}
							issuedText={formatOutlookDate(latest.issued_at)}
							validText={latest.valid_until ? formatOutlookDate(latest.valid_until) : undefined}
							legendPosition={latest.legend_position}
							idPrefix="latest"
						/>
					</OutlookViewer>

					<p>
						<Link className="button secondary" href={`/outlooks/${latest.slug}`}>
							Άνοιγμα χάρτη και πλήρους πρόγνωσης
						</Link>
					</p>
				</section>
			)}

			{archive.length > 0 && <ArchiveSearch latestId="" items={archive} />}
		</div>
	);
}

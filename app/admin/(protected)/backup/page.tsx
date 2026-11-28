import {
	purgeAllDeletedAction,
	purgeDeletedAction,
	purgeSelectedDeletedAction,
	restoreAllDeletedAction,
	restoreDeletedAction,
	restoreSelectedDeletedAction,
} from "@/app/backup-actions";
import { BackupRestore } from "@/components/admin/BackupRestore";
import { DeletedItems } from "@/components/admin/DeletedItems";
import { Pagination } from "@/components/admin/Pagination";
import { EmptyState } from "@/components/EmptyState";
import { nameOrUntitled, UNNAMED } from "@/lib/names";
import { pageSizeFor } from "@/lib/page-size";
import { paginate } from "@/lib/pagination";
import { createClient } from "@/lib/supabase/server";
import { TRASH_KIND_LABEL, type TrashKind } from "@/lib/trash";

function formatDateTime(value: string) {
	return new Intl.DateTimeFormat("el-GR", {
		dateStyle: "short",
		timeStyle: "short",
		timeZone: "Europe/Athens",
	}).format(new Date(value));
}

export default async function BackupPage({
	searchParams,
}: {
	searchParams: Promise<{ page?: string; restored?: string; skipped?: string }>;
}) {
	const { page, restored, skipped } = await searchParams;

	const supabase = await createClient();

	const { data, error } = await supabase
		.from("deleted_items")
		.select("id,kind,label,created_at")
		.order("created_at", { ascending: false });

	const pager = paginate(data ?? [], page, await pageSizeFor("backup"));

	return (
		<>
			<header className="admin-page-header">
				<div>
					<p className="eyebrow">ΣΥΣΤΗΜΑ</p>
					<h1>Αντίγραφα ασφαλείας</h1>
					<p>Λήψη όλου του περιεχομένου σε αρχείο και επαναφορά του αν κάτι σβηστεί.</p>
				</div>
			</header>

			<section className="admin-section">
				{restored && Number(restored) > 0 && (
					<p className="backup-notice">
						{Number(restored) > 1
							? `Επανήλθαν ${restored} στοιχεία.`
							: "Το στοιχείο επανήλθε."}
					</p>
				)}

				{skipped && Number(skipped) > 0 && (
					<p className="form-warning" role="alert">
						{Number(skipped) > 1
							? `Παραλείφθηκαν ${skipped} στοιχεία`
							: "Παραλείφθηκε 1 στοιχείο"}
						: υπάρχει ήδη κάτι με το ίδιο slug. Μένουν στη λίστα· άλλαξε ή σβήσε το υπάρχον και
						δοκίμασε ξανά.
					</p>
				)}

				<div className="form-card backup-card">
					<h2>Πρόσφατες διαγραφές</h2>
					<p>
						Κάθε φορά που σβήνεις άρθρο, ετικέτα, χάρτη ή μπάνερ, κρατιέται αυτόματα ένα αντίγραφο
						για 90 ημέρες. Από εδώ το επαναφέρεις όπως ήταν, μαζί με τις ετικέτες του.
					</p>

					{error ? (
						<p className="form-warning" role="alert">
							Δεν ήταν δυνατή η ανάγνωση των αντιγράφων ({error.message}). Έχεις τρέξει το
							supabase/changes-2026-10-31.sql;
						</p>
					) : pager.total === 0 ? (
						<EmptyState hint="Όταν σβήσεις κάτι, θα εμφανιστεί εδώ για 90 ημέρες.">
							Δεν υπάρχουν διαγραμμένα στοιχεία
						</EmptyState>
					) : (
						<DeletedItems
							items={pager.items.map((item) => ({
								id: String(item.id),
								name: nameOrUntitled(item.label, item.kind === "tags" ? UNNAMED : undefined),
								kindLabel: TRASH_KIND_LABEL[item.kind as TrashKind],
								deletedAt: formatDateTime(item.created_at),
							}))}
							total={pager.total}
							restoreAction={restoreDeletedAction}
							restoreSelectedAction={restoreSelectedDeletedAction}
							restoreAllAction={restoreAllDeletedAction}
							purgeAction={purgeDeletedAction}
							purgeSelectedAction={purgeSelectedDeletedAction}
							purgeAllAction={purgeAllDeletedAction}
						/>
					)}

					{!error && <Pagination {...pager} href={(n) => `/admin/backup?page=${n}`} />}
				</div>

				<div className="form-card backup-card">
					<h2>Λήψη αντιγράφου ασφαλείας</h2>
					<p>
						Κατεβάζεις ένα αρχείο JSON. Οι φωτογραφίες δεν περιλαμβάνονται: τα άρθρα κρατούν μόνο
						το link τους, οπότε μη σβήνεις εικόνες από τα Πολυμέσα αν θες να γυρίσεις άρθρα που
						τις χρησιμοποιούν.
					</p>

					<div className="backup-options">
						<div className="backup-option">
							<h3>Βασικό αντίγραφο</h3>
							<p>Το περιεχόμενο του site, όπως είναι τώρα:</p>
							<ul>
								<li>άρθρα και ετικέτες</li>
								<li>χάρτες και μπάνερ</li>
							</ul>
							<a className="button" href="/admin/backup/download" download>
								Λήψη βασικού αντιγράφου
							</a>
						</div>

						<div className="backup-option">
							<h3>Πλήρες αντίγραφο</h3>
							<p>Όλα τα παραπάνω, και επιπλέον:</p>
							<ul>
								<li>τα αντίγραφα των διαγραμμένων στοιχείων</li>
								<li>λίστα με τις φωτογραφίες που έχουν ανέβει</li>
							</ul>
							<a className="button secondary" href="/admin/backup/download?full=1" download>
								Λήψη πλήρους αντιγράφου
							</a>
						</div>
					</div>

					<p className="backup-summary">
						Κάθε βράδυ κατεβαίνει αυτόματα ένα πλήρες αντίγραφο και φυλάσσεται 90 ημέρες στο GitHub
						(Actions &rarr; Daily backup &rarr; Artifacts). Κανένα αντίγραφο δεν περιέχει
						λογαριασμούς χρηστών, τα ίδια τα αρχεία των εικόνων, ούτε τη δομή και τα δικαιώματα της
						βάσης (αυτά τα καλύπτουν τα αυτόματα backups του Supabase και το supabase/schema.sql). Το
						αρχείο που κατεβάζεις φορτώνεται παρακάτω στην Επαναφορά.
					</p>
				</div>

				<div className="form-card backup-card">
					<h2>Επαναφορά</h2>
					<p>
						Διάλεξε ένα αρχείο που κατέβασες από εδώ. Δεν χρειάζεται να είναι ολόκληρο: δουλεύει
						και με αρχείο που έχει μόνο έναν χάρτη, ένα μπάνερ ή ένα άρθρο. Το αντίγραφο διαβάζεται
						στον browser σου και στέλνεται στον server κομμάτι κομμάτι.
					</p>

					<BackupRestore />
				</div>
			</section>
		</>
	);
}

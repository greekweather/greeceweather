"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { nameOrUntitled } from "@/lib/names";
import { count, pick } from "@/lib/plural";

// "Οριστική διαγραφή" (and "Επαναφορά") of safety copies: one, the ones that are ticked, or all.
// Once a copy is gone there is nothing left to restore from, so the dialog says so plainly
// before anything happens.
export function PurgeConfirmButton({
	id,
	name,
	action,
	label = "Οριστική διαγραφή",
	all,
	ids,
	restore = false,
	disabled = false,
}: {
	/** one copy */
	id?: string;
	name?: string;
	action: (formData: FormData) => void;
	label?: string;
	/** how many copies "all" covers; shown in the dialog */
	all?: number;
	/** the copies that are ticked */
	ids?: string[];
	/** the same dialog for restoring: a plain question, not a permanent-deletion warning */
	restore?: boolean;
	disabled?: boolean;
}) {
	const [open, setOpen] = useState(false);
	const many = ids ? ids.length : all;
	const scope = ids ? "επιλεγμένων" : "όλων";

	return (
		<>
			<button
				className={`button ${restore ? "secondary" : "danger"}`}
				type="button"
				disabled={disabled}
				onClick={() => setOpen(true)}
			>
				{label}
			</button>

			{open &&
				createPortal(
					<div className="delete-confirm-overlay">
						<div
							className="delete-confirm-dialog"
							role="alertdialog"
							aria-modal="true"
							aria-labelledby="purge-confirm-title"
						>
							<h2 id="purge-confirm-title">
								{restore
									? `ΕΠΑΝΑΦΟΡΑ ${scope.toUpperCase()}`
									: "ΟΡΙΣΤΙΚΗ ΔΙΑΓΡΑΦΗ"}
							</h2>

							{restore ? (
								<p>
									{pick(many ?? 0, "Θα επανέλθει", "Θα επανέλθουν")}{" "}
									<strong className="delete-confirm-name">
										{count(many ?? 0, "στοιχείο", "στοιχεία")}
									</strong>{" "}
									με τη σειρά, από το παλαιότερο. Όσα έχουν slug που υπάρχει ήδη θα
									παραλειφθούν και θα μείνουν στη λίστα.
								</p>
							) : many !== undefined ? (
								<p>
									Είσαι σίγουρος ότι θέλεις να σβήσεις για πάντα{" "}
									<strong className="delete-confirm-name">
										{count(many, "αντίγραφο", "αντίγραφα")}
									</strong>
									;
								</p>
							) : (
								<p>
									Είσαι σίγουρος ότι θέλεις να σβήσεις για πάντα το αντίγραφο{" "}
									<strong className="delete-confirm-name">«{nameOrUntitled(name)}»</strong>;
								</p>
							)}

							{!restore && (
								<p className="delete-confirm-warning">
									ΔΕΝ ΥΠΑΡΧΕΙ ΕΠΙΣΤΡΟΦΗ. Μετά από αυτό δεν θα μπορείς να επαναφέρεις το στοιχείο από
									πουθενά, εκτός αν έχεις κατεβάσει το ίδιο αντίγραφο σε αρχείο.
								</p>
							)}

							<div className="delete-confirm-actions">
								<button className="button secondary" type="button" onClick={() => setOpen(false)}>
									{restore ? "Άκυρο" : "Όχι, κράτα το"}
								</button>

								<form action={action}>
									{id && <input type="hidden" name="id" value={id} />}

									{ids?.map((itemId) => (
										<input key={itemId} type="hidden" name="ids" value={itemId} />
									))}

									<button className={`button ${restore ? "" : "danger"}`} type="submit">
										{restore ? `Ναι, επαναφορά ${scope}` : "Ναι, διαγραφή για πάντα"}
									</button>
								</form>
							</div>
						</div>
					</div>,
					document.body,
				)}
		</>
	);
}

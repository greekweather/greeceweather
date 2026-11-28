"use client";

import { useState } from "react";
import { PurgeConfirmButton } from "@/components/admin/PurgeConfirmButton";
import { count } from "@/lib/plural";

export type DeletedItem = {
	id: string;
	/** already in its final form: never empty */
	name: string;
	kindLabel: string;
	deletedAt: string;
};

type Action = (formData: FormData) => void;

// The list of safety copies of deleted items: tick the ones you want, then restore or delete
// those for good; or do it for one row, or for all of them. The same order everywhere:
// restore on the left, permanent deletion on the right.
export function DeletedItems({
	items,
	total,
	restoreAction,
	restoreSelectedAction,
	restoreAllAction,
	purgeAction,
	purgeSelectedAction,
	purgeAllAction,
}: {
	items: DeletedItem[];
	/** how many there are in all, on every page */
	total: number;
	restoreAction: Action;
	restoreSelectedAction: Action;
	restoreAllAction: Action;
	purgeAction: Action;
	purgeSelectedAction: Action;
	purgeAllAction: Action;
}) {
	const [selected, setSelected] = useState<string[]>([]);

	// only what is on this page counts: a tick left over from another page is ignored
	const onPage = items.map((item) => item.id);
	const chosen = selected.filter((id) => onPage.includes(id));
	const allChosen = onPage.length > 0 && chosen.length === onPage.length;

	const toggle = (id: string) =>
		setSelected((current) =>
			current.includes(id) ? current.filter((other) => other !== id) : [...current, id],
		);

	return (
		<>
			<div className="trash-toolbar">
				<label className="trash-select-all">
					<input
						type="checkbox"
						checked={allChosen}
						onChange={() => setSelected(allChosen ? [] : onPage)}
					/>
					<span>Επιλογή όλων στη σελίδα</span>
				</label>

				<span className="trash-selected-count" aria-live="polite">
					{chosen.length > 0 ? `Επιλέχθηκαν ${chosen.length}` : "Δεν έχεις επιλέξει κάτι"}
				</span>
			</div>

			<div className="admin-table-wrap">
				<table className="admin-table">
					<thead>
						<tr>
							<th>Στοιχείο</th>
							<th>Είδος</th>
							<th>Διαγράφηκε</th>
							<th></th>
						</tr>
					</thead>

					<tbody>
						{items.map((item) => (
							<tr key={item.id} className={chosen.includes(item.id) ? "is-selected" : undefined}>
								<td>
									<label className="trash-name">
										<input
											type="checkbox"
											checked={chosen.includes(item.id)}
											onChange={() => toggle(item.id)}
										/>
										<strong>{item.name}</strong>
									</label>
								</td>
								<td data-label="Είδος">{item.kindLabel}</td>
								<td data-label="Διαγράφηκε">{item.deletedAt}</td>
								<td>
									<div className="trash-actions">
										<form action={restoreAction}>
											<input type="hidden" name="id" value={item.id} />

											<button className="button secondary" type="submit">
												Επαναφορά
											</button>
										</form>

										<PurgeConfirmButton id={item.id} name={item.name} action={purgeAction} />
									</div>
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>

			<div className="trash-bulk">
				<div className="trash-bulk-group">
					<span className="trash-bulk-label">Επιλεγμένα</span>

					<div className="trash-bulk-buttons">
						<PurgeConfirmButton
							action={restoreSelectedAction}
							ids={chosen}
							label={`Επαναφορά επιλεγμένων (${chosen.length})`}
							disabled={chosen.length === 0}
							restore
						/>

						<PurgeConfirmButton
							action={purgeSelectedAction}
							ids={chosen}
							label={`Οριστική διαγραφή επιλεγμένων (${chosen.length})`}
							disabled={chosen.length === 0}
						/>
					</div>
				</div>

				<div className="trash-bulk-group">
					<span className="trash-bulk-label">{`Όλα (${count(total, "στοιχείο", "στοιχεία")})`}</span>

					<div className="trash-bulk-buttons">
						<PurgeConfirmButton
							action={restoreAllAction}
							all={total}
							label={`Επαναφορά όλων (${total})`}
							restore
						/>

						<PurgeConfirmButton
							action={purgeAllAction}
							all={total}
							label={`Οριστική διαγραφή όλων (${total})`}
						/>
					</div>
				</div>
			</div>
		</>
	);
}

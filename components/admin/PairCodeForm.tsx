"use client";

import { useActionState } from "react";
import { createPairCodeAction, type PairCodeState } from "@/app/device-actions";

export function PairCodeForm({ minutes }: { minutes: number }) {
	const [state, action, pending] = useActionState<PairCodeState, FormData>(
		createPairCodeAction,
		{},
	);

	return (
		<div className="form-card">
			<form className="form-grid" action={action}>
				<div className="form-field">
					<label htmlFor="label">Όνομα νέας συσκευής</label>
					<input id="label" name="label" maxLength={60} required />
				</div>

				<button className="button" type="submit" disabled={pending}>
					{pending ? "Δημιουργία…" : "Κωδικός σύζευξης"}
				</button>
			</form>

			{state.error && (
				<p className="notice" role="alert">
					{state.error}
				</p>
			)}

			{state.code && (
				<p className="notice success" role="status">
					Στη νέα συσκευή άνοιξε το <strong>/pair</strong> και γράψε:{" "}
					<code style={{ overflowWrap: "anywhere" }}>{state.code}</code>
					<br />
					Ισχύει {minutes} λεπτά, για μία φορά, και δεν θα ξαναεμφανιστεί.
				</p>
			)}
		</div>
	);
}

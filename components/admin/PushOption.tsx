"use client";

import { useEffect, useState } from "react";

// The "send a notification" setting of the article, map and banner forms, in two parts: the note
// that goes above "published" once the announcement has gone out, and the tick that goes below it
// until then (ticked by default). Once it has gone out there is nothing left to choose, and the
// hidden "push_sent" tells the save to leave the setting alone.
export function PushNote({ sent = false }: { sent?: boolean }) {
	if (!sent) return null;

	return (
		<>
			<input type="hidden" name="push_sent" value="1" />
			<small className="push-sent-note">
				🔔 Έχει ήδη ανακοινωθεί με ειδοποίηση, δεν θα σταλεί ξανά.
			</small>
		</>
	);
}

export function PushOption({
	enabled = true,
	sent = false,
	checked: controlled,
	onChange,
	className,
	label = "Αποστολή ειδοποίησης",
	hint,
}: {
	enabled?: boolean;
	sent?: boolean;
	/** when the form that owns the tick keeps its value (the draft save needs it) */
	checked?: boolean;
	onChange?: (checked: boolean) => void;
	className?: string;
	label?: string;
	hint?: string;
}) {
	// The tick is kept in state: after saving, React puts the fields that are not controlled
	// back to their first values, and the tick would jump back to "on". It follows the saved
	// value whenever that changes.
	const [own, setOwn] = useState(enabled);

	useEffect(() => setOwn(enabled), [enabled]);

	const checked = controlled ?? own;
	const setChecked = (value: boolean) => {
		setOwn(value);
		onChange?.(value);
	};

	if (sent) return null;

	return (
		<>
			<label className={className}>
				<input
					name="push_enabled"
					type="checkbox"
					checked={checked}
					onChange={(event) => setChecked(event.target.checked)}
				/>
				<span>{label}</span>
			</label>

			{hint && <small>{hint}</small>}
		</>
	);
}

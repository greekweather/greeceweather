"use client";

import { useState } from "react";

// The "…" of the admin pager: press it, type a page number, Enter.
export function PageJump({
	pages,
	pattern,
	token,
}: {
	pages: number;
	/** The address of a page, with `token` where the number goes. */
	pattern: string;
	token: number;
}) {
	const [editing, setEditing] = useState(false);
	const [value, setValue] = useState("");

	function close() {
		setEditing(false);
		setValue("");
	}

	if (!editing) {
		return (
			<button
				type="button"
				className="gap"
				aria-label="Μετάβαση σε σελίδα"
				title="Μετάβαση σε σελίδα"
				onClick={() => setEditing(true)}
			>
				…
			</button>
		);
	}

	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();

				const page = Math.min(pages, Math.max(1, Number.parseInt(value, 10)));

				if (Number.isFinite(page)) {
					window.location.assign(pattern.replace(String(token), String(page)));
				} else close();
			}}
		>
			<input
				ref={(input) => input?.focus()}
				className="page-jump"
				type="text"
				inputMode="numeric"
				enterKeyHint="go"
				aria-label={`Αριθμός σελίδας, 1 έως ${pages}`}
				placeholder={`1–${pages}`}
				maxLength={String(pages).length}
				value={value}
				onChange={(event) => setValue(event.target.value.replace(/\D/g, ""))}
				onKeyDown={(event) => {
					if (event.key === "Escape") close();
				}}
				onBlur={close}
			/>
		</form>
	);
}

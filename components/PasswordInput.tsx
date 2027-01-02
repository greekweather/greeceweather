"use client";

import { type InputHTMLAttributes, useState } from "react";

// A password field with an eye that shows and hides what was typed.
export function PasswordInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
	const [visible, setVisible] = useState(false);

	return (
		<div className="password-field">
			<input
				{...props}
				type={visible ? "text" : "password"}
				autoCapitalize="none"
				autoCorrect="off"
				spellCheck={false}
			/>

			<button
				type="button"
				className={`password-eye ${visible ? "visible" : ""}`}
				aria-label="Εμφάνιση κωδικού"
				aria-pressed={visible}
				aria-controls={props.id}
				onClick={() => setVisible((value) => !value)}
			>
				<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
					<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" />
					<circle className="password-pupil" cx="12" cy="12" r="3" />
					<line className="password-slash" x1="4" y1="4" x2="20" y2="20" />
				</svg>
			</button>
		</div>
	);
}

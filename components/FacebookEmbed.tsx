"use client";

import { useState } from "react";

// Nothing is requested from Meta until the visitor asks for the post: the iframe is only
// added to the page after the button is pressed.
export function FacebookEmbed({
	src,
	width,
	height,
}: {
	src: string;
	width: number;
	height: number;
}) {
	const [loaded, setLoaded] = useState(false);
	const original = new URL(src).searchParams.get("href") ?? "https://www.facebook.com";

	if (!loaded) {
		return (
			<div className="embed-consent">
				<p>
					Εδώ υπάρχει περιεχόμενο από το Facebook (Meta). Αν το εμφανίσεις, η Meta θα λάβει
					δεδομένα όπως τη διεύθυνση IP σου και μπορεί να χρησιμοποιήσει cookies.
				</p>

				<button type="button" className="button" onClick={() => setLoaded(true)}>
					Εμφάνιση από το Facebook
				</button>

				<p>
					<a href={original} target="_blank" rel="noopener noreferrer">
						Άνοιγμα στο Facebook
					</a>
				</p>
			</div>
		);
	}

	return (
		<iframe
			className="embed-frame"
			src={src}
			title="Ενσωματωμένο περιεχόμενο Facebook"
			width={width}
			height={height}
			style={{ maxWidth: "100%" }}
			allowFullScreen
			allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
			sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"
			referrerPolicy="origin-when-cross-origin"
		/>
	);
}

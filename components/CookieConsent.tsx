"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CONSENT_OPEN, GA_ID, readConsent, saveConsent } from "@/lib/consent";

type AnalyticsWindow = Window & {
	dataLayer?: unknown[];
	[key: `ga-disable-${string}`]: boolean | undefined;
};

function startAnalytics() {
	const target = window as unknown as AnalyticsWindow;

	target[`ga-disable-${GA_ID}`] = false;

	if (document.getElementById("ga-script")) return;

	const queue = target.dataLayer ?? [];
	target.dataLayer = queue;

	// gtag.js reads the `arguments` object itself, not an array
	function gtag(..._: unknown[]) {
		// biome-ignore lint/complexity/noArguments: required by gtag.js
		queue.push(arguments);
	}

	gtag("js", new Date());
	gtag("config", GA_ID, {
		allow_google_signals: false,
		allow_ad_personalization_signals: false,
	});

	const script = document.createElement("script");
	script.id = "ga-script";
	script.async = true;
	script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
	document.head.appendChild(script);
}

// Withdrawal: stop sending and remove the _ga cookies, on this host and its parent domains.
function stopAnalytics() {
	(window as unknown as AnalyticsWindow)[`ga-disable-${GA_ID}`] = true;

	const parts = window.location.hostname.split(".");
	const domains = ["", ...parts.map((_, index) => `.${parts.slice(index).join(".")}`)];

	for (const cookie of document.cookie.split(";")) {
		const name = cookie.split("=")[0].trim();

		if (!name.startsWith("_ga")) continue;

		for (const domain of domains) {
			// biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is not in every browser
			document.cookie = `${name}=; Max-Age=0; path=/${domain ? `; domain=${domain}` : ""}`;
		}
	}
}

// Asks before any statistics cookie is set. Google Analytics is not loaded at all until the
// visitor accepts, and never on the admin pages.
export function CookieConsent() {
	const pathname = usePathname();
	const hidden = pathname.startsWith("/admin") || pathname === "/pair";
	const [open, setOpen] = useState(false);

	useEffect(() => {
		if (!GA_ID || hidden) return;

		const answer = readConsent();

		if (answer === null) setOpen(true);
		else if (answer) startAnalytics();

		const reopen = () => setOpen(true);

		window.addEventListener(CONSENT_OPEN, reopen);

		return () => window.removeEventListener(CONSENT_OPEN, reopen);
	}, [hidden]);

	if (!GA_ID || hidden || !open) return null;

	function answer(accepted: boolean) {
		const wasAccepted = readConsent() === true;

		saveConsent(accepted);
		setOpen(false);

		if (accepted) startAnalytics();
		else {
			stopAnalytics();
			// the script already in the page goes away only with a new page
			if (wasAccepted) window.location.reload();
		}
	}

	return (
		<section className="consent" aria-labelledby="consent-title">
			<h2 id="consent-title">Cookies στατιστικών</h2>

			<p>
				Με την άδειά σου χρησιμοποιούμε το Google Analytics, για να δούμε ποιες σελίδες
				διαβάζονται. Χωρίς αυτήν δεν φορτώνει καθόλου και το site λειτουργεί κανονικά.{" "}
				<Link href="/privacy">Πολιτική απορρήτου</Link>
			</p>

			{/* the same button for both answers: refusing is as easy as accepting */}
			<div className="consent-actions">
				<button type="button" className="button" onClick={() => answer(false)}>
					Απόρριψη
				</button>
				<button type="button" className="button" onClick={() => answer(true)}>
					Αποδοχή
				</button>
			</div>
		</section>
	);
}

/** Footer button: change the answer at any time. */
export function CookieSettingsButton() {
	if (!GA_ID) return null;

	return (
		<div className="install-app">
			<button
				type="button"
				className="install-app-button"
				onClick={() => window.dispatchEvent(new Event(CONSENT_OPEN))}
			>
				Ρυθμίσεις cookies
			</button>
		</div>
	);
}

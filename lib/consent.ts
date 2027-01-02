// The visitor's answer about statistics cookies, kept in this browser. Remembering the answer
// is strictly necessary, so it needs no consent of its own.

export const GA_ID = /^G-[A-Z0-9]+$/.test(process.env.NEXT_PUBLIC_GA_ID ?? "")
	? (process.env.NEXT_PUBLIC_GA_ID as string)
	: "";

const KEY = "gw-consent";
// after a year the question is asked again
const VALID_MS = 365 * 24 * 60 * 60 * 1000;

export const CONSENT_ANSWERED = "gw-consent-answered";
export const CONSENT_OPEN = "gw-consent-open";

/** true / false: the answer. null: not asked yet (or the answer is too old). */
export function readConsent(): boolean | null {
	try {
		const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as {
			analytics?: unknown;
			at?: number;
		} | null;

		if (!saved || Date.now() - (saved.at ?? 0) > VALID_MS) return null;

		return saved.analytics === true;
	} catch {
		return null;
	}
}

export function saveConsent(analytics: boolean) {
	try {
		localStorage.setItem(KEY, JSON.stringify({ analytics, at: Date.now() }));
	} catch {}

	window.dispatchEvent(new Event(CONSENT_ANSWERED));
}

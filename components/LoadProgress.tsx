"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

// anything quicker than this needs no bar, which would only flash
const DELAY = 120;
// a navigation that never happens (cancelled, or the same page) must not leave the bar running
const GIVE_UP = 15_000;

// The requests a person is waiting for: saving something, and weather data. Background ones
// (autosave, admin status) stay quiet.
function isWaitedFor(input: RequestInfo | URL, init?: RequestInit) {
	const url = input instanceof Request ? input.url : String(input);
	const path = new URL(url, window.location.href).pathname;

	return path.startsWith("/api/weather/") || new Headers(init?.headers).has("next-action");
}

/**
 * A thin bar at the top of the screen from the moment something is tapped until it arrives,
 * and a soft fade when the next page shows.
 */
export function LoadProgress() {
	const pathname = usePathname();
	const search = useSearchParams().toString();
	const [requests, setRequests] = useState(0);
	const [navigating, setNavigating] = useState(false);
	const [shown, setShown] = useState<"" | "loading" | "done">("");
	const timeout = useRef(0);
	const previous = useRef(pathname);
	const busy = requests > 0 || navigating;

	const arrived = useCallback(() => {
		window.clearTimeout(timeout.current);
		setNavigating(false);
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: the address changing is the signal
	useEffect(() => {
		arrived();

		if (previous.current === pathname) return;
		previous.current = pathname;

		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

		// opacity only: a transform would move everything that is fixed to the screen
		document
			.getElementById("content")
			?.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
	}, [pathname, search, arrived]);

	useEffect(() => {
		function onClick(event: MouseEvent) {
			if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
				return;
			}

			const link = (event.target as Element | null)?.closest?.("a[href]");

			if (!(link instanceof HTMLAnchorElement)) return;
			if (link.target === "_blank" || link.hasAttribute("download")) return;

			const next = new URL(link.href, window.location.href);

			if (next.origin !== window.location.origin) return;
			// the same page, or only a jump within it
			if (next.pathname + next.search === window.location.pathname + window.location.search) {
				return;
			}
			// files and feeds are not pages
			if (next.pathname.startsWith("/api/") || /\.[a-z0-9]+$/i.test(next.pathname)) return;

			window.clearTimeout(timeout.current);
			timeout.current = window.setTimeout(() => setNavigating(false), GIVE_UP);
			setNavigating(true);
		}

		const original = window.fetch;

		window.fetch = async (input, init) => {
			if (!isWaitedFor(input, init)) return original(input, init);

			setRequests((count) => count + 1);

			try {
				return await original(input, init);
			} finally {
				setRequests((count) => Math.max(0, count - 1));
			}
		};

		// capture: links handled by Next.js stop the event before it bubbles up here
		document.addEventListener("click", onClick, true);

		return () => {
			window.fetch = original;
			document.removeEventListener("click", onClick, true);
		};
	}, []);

	useEffect(() => {
		if (busy) {
			const timer = window.setTimeout(() => setShown("loading"), DELAY);

			return () => window.clearTimeout(timer);
		}

		setShown((current) => (current === "loading" ? "done" : current));
		const timer = window.setTimeout(() => setShown(""), 400);

		return () => window.clearTimeout(timer);
	}, [busy]);

	if (!shown) return null;

	return <div className={`load-progress is-${shown}`} aria-hidden="true" />;
}

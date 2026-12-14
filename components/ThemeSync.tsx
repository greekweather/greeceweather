"use client";

import { useEffect } from "react";

// The theme is a data-theme attribute that a script sets on <html> before the page is drawn.
// If React ever has to draw the whole page again from scratch (it does so after an error while
// it attaches to the HTML it got, which can happen on a 404 page) it clears the attributes of
// <html>, and the page turned light and stayed light. This puts the saved theme back every time
// that attribute is missing, and when the page comes back from the browser's cache.
function wanted(): "light" | "dark" {
	try {
		const stored = localStorage.getItem("theme");

		if (stored === "light" || stored === "dark") return stored;
	} catch {}

	return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function ThemeSync() {
	useEffect(() => {
		const root = document.documentElement;

		const apply = () => {
			if (root.dataset.theme !== "light" && root.dataset.theme !== "dark") {
				root.dataset.theme = wanted();
			}
		};

		// another tab changed the theme
		const onStorage = (event: StorageEvent) => {
			if (event.key === "theme" && (event.newValue === "light" || event.newValue === "dark")) {
				root.dataset.theme = event.newValue;
			}
		};

		apply();

		const observer = new MutationObserver(apply);

		observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
		window.addEventListener("pageshow", apply);
		window.addEventListener("storage", onStorage);

		return () => {
			observer.disconnect();
			window.removeEventListener("pageshow", apply);
			window.removeEventListener("storage", onStorage);
		};
	}, []);

	return null;
}

// The address of an image in the library, with a version in it: "…/snowy.webp?v=1764000000000".
//
// Supabase keeps every file at its address in the cache for a year, and browsers do the same.
// When an image is deleted and another one later gets that name (a rename, a new upload), the old
// picture would keep showing at the address. The version is the time the file was created, so a
// different file never has the same address as one that was deleted.

const VERSION = /\?v=\d+$/;

/** The address without its version: what the files in the library are known by. */
export function stripVersion(url: string): string {
	return url.replace(VERSION, "");
}

/** The address with the version of the file made at `created` (a date, or milliseconds). */
export function withVersion(url: string, created: string | number | null | undefined): string {
	const stamp = typeof created === "string" ? Date.parse(created) : created;

	return stamp && Number.isFinite(stamp) ? `${stripVersion(url)}?v=${Math.round(stamp)}` : url;
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Matches an address in a text, with or without its version. */
export function imageUrlPattern(url: string): RegExp {
	return new RegExp(`${escapeRegex(stripVersion(url))}(?:\\?v=\\d+)?`, "g");
}

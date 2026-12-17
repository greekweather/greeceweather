import { log, safeError } from "@/lib/log";

// The coastlines and borders under the map: the 1:110 million world map of Natural Earth, as
// TopoJSON (the world-atlas package). It is taken from the CDN here, on the server, and kept for
// a month, so the page asks only this site (and no other address has to be allowed).
const SOURCE = "https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json";

export async function GET() {
	try {
		const response = await fetch(SOURCE, { next: { revalidate: 60 * 60 * 24 * 30 } });

		if (!response.ok) throw new Error(`The map answered ${response.status}`);

		return new Response(await response.text(), {
			headers: {
				"Content-Type": "application/json",
				"Cache-Control": "public, s-maxage=2592000, stale-while-revalidate=7776000",
			},
		});
	} catch (error) {
		log.error("weather.borders.failed", { error: safeError(error) });

		return Response.json(
			{ error: "Borders are not available" },
			{ status: 502, headers: { "Cache-Control": "no-store" } },
		);
	}
}

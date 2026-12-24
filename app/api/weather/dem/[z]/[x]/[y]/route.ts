import { log, safeError } from "@/lib/log";
import { DEM_TILES, DEM_ZOOM } from "@/lib/snow-map";

// The terrain under the snow map: Terrarium elevation tiles (open data on AWS: Mapzen terrain
// tiles from SRTM, EU-DEM and others). They are taken here, on the server, and kept for a year,
// so the page asks only this site. Only the tiles that cover Greece are served.
const SOURCE = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";

export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ z: string; x: string; y: string }> },
) {
	const { z, x, y } = await params;
	const zoom = Number(z);
	const tx = Number(x);
	const ty = Number(y);

	if (
		zoom !== DEM_ZOOM ||
		!Number.isInteger(tx) ||
		!Number.isInteger(ty) ||
		tx < DEM_TILES.x[0] ||
		tx > DEM_TILES.x[1] ||
		ty < DEM_TILES.y[0] ||
		ty > DEM_TILES.y[1]
	) {
		return Response.json({ error: "Not found" }, { status: 404 });
	}

	try {
		const response = await fetch(`${SOURCE}/${zoom}/${tx}/${ty}.png`, {
			next: { revalidate: 60 * 60 * 24 * 365 },
		});

		if (!response.ok) throw new Error(`The tile answered ${response.status}`);

		return new Response(await response.arrayBuffer(), {
			headers: {
				"Content-Type": "image/png",
				"Cache-Control":
					"public, s-maxage=31536000, max-age=86400, stale-while-revalidate=31536000",
			},
		});
	} catch (error) {
		log.error("weather.dem.failed", { tile: `${zoom}/${tx}/${ty}`, error: safeError(error) });

		return Response.json(
			{ error: "Tile not available" },
			{ status: 502, headers: { "Cache-Control": "no-store" } },
		);
	}
}

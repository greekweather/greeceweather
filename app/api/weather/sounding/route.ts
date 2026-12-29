import { type PointForecast, soundingUrl, toSounding } from "@/lib/point-sounding";
import { createThrottle, throttleKey } from "@/lib/request-guard";

// every new point is a new call to Open-Meteo, whose daily quota the other tools share
const throttled = createThrottle(30);

export async function GET(request: Request) {
	if (throttled(throttleKey(request))) {
		return Response.json({ error: "Πολλά αιτήματα. Δοκίμασε σε λίγο." }, { status: 429 });
	}

	const query = new URL(request.url).searchParams;
	const [lat, lon, time] = ["lat", "lon", "time"].map((key) =>
		Number(query.get(key) ?? Number.NaN),
	);

	// only the area of the map, so the route cannot be used for anything else
	if (!(lat >= 33 && lat <= 43 && lon >= 18 && lon <= 31 && Number.isFinite(time))) {
		return Response.json({ error: "Μη έγκυρο σημείο." }, { status: 400 });
	}

	try {
		const response = await fetch(soundingUrl(lat, lon), {
			next: { revalidate: 3600 },
			signal: AbortSignal.timeout(20_000),
		});
		if (!response.ok) throw new Error(String(response.status));

		return Response.json(toSounding((await response.json()) as PointForecast, time));
	} catch {
		return Response.json({ error: "Δεν φορτώθηκε η πρόγνωση. Δοκίμασε ξανά." }, { status: 502 });
	}
}

import { NextResponse } from "next/server";
import { log, requestFields, safeError } from "@/lib/log";
import { createThrottle, throttleKey } from "@/lib/request-guard";
import type { SnowMapData } from "@/lib/snow-map";
import { buildSnowData } from "@/lib/snow-source";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Six hours: the model is run four times a day and the answer only changes with a new run. It is
// kept by the CDN for as long (and a day longer if the source is down), so the source is asked a
// few times a day, not once per visitor.
const FRESH_MS = 6 * 60 * 60 * 1000;
const throttled = createThrottle(60);

let kept: { at: number; data: SnowMapData } | null = null;
let loading: Promise<SnowMapData> | null = null;

async function load(): Promise<SnowMapData> {
	loading ??= buildSnowData().finally(() => {
		loading = null;
	});

	const data = await loading;

	kept = { at: Date.now(), data };

	return data;
}

const CACHE = "public, s-maxage=21600, stale-while-revalidate=43200, stale-if-error=86400";

export async function GET(request: Request) {
	if (throttled(throttleKey(request))) {
		return NextResponse.json({ error: "Too many requests" }, { status: 429 });
	}

	try {
		const data = kept && Date.now() - kept.at < FRESH_MS ? kept.data : await load();

		return NextResponse.json(data, { headers: { "Cache-Control": CACHE } });
	} catch (error) {
		log.error("weather.snow.failed", { ...requestFields(request), error: safeError(error) });

		// older data is better than none
		if (kept)
			return NextResponse.json(kept.data, {
				headers: { "Cache-Control": "public, s-maxage=300" },
			});

		return NextResponse.json(
			{ error: "Weather data is not available" },
			{ status: 502, headers: { "Cache-Control": "no-store" } },
		);
	}
}

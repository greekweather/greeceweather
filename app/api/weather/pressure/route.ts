import { NextResponse } from "next/server";
import { log, requestFields, safeError } from "@/lib/log";
import type { PressureData } from "@/lib/pressure-grid";
import { buildPressureData } from "@/lib/pressure-source";
import { createThrottle, throttleKey } from "@/lib/request-guard";

export const dynamic = "force-dynamic";

// asking for the whole grid takes a few requests, with pauses between them
export const maxDuration = 60;

// Three hours: the model is run four times a day. The answer is also kept by the CDN for that
// long (and a day longer if the source is down), so the source is asked a few times a day, not
// once per visitor.
const FRESH_MS = 3 * 60 * 60 * 1000;
const throttled = createThrottle(60);

let kept: { at: number; data: PressureData } | null = null;
let loading: Promise<PressureData> | null = null;

async function load(): Promise<PressureData> {
	loading ??= buildPressureData().finally(() => {
		loading = null;
	});

	const data = await loading;

	kept = { at: Date.now(), data };

	return data;
}

const CACHE = "public, s-maxage=10800, stale-while-revalidate=43200, stale-if-error=86400";

export async function GET(request: Request) {
	if (throttled(throttleKey(request))) {
		return NextResponse.json({ error: "Too many requests" }, { status: 429 });
	}

	try {
		const data = kept && Date.now() - kept.at < FRESH_MS ? kept.data : await load();

		return NextResponse.json(data, { headers: { "Cache-Control": CACHE } });
	} catch (error) {
		log.error("weather.pressure.failed", { ...requestFields(request), error: safeError(error) });

		// older data is better than none
		if (kept) {
			return NextResponse.json(kept.data, {
				headers: { "Cache-Control": "public, s-maxage=300" },
			});
		}

		return NextResponse.json(
			{ error: "Weather data is not available" },
			{ status: 502, headers: { "Cache-Control": "no-store" } },
		);
	}
}

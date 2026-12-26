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

type Slot = {
	kept: { at: number; data: PressureData } | null;
	loading: Promise<PressureData> | null;
};
const slots: Record<
	| "msl"
	| "t850"
	| "z500"
	| "zero"
	| "rain"
	| "dust"
	| "gust"
	| "jet"
	| "waves"
	| "ptype"
	| "sfc"
	| "l850"
	| "l500"
	| "l250",
	Slot
> = {
	msl: { kept: null, loading: null },
	t850: { kept: null, loading: null },
	z500: { kept: null, loading: null },
	zero: { kept: null, loading: null },
	rain: { kept: null, loading: null },
	dust: { kept: null, loading: null },
	gust: { kept: null, loading: null },
	jet: { kept: null, loading: null },
	waves: { kept: null, loading: null },
	ptype: { kept: null, loading: null },
	sfc: { kept: null, loading: null },
	l850: { kept: null, loading: null },
	l500: { kept: null, loading: null },
	l250: { kept: null, loading: null },
};

async function load(
	name:
		| "msl"
		| "t850"
		| "z500"
		| "zero"
		| "rain"
		| "dust"
		| "gust"
		| "jet"
		| "waves"
		| "ptype"
		| "sfc"
		| "l850"
		| "l500"
		| "l250",
): Promise<PressureData> {
	const slot = slots[name];
	slot.loading ??= buildPressureData(fetch, Date.now(), 400, name).finally(() => {
		slot.loading = null;
	});

	const data = await slot.loading;

	slot.kept = { at: Date.now(), data };

	return data;
}

const CACHE = "public, s-maxage=10800, stale-while-revalidate=43200, stale-if-error=86400";

export async function GET(request: Request) {
	if (throttled(throttleKey(request))) {
		return NextResponse.json({ error: "Too many requests" }, { status: 429 });
	}

	const asked = new URL(request.url).searchParams.get("var");
	const name =
		asked === "t850" ||
		asked === "z500" ||
		asked === "zero" ||
		asked === "rain" ||
		asked === "dust" ||
		asked === "gust" ||
		asked === "jet" ||
		asked === "waves" ||
		asked === "ptype" ||
		asked === "sfc" ||
		asked === "l850" ||
		asked === "l500" ||
		asked === "l250"
			? asked
			: "msl";
	const { kept } = slots[name];

	try {
		const data = kept && Date.now() - kept.at < FRESH_MS ? kept.data : await load(name);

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

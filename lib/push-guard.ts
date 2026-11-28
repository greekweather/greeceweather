import { NextResponse } from "next/server";
import { hostOf, log, requestFields } from "@/lib/log";
import { isSameOrigin, throttleKey } from "@/lib/request-guard";

/**
 * The checks every notification route starts with: JSON only, the request must come from the
 * site itself, and not too many from one address. Every refusal says WHY, in the answer (for
 * the screen of the phone) and in the log (for Vercel). Returns the refusal, or null to go on.
 */
export function guardPushRequest(
	request: Request,
	event: string,
	throttled?: (key: string) => boolean,
): NextResponse | null {
	if (request.headers.get("content-type")?.startsWith("application/json") !== true) {
		log.warn(`${event}.bad_content_type`, requestFields(request));

		return NextResponse.json(
			{ error: "Unsupported media type", reason: "bad-content-type" },
			{ status: 415 },
		);
	}

	if (!isSameOrigin(request)) {
		log.warn(`${event}.cross_origin`, {
			...requestFields(request),
			origin: hostOf(request.headers.get("origin")),
		});

		return NextResponse.json({ error: "Forbidden", reason: "cross-origin" }, { status: 403 });
	}

	if (throttled?.(throttleKey(request))) {
		log.warn(`${event}.throttled`, requestFields(request));

		return NextResponse.json({ error: "Too many requests", reason: "throttled" }, { status: 429 });
	}

	return null;
}

/** What is useful to know about a refused subscription, without logging the address itself. */
export function describeEndpoint(body: unknown) {
	const endpoint =
		typeof body === "object" && body !== null && "endpoint" in body
			? (body as { endpoint?: unknown }).endpoint
			: undefined;

	return typeof endpoint === "string"
		? { pushService: hostOf(endpoint), endpointLength: endpoint.length }
		: { pushService: undefined, endpointLength: undefined };
}

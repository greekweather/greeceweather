import { NextResponse } from "next/server";
import { z } from "zod";
import { hostOf, log, requestFields, safeError } from "@/lib/log";
import { describeEndpoint, guardPushRequest } from "@/lib/push-guard";
import { createThrottle } from "@/lib/request-guard";
import { createServiceClient } from "@/lib/supabase/service";
import { isPushEndpoint, MAX_ENDPOINT_LENGTH } from "@/lib/webpush";

export const dynamic = "force-dynamic";

const schema = z.object({
	endpoint: z.string().max(MAX_ENDPOINT_LENGTH).refine(isPushEndpoint),
});

const throttled = createThrottle(60);

// The phone turned notifications off: forget its subscription.
export async function POST(request: Request) {
	const refusal = guardPushRequest(request, "push.unsubscribe", throttled);

	if (refusal) return refusal;

	const body = await request.json().catch(() => null);
	const parsed = schema.safeParse(body);

	if (!parsed.success) {
		log.warn("push.unsubscribe.invalid", { ...requestFields(request), ...describeEndpoint(body) });

		return NextResponse.json(
			{ error: "Invalid subscription", reason: "invalid" },
			{ status: 400 },
		);
	}

	try {
		const { error } = await createServiceClient()
			.from("push_subscriptions")
			.delete()
			.eq("endpoint", parsed.data.endpoint);

		if (error) throw error;
	} catch (error) {
		log.error("push.unsubscribe.failed", { ...requestFields(request), error: safeError(error) });

		return NextResponse.json({ error: "Server misconfigured" }, { status: 500 });
	}

	log.info("push.unsubscribe", {
		...requestFields(request),
		pushService: hostOf(parsed.data.endpoint),
	});

	return NextResponse.json({ ok: true });
}

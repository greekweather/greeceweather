import { NextResponse } from "next/server";
import { z } from "zod";
import { hostOf, log, requestFields, safeError } from "@/lib/log";
import { describeEndpoint, guardPushRequest } from "@/lib/push-guard";
import { PUSH_TOPICS, parseTopics } from "@/lib/push-topics";
import { createThrottle } from "@/lib/request-guard";
import { createServiceClient } from "@/lib/supabase/service";
import { isPushEndpoint, MAX_ENDPOINT_LENGTH } from "@/lib/webpush";

export const dynamic = "force-dynamic";

const schema = z.object({
	endpoint: z.string().max(MAX_ENDPOINT_LENGTH).refine(isPushEndpoint),
	topics: z.array(z.enum(PUSH_TOPICS)).max(PUSH_TOPICS.length),
});

const throttled = createThrottle(60);

// "Which notifications do I want?": changes the topics of ONE phone that is already saved.
export async function POST(request: Request) {
	const refusal = guardPushRequest(request, "push.preferences", throttled);

	if (refusal) return refusal;

	const body = await request.json().catch(() => null);
	const parsed = schema.safeParse(body);

	if (!parsed.success) {
		log.warn("push.preferences.invalid", {
			...requestFields(request),
			...describeEndpoint(body),
		});

		return NextResponse.json({ error: "Invalid request", reason: "invalid" }, { status: 400 });
	}

	const topics = parseTopics(parsed.data.topics);

	try {
		const { data, error } = await createServiceClient()
			.from("push_subscriptions")
			.update({ topics } as Record<never, never>)
			.eq("endpoint", parsed.data.endpoint)
			.select("endpoint");

		if (error) throw error;

		if (!data || data.length === 0) {
			// not saved on the server: the phone has to subscribe again
			return NextResponse.json(
				{ error: "Unknown subscription", reason: "unknown" },
				{ status: 404 },
			);
		}
	} catch (error) {
		log.error("push.preferences.failed", { ...requestFields(request), error: safeError(error) });

		return NextResponse.json({ error: "Could not save" }, { status: 500 });
	}

	log.info("push.preferences.saved", {
		...requestFields(request),
		pushService: hostOf(parsed.data.endpoint),
		topics,
	});

	return NextResponse.json({ ok: true, topics });
}

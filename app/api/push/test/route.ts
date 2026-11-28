import { NextResponse } from "next/server";
import { z } from "zod";
import { hostOf, log, requestFields, safeError } from "@/lib/log";
import { describeEndpoint, guardPushRequest } from "@/lib/push-guard";
import { createThrottle } from "@/lib/request-guard";
import { createServiceClient } from "@/lib/supabase/service";
import { isPushEndpoint, MAX_ENDPOINT_LENGTH, sendPush, vapidKeys } from "@/lib/webpush";

export const dynamic = "force-dynamic";

const schema = z.object({
	endpoint: z.string().max(MAX_ENDPOINT_LENGTH).refine(isPushEndpoint),
});

// 3 tests per minute per address: it is a button for the visitor, not a way to send messages.
const throttled = createThrottle(3);

// "Send me a test": sends one fixed message to ONE already-registered device, so a visitor can
// see that notifications really arrive. Only subscriptions saved in the database are used and
// the text cannot be chosen by the caller.
export async function POST(request: Request) {
	const refusal = guardPushRequest(request, "push.test", throttled);

	if (refusal) return refusal;

	const body = await request.json().catch(() => null);
	const parsed = schema.safeParse(body);

	if (!parsed.success) {
		log.warn("push.test.invalid", { ...requestFields(request), ...describeEndpoint(body) });

		return NextResponse.json(
			{ error: "Invalid subscription", reason: "invalid" },
			{ status: 400 },
		);
	}

	if (!vapidKeys()) {
		log.critical("push.test.no_vapid_keys", requestFields(request));

		return NextResponse.json({ error: "no-keys" }, { status: 503 });
	}

	try {
		const supabase = createServiceClient();
		const { data } = await supabase
			.from("push_subscriptions")
			.select("endpoint,p256dh,auth")
			.eq("endpoint", parsed.data.endpoint)
			.maybeSingle();

		// not saved on the server: as far as the site is concerned this device is gone
		if (!data) return NextResponse.json({ result: "gone" });

		const result = await sendPush(
			data,
			{
				title: "Δοκιμή ειδοποιήσεων",
				body: "Όλα καλά! Θα λαμβάνεις ειδοποίηση για νέους χάρτες και έκτακτα δελτία.",
				url: "/outlooks",
				tag: "push-test",
			},
			{ urgent: false },
		);

		if (result === "gone") {
			await supabase.from("push_subscriptions").delete().eq("endpoint", data.endpoint);
		}

		log.info("push.test.sent", {
			...requestFields(request),
			pushService: hostOf(data.endpoint),
			result,
		});

		return NextResponse.json({ result });
	} catch (error) {
		log.error("push.test.failed", { ...requestFields(request), error: safeError(error) });

		return NextResponse.json({ error: "Server misconfigured" }, { status: 500 });
	}
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { hostOf, log, requestFields, safeError } from "@/lib/log";
import { describeEndpoint, guardPushRequest } from "@/lib/push-guard";
import { PUSH_TOPICS, parseTopics } from "@/lib/push-topics";
import { createThrottle } from "@/lib/request-guard";
import { createServiceClient } from "@/lib/supabase/service";
import { isPushEndpoint, MAX_ENDPOINT_LENGTH } from "@/lib/webpush";

export const dynamic = "force-dynamic";

const byteLength = (value: string) => Buffer.from(value, "base64url").length;

const schema = z.object({
	endpoint: z.string().max(MAX_ENDPOINT_LENGTH).refine(isPushEndpoint),
	keys: z.object({
		p256dh: z
			.string()
			.max(120)
			.refine((value) => byteLength(value) === 65),
		auth: z
			.string()
			.max(60)
			.refine((value) => byteLength(value) === 16),
	}),
	// what the phone wants to hear about; left out, a new phone gets everything and an
	// existing one keeps its choice
	topics: z.array(z.enum(PUSH_TOPICS)).max(PUSH_TOPICS.length).optional(),
	// the address the browser just replaced: its choice of topics moves to the new one
	replaces: z.string().max(MAX_ENDPOINT_LENGTH).refine(isPushEndpoint).optional(),
});

// 120 a minute per address: every open page checks in now and then, and many phones share one
// address on a mobile network.
const throttled = createThrottle(120);

// A phone that turned notifications on sends its subscription here. Anyone can subscribe
// (it is a public site), so the address must be a real browser push service and the keys
// must have the right size; nothing else is stored.
export async function POST(request: Request) {
	const refusal = guardPushRequest(request, "push.subscribe", throttled);

	if (refusal) return refusal;

	const body = await request.json().catch(() => null);
	const parsed = schema.safeParse(body);

	if (!parsed.success) {
		const fields = parsed.error.issues.map((issue) => issue.path.join("."));

		log.warn("push.subscribe.invalid", {
			...requestFields(request),
			...describeEndpoint(body),
			fields,
		});

		return NextResponse.json(
			{ error: "Invalid subscription", reason: "invalid", fields },
			{ status: 400 },
		);
	}

	let supabase: ReturnType<typeof createServiceClient>;

	try {
		supabase = createServiceClient();
	} catch (error) {
		log.fatal("push.subscribe.misconfigured", {
			...requestFields(request),
			error: safeError(error),
		});

		return NextResponse.json(
			{ error: "Server misconfigured", reason: "no-service-key" },
			{ status: 500 },
		);
	}

	const { data: existing } = await supabase
		.from("push_subscriptions")
		.select("endpoint")
		.eq("endpoint", parsed.data.endpoint)
		.maybeSingle();

	const row = {
		endpoint: parsed.data.endpoint,
		p256dh: parsed.data.keys.p256dh,
		auth: parsed.data.keys.auth,
		user_agent: (request.headers.get("user-agent") ?? "").slice(0, 200),
	};
	let topics = parsed.data.topics ? parseTopics(parsed.data.topics) : null;
	const replaces =
		parsed.data.replaces !== parsed.data.endpoint ? parsed.data.replaces : undefined;

	if (replaces && !topics) {
		const { data: old } = await supabase
			.from("push_subscriptions")
			.select("topics")
			.eq("endpoint", replaces)
			.maybeSingle();
		const kept = (old as { topics?: unknown } | null)?.topics;

		if (kept) topics = parseTopics(kept);
	}
	// the table type does not know the new column yet, so the row is typed as the old shape
	const withTopics = (topics ? { ...row, topics } : row) as typeof row;

	let { error } = await supabase
		.from("push_subscriptions")
		.upsert(withTopics, { onConflict: "endpoint" });

	// the topics column does not exist yet (supabase/changes-2026-11-16.sql not run): save the
	// phone anyway, it will simply receive everything
	if (error && topics && (error.code === "42703" || error.code === "PGRST204")) {
		log.warn("push.subscribe.topics_unavailable", requestFields(request));

		({ error } = await supabase
			.from("push_subscriptions")
			.upsert(row, { onConflict: "endpoint" }));
	}

	if (error) {
		log.error("push.subscribe.save_failed", {
			...requestFields(request),
			pushService: hostOf(parsed.data.endpoint),
			error: safeError(error),
		});

		// 42P01 / PGRST205: the table does not exist (the SQL was not run)
		const missingTable = error.code === "42P01" || error.code === "PGRST205";

		return NextResponse.json(
			{ error: "Could not save", reason: missingTable ? "table-missing" : "save-failed" },
			{ status: 500 },
		);
	}

	if (replaces) await supabase.from("push_subscriptions").delete().eq("endpoint", replaces);

	// "saved" is a NEW subscription; a phone checking in again is only a debug line
	log[existing ? "debug" : "info"](
		existing ? "push.subscribe.refreshed" : "push.subscribe.saved",
		{
			...requestFields(request),
			pushService: hostOf(parsed.data.endpoint),
			topics: topics ?? undefined,
		},
	);

	return NextResponse.json({ ok: true });
}

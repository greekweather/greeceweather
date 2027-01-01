import { NextResponse } from "next/server";
import { z } from "zod";
import { describeImage } from "@/lib/alt-text";
import { isAdminSession } from "@/lib/auth";
import { log, safeError } from "@/lib/log";
import { isSameOrigin } from "@/lib/request-guard";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const headers = { "Cache-Control": "private, no-store" };
const bodySchema = z.object({ url: z.string().min(1).max(2000) });

// A Greek description of one article image, for its alt text. Admin only: every call uses up the
// free daily allowance.
export async function POST(request: Request) {
	if (!isSameOrigin(request)) {
		return NextResponse.json({ error: "forbidden" }, { status: 403, headers });
	}

	if (!(await isAdminSession())) {
		return NextResponse.json({ error: "unauthorized" }, { status: 401, headers });
	}

	const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;

	if (!account || !token) {
		return NextResponse.json({ error: "no key" }, { status: 503, headers });
	}

	let url: URL;

	try {
		const body = bodySchema.parse(await request.json());

		url = new URL(body.url, process.env.NEXT_PUBLIC_SITE_URL || request.url);
	} catch {
		return NextResponse.json({ error: "invalid" }, { status: 400, headers });
	}

	if (url.protocol !== "https:") {
		return NextResponse.json({ error: "invalid" }, { status: 400, headers });
	}

	try {
		return NextResponse.json(
			{ alt: await describeImage(url.href, { account, token }) },
			{ headers },
		);
	} catch (error) {
		log.error("alt_text.failed", { error: safeError(error) });

		return NextResponse.json({ error: "failed" }, { status: 502, headers });
	}
}

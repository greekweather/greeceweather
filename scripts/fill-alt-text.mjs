// Gives every image of every article a Greek alt text where one is missing.
// Without APPLY=true it only lists what it would write (the descriptions are still paid for).
// Needs SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and ANTHROPIC_API_KEY.
import { applyAlts, describeImage, imagesNeedingAlt, needsAlt } from "../lib/alt-text.ts";

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: key, ANTHROPIC_API_KEY: apiKey } = process.env;
if (!SUPABASE_URL || !key || !apiKey) {
	throw new Error("SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY or ANTHROPIC_API_KEY is missing");
}

const SITE = process.env.SITE_URL || "https://www.greeceweather.gr";
const apply = process.env.APPLY === "true";

async function request(path, init = {}) {
	const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
		...init,
		headers: {
			apikey: key,
			Authorization: `Bearer ${key}`,
			"Content-Type": "application/json",
			Prefer: "return=minimal",
		},
	});
	if (!response.ok) throw new Error(`Supabase ${response.status}: ${await response.text()}`);
	return response;
}

const known = new Map();
let failed = 0;

async function describe(url) {
	if (!known.has(url)) {
		try {
			known.set(url, await describeImage(new URL(url, SITE).href, apiKey));
			console.log(`${url}\n  -> ${known.get(url)}`);
		} catch (error) {
			failed++;
			known.set(url, "");
			console.log(`${url}\n  FAILED: ${error.message}`);
		}
	}
	return known.get(url);
}

let changed = 0;

for (let from = 0; ; from += 500) {
	const posts = await (
		await request(
			`posts?select=id,slug,content,image_url,image_alt&order=id&offset=${from}&limit=500`,
		)
	).json();

	for (const post of posts) {
		const update = {};
		const alts = {};

		for (const url of imagesNeedingAlt(post.content ?? "")) alts[url] = await describe(url);

		const content = applyAlts(post.content ?? "", alts);
		if (content !== (post.content ?? "")) update.content = content;

		if (post.image_url && needsAlt(post.image_alt ?? "", post.image_url)) {
			const alt = await describe(post.image_url);
			if (alt) update.image_alt = alt;
		}

		if (!Object.keys(update).length) continue;
		changed++;
		if (apply) {
			await request(`posts?id=eq.${post.id}`, { method: "PATCH", body: JSON.stringify(update) });
		}
	}

	if (posts.length < 500) break;
}

console.log(`${apply ? "updated" : "would update"} ${changed} articles, ${failed} images failed`);

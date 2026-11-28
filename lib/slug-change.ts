import { log, safeError } from "@/lib/log";
import { SITE_URL } from "@/lib/site";
import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");

const HOST = (() => {
	try {
		return new URL(SITE_URL).hostname.replace(/^www\./, "");
	} catch {
		return "";
	}
})();

/**
 * Points every link to an article at its new slug: "/posts/old", with or without the address of
 * this site in front of it (with or without "www"). Nothing else is touched: a link to another
 * site, or to a slug that only STARTS with the old one ("old-news"), is left exactly as it is.
 */
export function replacePostPath(text: string, oldSlug: string, newSlug: string): string {
	const site = HOST ? `https?://(?:www\\.)?${escapeRegex(HOST)}` : "(?!)";
	const pattern = new RegExp(
		`(${site}|(?<![A-Za-z0-9_./:-]))/posts/${escapeRegex(oldSlug)}(?=$|[)\\s"'#?/<>\\]])`,
		"g",
	);

	return text.replace(pattern, (_match, prefix: string) => `${prefix}/posts/${newSlug}`);
}

/**
 * After an article's slug changed: the old address becomes a redirect to the article, and the
 * links to the old address in the banners and in other articles are updated. Best effort: a
 * failure is logged and never undoes the save.
 */
export async function followSlugChange(
	supabase: Client,
	postId: string,
	oldSlug: string,
	newSlug: string,
): Promise<{ slugs: string[] }> {
	const changedSlugs: string[] = [];

	try {
		// taking an old slug back: it must not redirect away from the article that uses it again
		await supabase.from("post_slug_redirects").delete().eq("old_slug", newSlug);

		// the placeholder slug of a draft was never an address anyone could have
		if (!oldSlug.startsWith("draft-")) {
			const { error: redirectError } = await supabase
				.from("post_slug_redirects")
				.upsert({ old_slug: oldSlug, post_id: postId }, { onConflict: "old_slug" });

			if (redirectError) {
				// 42P01 / PGRST205: the table does not exist yet (the SQL was not run)
				log.warn("slug.redirect_failed", { error: safeError(redirectError) });
			}
		}

		const like = `%/posts/${escapeLike(oldSlug)}%`;

		const { data: banners } = await supabase
			.from("weather_banner")
			.select("id,emergency_url,update_url")
			.or(`emergency_url.ilike.${like},update_url.ilike.${like}`);

		for (const banner of banners ?? []) {
			const emergency = banner.emergency_url
				? replacePostPath(banner.emergency_url, oldSlug, newSlug)
				: banner.emergency_url;
			const update = banner.update_url
				? replacePostPath(banner.update_url, oldSlug, newSlug)
				: banner.update_url;

			if (emergency === banner.emergency_url && update === banner.update_url) continue;

			await supabase
				.from("weather_banner")
				.update({ emergency_url: emergency, update_url: update })
				.eq("id", banner.id);
		}

		const { data: others } = await supabase
			.from("posts")
			.select("id,slug,content")
			.neq("id", postId)
			.ilike("content", like);

		for (const other of others ?? []) {
			const content = replacePostPath(other.content ?? "", oldSlug, newSlug);

			if (content === other.content) continue;

			const { error } = await supabase.from("posts").update({ content }).eq("id", other.id);

			if (!error) changedSlugs.push(other.slug);
		}

		log.info("slug.changed", {
			postId,
			banners: banners?.length ?? 0,
			articles: changedSlugs.length,
		});
	} catch (error) {
		log.error("slug.follow_failed", { postId, error: safeError(error) });
	}

	return { slugs: changedSlugs };
}

import type { SupabaseClient } from "@supabase/supabase-js";

// rows that only link two things: one whose other end no longer exists can be left out
const LINK_TABLES = ["post_tags", "banner_forecast_posts", "post_slug_redirects"];

/**
 * Writes backed up rows. A link to something that has since been deleted is skipped instead of
 * stopping the whole restore half way. Returns the error that does stop it, or null.
 */
export async function restoreRows(
	supabase: SupabaseClient,
	table: string,
	rows: Record<string, unknown>[],
	ignoreDuplicates: boolean,
) {
	const { error } = await supabase.from(table).upsert(rows, { ignoreDuplicates });

	// 23503: the row points at something that is not there
	if (error?.code !== "23503" || !LINK_TABLES.includes(table)) return error;

	for (const row of rows) {
		const result = await supabase.from(table).upsert([row], { ignoreDuplicates });

		if (result.error && result.error.code !== "23503") return result.error;
	}

	return null;
}

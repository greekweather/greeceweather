import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Makes the tags of a post the given ones. New links are added before old ones are removed, so
 * a failure half way leaves the post with too many tags rather than none. Returns the error.
 */
export async function savePostTags(supabase: SupabaseClient, postId: string, tagIds: string[]) {
	const { data, error } = await supabase.from("post_tags").select("tag_id").eq("post_id", postId);

	if (error) return error;

	const current = (data ?? []).map((row) => row.tag_id as string);
	const added = tagIds.filter((id) => !current.includes(id));
	const removed = current.filter((id) => !tagIds.includes(id));

	if (added.length > 0) {
		const { error: insertError } = await supabase
			.from("post_tags")
			.insert(added.map((tagId) => ({ post_id: postId, tag_id: tagId })));

		if (insertError) return insertError;
	}

	if (removed.length > 0) {
		const { error: deleteError } = await supabase
			.from("post_tags")
			.delete()
			.eq("post_id", postId)
			.in("tag_id", removed);

		if (deleteError) return deleteError;
	}

	return null;
}

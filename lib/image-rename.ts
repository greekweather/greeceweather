import { refreshAfterImageRenameAction } from "@/app/actions";
import { renameIndexed } from "@/lib/image-hash";
import { IMAGE_BUCKET, nextFreeName } from "@/lib/image-upload";
import { imageUrlPattern, stripVersion, withVersion } from "@/lib/image-url";
import { storageFileBase } from "@/lib/slug";
import { createClient } from "@/lib/supabase/client";

type PostRow = { id: string; slug: string; image_url: string | null; content: string };

export type RenameResult = { name: string; url: string; postsUpdated: number };

const escapeLike = (text: string) => text.replace(/[\\%_]/g, (char) => `\\${char}`);

/**
 * Renames an image in the library and rewrites every post that uses it (cover image and the
 * links inside the text), so nothing breaks. Throws with a readable message on failure; if
 * the posts cannot be updated the file is moved back.
 */
export async function renameImage(oldName: string, typed: string): Promise<RenameResult> {
	const supabase = createClient();
	const extension = /\.[a-z0-9]{2,5}$/i.exec(oldName)?.[0] ?? ".webp";
	const withoutExtension = typed.trim().replace(/\.[a-z0-9]{2,5}$/i, "");
	const base = storageFileBase(withoutExtension);

	if (!withoutExtension) throw new Error("Γράψε ένα όνομα.");
	if (`${base}${extension}` === oldName) {
		throw new Error("Δεν άλλαξες το όνομα. Γράψε ένα διαφορετικό όνομα για την εικόνα.");
	}

	const bucket = supabase.storage.from(IMAGE_BUCKET);

	// A name that is already used gets a number, as with uploads: snowy -> snowy-2.
	const newName = `${await nextFreeName("", base, extension)}${extension}`;
	const oldUrl = stripVersion(bucket.getPublicUrl(oldName).data.publicUrl);

	// The new address carries the version of THIS file. A file that was deleted once may have had
	// this name, and the cache would show it instead (Supabase and browsers keep files a year).
	const slash = oldName.lastIndexOf("/");
	const { data: siblings } = await bucket.list(slash >= 0 ? oldName.slice(0, slash) : "", {
		limit: 100,
		search: slash >= 0 ? oldName.slice(slash + 1) : oldName,
	});
	const created = siblings?.find((item) => item.name === oldName.slice(slash + 1))?.created_at;
	const newUrl = withVersion(bucket.getPublicUrl(newName).data.publicUrl, created ?? Date.now());

	const { error: moveError } = await bucket.move(oldName, newName);

	if (moveError) throw new Error(`Η μετονομασία απέτυχε: ${moveError.message}`);

	const changed: PostRow[] = [];

	try {
		const [byCover, byText] = await Promise.all([
			supabase
				.from("posts")
				.select("id,slug,image_url,content")
				.ilike("image_url", `%${escapeLike(oldUrl)}%`),
			supabase
				.from("posts")
				.select("id,slug,image_url,content")
				.ilike("content", `%${escapeLike(oldUrl)}%`),
		]);

		if (byCover.error) throw byCover.error;
		if (byText.error) throw byText.error;

		const posts = new Map<string, PostRow>();

		for (const post of [...(byCover.data ?? []), ...(byText.data ?? [])]) {
			posts.set(String(post.id), post);
		}

		for (const post of posts.values()) {
			const { error } = await supabase
				.from("posts")
				.update({
					image_url: post.image_url
						? post.image_url.replace(imageUrlPattern(oldUrl), () => newUrl)
						: null,
					content: (post.content ?? "").replace(imageUrlPattern(oldUrl), () => newUrl),
				})
				.eq("id", post.id);

			if (error) throw error;

			changed.push(post);
		}

		await renameIndexed(oldUrl, newUrl);

		try {
			await refreshAfterImageRenameAction([...posts.values()].map((post) => post.slug));
		} catch {}

		return { name: newName, url: newUrl, postsUpdated: posts.size };
	} catch (error) {
		// put everything back as it was
		for (const post of changed) {
			await supabase
				.from("posts")
				.update({ image_url: post.image_url, content: post.content })
				.eq("id", post.id);
		}

		await bucket.move(newName, oldName);

		throw new Error(
			`Οι σύνδεσμοι στα άρθρα δεν ενημερώθηκαν, η εικόνα κράτησε το παλιό της όνομα (${
				error instanceof Error ? error.message : "άγνωστο σφάλμα"
			}).`,
		);
	}
}

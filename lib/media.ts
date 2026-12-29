import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/fetch-all";

export type StorageFile = {
	name: string;
	id?: string | null;
	created_at?: string | null;
	updated_at?: string | null;
	metadata?: {
		size?: number;
		mimetype?: string;
	} | null;
};

// Name order for search results: photo, photo-2, photo-3, … photo-10
export function compareImageNames(a: string, b: string): number {
	const stem = (path: string) => path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "");
	return stem(a).localeCompare(stem(b), "en", { numeric: true, sensitivity: "base" });
}

// Every file of the image bucket, folders included, newest first.
export async function listAllFiles(supabase: SupabaseClient, path = ""): Promise<StorageFile[]> {
	const { data, error } = await fetchAll((from, to) =>
		supabase.storage.from("post-images").list(path, {
			limit: to - from + 1,
			offset: from,
			sortBy: { column: "created_at", order: "desc" },
		}),
	);

	if (error) {
		throw new Error(error.message);
	}

	const files: StorageFile[] = [];

	for (const item of data ?? []) {
		const itemPath = path ? `${path}/${item.name}` : item.name;

		if (!item.id) {
			files.push(...(await listAllFiles(supabase, itemPath)));
		} else {
			files.push({ ...item, name: itemPath });
		}
	}

	return files;
}

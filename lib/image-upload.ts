import { fetchAll } from "@/lib/fetch-all";
import { withVersion } from "@/lib/image-url";
import { storageFileBase } from "@/lib/slug";
import { createClient } from "@/lib/supabase/client";

export const IMAGE_BUCKET = "post-images";

const MAX_INPUT_BYTES = 8 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 800 * 1024;
const IMAGE_NAME = /\.(webp|jpe?g|png|gif|avif)$/i;

export type StoredImage = {
	path: string;
	url: string;
	createdAt: string | null;
	size: number | null;
};

async function compressImage(file: File): Promise<File> {
	if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
		throw new Error("Χρησιμοποίησε JPG, PNG ή WebP.");
	if (file.size > MAX_INPUT_BYTES) throw new Error("Η αρχική εικόνα πρέπει να είναι έως 8 MB.");

	const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(
		async () => {
			const url = URL.createObjectURL(file);
			const img = new Image();
			img.src = url;
			try {
				await img.decode();
			} finally {
				URL.revokeObjectURL(url);
			}
			return img as unknown as ImageBitmap;
		},
	);

	const width = "width" in bitmap ? bitmap.width : 1600;
	const height = "height" in bitmap ? bitmap.height : 900;
	const scale = Math.min(1, 1800 / Math.max(width, height));
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.round(width * scale));
	canvas.height = Math.max(1, Math.round(height * scale));
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("Ο browser δεν υποστηρίζει canvas.");
	ctx.drawImage(bitmap as CanvasImageSource, 0, 0, canvas.width, canvas.height);
	// the decoded picture is large: free it now rather than whenever the browser gets to it
	if ("close" in bitmap) bitmap.close();

	let quality = 0.84;
	let blob: Blob | null = null;
	while (quality >= 0.5) {
		blob = await new Promise<Blob | null>((resolve) =>
			canvas.toBlob(resolve, "image/webp", quality),
		);
		if (blob && blob.size <= MAX_OUTPUT_BYTES) break;
		quality -= 0.08;
	}
	if (!blob) throw new Error("Δεν ήταν δυνατή η συμπίεση της εικόνας.");
	if (blob.size > MAX_OUTPUT_BYTES)
		throw new Error("Η εικόνα παραμένει πολύ μεγάλη μετά τη συμπίεση.");
	return new File([blob], `${storageFileBase(file.name)}.webp`, { type: "image/webp" });
}

// The name to use: "name" itself if nothing uses it, otherwise the LOWEST free number, so gaps
// are filled (cloudy-4 is taken, cloudy-2 and cloudy-3 are free -> cloudy-2, not cloudy-5).
// A name that already ends in a number (cloudy-4) is looked at as "cloudy" + 4: it is kept if
// free, otherwise the gap is filled.
export async function nextFreeName(
	prefix: string,
	base: string,
	extension = ".webp",
): Promise<string> {
	const stem = base.replace(/-\d+$/, "");
	const supabase = createClient();
	const { data, error } = await supabase.storage
		.from(IMAGE_BUCKET)
		.list(prefix.replace(/\/$/, ""), { limit: 1000, search: stem });
	if (error) throw error;

	const taken = new Set((data ?? []).map((item) => item.name.toLowerCase()));
	const used = (name: string) => taken.has(`${name}${extension}`.toLowerCase());

	if (!used(base)) return base;

	for (let number = 2; number < 10000; number += 1) {
		const candidate = `${stem}-${number}`;

		if (!used(candidate)) return candidate;
	}

	return `${stem}-${Date.now()}`;
}

// Uploads under the name the file had on the visitor's computer. If that name is taken the
// number continues after the highest one (name-2, name-3… name-6), and nothing is overwritten.
export async function uploadKeepingName(
	prefix: string,
	name: string,
	body: Blob,
): Promise<string> {
	const supabase = createClient();
	const base = name.replace(/\.webp$/i, "");
	let candidate = await nextFreeName(prefix, base);

	for (let attempt = 0; attempt < 5; attempt += 1) {
		const path = `${prefix}${candidate}.webp`;
		const { error } = await supabase.storage.from(IMAGE_BUCKET).upload(path, body, {
			cacheControl: "31536000",
			contentType: "image/webp",
			upsert: false,
		});

		if (!error) return path;
		if (!/already exists|duplicate|resource already/i.test(error.message)) throw error;

		// Lost a race with another upload: look again.
		candidate = await nextFreeName(prefix, base);
	}

	throw new Error("Δεν βρέθηκε ελεύθερο όνομα για την εικόνα.");
}

// Compresses the file, uploads it to the bucket and returns it as a stored image.
export async function uploadImage(file: File): Promise<StoredImage> {
	const compressed = await compressImage(file);
	const supabase = createClient();

	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) throw new Error("Η συνεδρία έληξε. Κάνε ξανά σύνδεση.");

	const path = await uploadKeepingName("", compressed.name, compressed);
	const { data } = supabase.storage.from(IMAGE_BUCKET).getPublicUrl(path);
	const createdAt = new Date().toISOString();

	return {
		path,
		url: withVersion(data.publicUrl, createdAt),
		createdAt,
		size: compressed.size,
	};
}

async function walk(prefix: string, depth: number): Promise<StoredImage[]> {
	const supabase = createClient();
	const { data, error } = await fetchAll((from, to) =>
		supabase.storage.from(IMAGE_BUCKET).list(prefix, {
			limit: to - from + 1,
			offset: from,
			sortBy: { column: "created_at", order: "desc" },
		}),
	);
	if (error) throw error;

	const found: StoredImage[] = [];

	for (const item of data ?? []) {
		const path = prefix ? `${prefix}/${item.name}` : item.name;
		if (!item.id) {
			if (depth > 0) found.push(...(await walk(path, depth - 1)));
			continue;
		}

		if (!IMAGE_NAME.test(item.name)) continue;

		found.push({
			path,
			url: withVersion(
				supabase.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl,
				item.created_at,
			),
			createdAt: item.created_at ?? null,
			size: item.metadata?.size ?? null,
		});
	}

	return found;
}

// Every image in the bucket, newest first.
export async function listImages(): Promise<StoredImage[]> {
	const images = await walk("", 2);
	return images.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

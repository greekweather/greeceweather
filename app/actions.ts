"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { bannerUrlError, parseBannerSchedule, parseForecastEntries } from "@/lib/banner";
import { athensLocalToUTC } from "@/lib/date";
import { log, safeError } from "@/lib/log";
import { savePostTags } from "@/lib/post-tags";
import { postVersion } from "@/lib/post-version";
import { sendPendingNotifications } from "@/lib/push-notify";
import { readPushOption } from "@/lib/push-option";
import { followSlugChange } from "@/lib/slug-change";
import { createClient } from "@/lib/supabase/server";
import { saveBeforeDelete } from "@/lib/trash";
import { postInputSchema } from "@/lib/validation";

function formDataToInput(formData: FormData) {
	return postInputSchema.parse({
		title: formData.get("title"),
		slug: formData.get("slug"),
		description: formData.get("description") ?? "",
		content: formData.get("content"),
		image_url: formData.get("image_url") ?? "",
		image_alt: formData.get("image_alt") ?? "",
		image_caption: formData.get("image_caption") ?? "",
		published: formData.get("published") === "on",
		published_at: formData.get("published_at") ?? "",
	});
}

function getTagIds(formData: FormData) {
	return Array.from(
		new Set(
			formData
				.getAll("tag_ids")
				.map((value) => String(value).trim())
				.filter(Boolean),
		),
	);
}

// After an image is renamed its address changed inside posts; refresh the cached pages.
// In words: what is going to happen with the notification of an article that was just saved.
function describePush(
	post: {
		published: boolean;
		published_at: string | null;
		push_enabled: boolean | null;
		push_sent_at: string | null;
	} | null,
): string {
	if (!post?.published) return "";

	if (post.push_sent_at) {
		return "Η ειδοποίηση έχει ήδη σταλεί για αυτό το άρθρο και δεν θα σταλεί ξανά.";
	}

	if (post.push_enabled === false) {
		return "Δεν θα σταλεί ειδοποίηση (το «Αποστολή ειδοποίησης» είναι ξετσεκαρισμένο).";
	}

	if (post.published_at && new Date(post.published_at).getTime() > Date.now()) {
		const when = new Intl.DateTimeFormat("el-GR", {
			timeZone: "Europe/Athens",
			dateStyle: "short",
			timeStyle: "short",
		}).format(new Date(post.published_at));

		return `Η ειδοποίηση θα σταλεί την ώρα της δημοσίευσης (${when}).`;
	}

	return "Η ειδοποίηση στέλνεται τώρα.";
}

// Announces what just went live, after the response. A failure is logged, never thrown.
async function notifyAfterSave() {
	try {
		const result = await sendPendingNotifications();

		log.info("push.after_save", { result });
	} catch (error) {
		log.error("push.after_save_failed", { error: safeError(error) });
	}
}

export async function refreshAfterImageRenameAction(slugs: string[]) {
	await requireAdmin();

	revalidatePath("/");
	revalidatePath("/posts");

	for (const slug of slugs.slice(0, 200)) {
		revalidatePath(`/posts/${slug}`);
	}

	revalidatePath("/admin/posts");
}

// In words: why the database refused a save.
function saveError(error: { code?: string; message: string }) {
	return error.code === "23505" ? "Το slug χρησιμοποιείται ήδη από άλλο άρθρο." : error.message;
}

export async function createPostAction(formData: FormData) {
	await requireAdmin();

	// the editor already saved this post as a draft in the background: finish that one
	if (String(formData.get("id") ?? "")) {
		return updatePostAction(formData);
	}

	const input = formDataToInput(formData);
	const tagIds = getTagIds(formData);

	if (input.published && tagIds.length === 0) {
		return { error: "Για δημοσίευση απαιτείται τουλάχιστον μία ετικέτα." };
	}

	if (input.published && !input.image_url.trim()) {
		return { error: "Για δημοσίευση απαιτείται εικόνα άρθρου." };
	}

	if (input.published && !input.slug.trim()) {
		return { error: "Για δημοσίευση απαιτείται slug άρθρου." };
	}

	const supabase = await createClient();

	// A date that was typed is kept, also for a draft: it is the day it is planned for. Only a
	// published article with no date gets the moment it was saved.
	const publishedAt = input.published_at
		? athensLocalToUTC(input.published_at)
		: input.published
			? new Date().toISOString()
			: null;

	const { data, error } = await supabase
		.from("posts")
		.insert({
			title: input.title,
			slug: input.slug || `draft-${crypto.randomUUID().slice(0, 8)}`,
			description: input.description,
			content: input.content,
			image_url: input.image_url || null,
			image_alt: input.image_alt,
			image_caption: input.image_caption,
			published: input.published,
			published_at: publishedAt,
			...readPushOption(formData),
		})
		.select("id")
		.single();

	if (error) {
		return { error: saveError(error) };
	}

	const tagError = await savePostTags(supabase, data.id, tagIds);

	if (tagError) {
		// the article exists now: the id makes the next try update it, not add a second one
		return { id: data.id as string, error: saveError(tagError) };
	}

	revalidatePath("/");
	revalidatePath("/posts");
	revalidatePath(`/posts/${input.slug}`);
	revalidatePath("/admin");
	revalidatePath("/admin/posts");
	revalidatePath("/admin/tags");

	// a published article is announced to the phones after the response
	after(() => notifyAfterSave());

	// stay on this post: continue editing it rather than going back to the list
	redirect(`/admin/posts/${data.id}/edit`);
}

export async function updatePostAction(formData: FormData) {
	await requireAdmin();

	const id = String(formData.get("id") ?? "");

	if (!id) {
		return { error: "Μη έγκυρο άρθρο." };
	}

	const input = formDataToInput(formData);
	const tagIds = getTagIds(formData);

	if (input.published && tagIds.length === 0) {
		return { error: "Για δημοσίευση απαιτείται τουλάχιστον μία ετικέτα." };
	}

	if (input.published && !input.image_url.trim()) {
		return { error: "Για δημοσίευση απαιτείται εικόνα άρθρου." };
	}

	if (input.published && !input.slug.trim()) {
		return { error: "Για δημοσίευση απαιτείται slug άρθρου." };
	}

	const supabase = await createClient();

	// A date that was typed is kept, also for a draft: it is the day it is planned for. Only a
	// published article with no date gets the moment it was saved.
	const publishedAt = input.published_at
		? athensLocalToUTC(input.published_at)
		: input.published
			? new Date().toISOString()
			: null;

	const { data: existingPost, error: existingPostError } = await supabase
		.from("posts")
		.select("slug,published,title,description,content")
		.eq("id", id)
		.single();

	if (existingPostError || !existingPost) {
		return { error: existingPostError?.message ?? "Το άρθρο δεν βρέθηκε." };
	}

	// opened before someone else saved it: a draft saves itself in the background, so only a
	// published article is checked
	const opened = String(formData.get("base_version") ?? "");
	const stored = postVersion(existingPost.title, existingPost.description, existingPost.content);
	const sent = postVersion(input.title, input.description, input.content);

	if (existingPost.published && opened && stored !== opened && stored !== sent) {
		return {
			error:
				"Το άρθρο άλλαξε από αλλού όσο το επεξεργαζόσουν. Οι αλλαγές σου κρατήθηκαν: ανανέωσε τη σελίδα, πάτησε «Επαναφορά» και έλεγξέ τις πριν αποθηκεύσεις.",
		};
	}

	const { error } = await supabase
		.from("posts")
		.update({
			title: input.title,
			slug: input.slug || existingPost.slug,
			description: input.description,
			content: input.content,
			image_url: input.image_url || null,
			image_alt: input.image_alt,
			image_caption: input.image_caption,
			published: input.published,
			published_at: publishedAt,
			...readPushOption(formData),
		})
		.eq("id", id);

	if (error) {
		return { error: saveError(error) };
	}

	const tagError = await savePostTags(supabase, id, tagIds);

	if (tagError) {
		return { error: saveError(tagError) };
	}

	// A new slug: the old address redirects to the new one, and the links to it in the banners
	// and in other articles are updated.
	if (input.slug && input.slug !== existingPost.slug) {
		const { slugs } = await followSlugChange(supabase, id, existingPost.slug, input.slug);

		for (const slug of slugs) revalidatePath(`/posts/${slug}`);

		revalidatePath("/admin/banner");
	}

	revalidatePath("/");
	revalidatePath("/posts");
	revalidatePath(`/posts/${existingPost.slug}`);
	revalidatePath(`/posts/${input.slug}`);
	revalidatePath("/admin");
	revalidatePath("/admin/posts");
	revalidatePath("/admin/tags");
	revalidatePath(`/admin/posts/${id}/edit`);

	after(() => notifyAfterSave());

	// no redirect: the editor stays where it is. What the save says about the notification is
	// worked out from what is now in the database, so it is true even when the form was wrong.
	const { data: saved } = await supabase
		.from("posts")
		.select("published,published_at,push_enabled,push_sent_at")
		.eq("id", id)
		.single();

	return { push: describePush(saved), version: sent };
}

export async function deletePostAction(formData: FormData) {
	await requireAdmin();

	const id = String(formData.get("id") ?? "");

	if (!id) {
		throw new Error("Μη έγκυρο άρθρο.");
	}

	const supabase = await createClient();

	const { data: post, error: fetchError } = await supabase
		.from("posts")
		.select("slug,title")
		.eq("id", id)
		.single();

	if (fetchError || !post) {
		throw new Error(fetchError?.message ?? "Το άρθρο δεν βρέθηκε.");
	}

	await saveBeforeDelete(supabase, "posts", id, post.title);

	const { error } = await supabase.from("posts").delete().eq("id", id);

	if (error) {
		throw new Error(error.message);
	}

	revalidatePath("/");
	revalidatePath("/posts");
	revalidatePath(`/posts/${post.slug}`);
	revalidatePath("/admin");
	revalidatePath("/admin/posts");
	revalidatePath("/admin/tags");

	redirect("/admin/posts");
}

export async function createTagAction(formData: FormData) {
	await requireAdmin();

	const name = String(formData.get("name") ?? "").trim();

	if (!name) {
		throw new Error("Το όνομα της ετικέτας είναι υποχρεωτικό.");
	}

	if (name.length > 80) {
		throw new Error("Η ετικέτα μπορεί να έχει έως 80 χαρακτήρες.");
	}

	const supabase = await createClient();

	const hashBuffer = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(name.toLowerCase()),
	);

	const hash = Array.from(new Uint8Array(hashBuffer))
		.map((byte) => byte.toString(16).padStart(2, "0"))
		.join("")
		.slice(0, 12);

	const slug = `tag-${hash}`;

	const { error } = await supabase.from("tags").insert({
		name,
		slug,
	});

	if (error) {
		if (error.code === "23505") {
			throw new Error("Υπάρχει ήδη ετικέτα με αυτό το όνομα.");
		}

		throw new Error(error.message);
	}

	revalidatePath("/admin/tags");
	revalidatePath("/admin/posts/new");

	redirect("/admin/tags");
}

export async function updateTagAction(formData: FormData) {
	await requireAdmin();

	const id = String(formData.get("id") ?? "");
	const name = String(formData.get("name") ?? "").trim();

	if (!id) {
		throw new Error("Μη έγκυρη ετικέτα.");
	}

	if (!name) {
		throw new Error("Το όνομα της ετικέτας είναι υποχρεωτικό.");
	}

	if (name.length > 80) {
		throw new Error("Η ετικέτα μπορεί να έχει έως 80 χαρακτήρες.");
	}

	const supabase = await createClient();

	const { error } = await supabase.from("tags").update({ name }).eq("id", id);

	if (error) {
		if (error.code === "23505") {
			throw new Error("Υπάρχει ήδη ετικέτα με αυτό το όνομα.");
		}

		throw new Error(error.message);
	}

	revalidatePath("/admin/tags");
	revalidatePath("/admin/posts");
	revalidatePath("/admin/posts/new");

	redirect("/admin/tags");
}

export async function deleteTagAction(formData: FormData) {
	await requireAdmin();

	const id = String(formData.get("id") ?? "");

	if (!id) {
		throw new Error("Μη έγκυρη ετικέτα.");
	}

	const supabase = await createClient();

	const { data: tag } = await supabase.from("tags").select("name").eq("id", id).single();

	await saveBeforeDelete(supabase, "tags", id, tag?.name ?? "");

	const { error } = await supabase.from("tags").delete().eq("id", id);

	if (error) {
		throw new Error(error.message);
	}

	revalidatePath("/admin/tags");
	revalidatePath("/admin/posts");
	revalidatePath("/posts");
	revalidatePath("/");

	redirect("/admin/tags");
}

type ForecastEntry = { post_id: string; starts_at: string | null; ends_at: string | null };

// Replaces the banner's forecast posts with the submitted list.
async function saveForecastEntries(
	supabase: Awaited<ReturnType<typeof createClient>>,
	bannerId: string,
	entries: ForecastEntry[],
): Promise<boolean> {
	// the new rows go in first, so a failure never leaves the banner without its forecasts
	const { data: old, error: readError } = await supabase
		.from("banner_forecast_posts")
		.select("id")
		.eq("banner_id", bannerId);

	if (readError) return false;

	if (entries.length > 0) {
		const { error } = await supabase
			.from("banner_forecast_posts")
			.insert(entries.map((entry) => ({ ...entry, banner_id: bannerId })));

		if (error) return false;
	}

	if (!old?.length) return true;

	const { error } = await supabase
		.from("banner_forecast_posts")
		.delete()
		.in(
			"id",
			old.map((row) => row.id),
		);

	return !error;
}

export async function createBannerAction(_prevState: { error?: string }, formData: FormData) {
	await requireAdmin();

	const forecasts = parseForecastEntries(formData);

	if (!forecasts.ok) {
		return { error: forecasts.error };
	}

	const forecastEnabled = forecasts.value.length > 0;
	const emergencyEnabled = formData.get("emergency_enabled") === "on";
	const updateEnabled = formData.get("update_enabled") === "on";

	const emergencyUrl = String(formData.get("emergency_url") ?? "").trim();
	const updateUrl = String(formData.get("update_url") ?? "").trim();

	if (emergencyEnabled && !emergencyUrl) {
		return {
			error: "Το URL του έκτακτου δελτίου είναι υποχρεωτικό.",
		};
	}

	if (updateEnabled && !updateUrl) {
		return {
			error: "Το URL της επικαιροποίησης είναι υποχρεωτικό.",
		};
	}

	if (!forecastEnabled && !emergencyEnabled && !updateEnabled) {
		return {
			error: "Πρέπει να ενεργοποιήσεις τουλάχιστον μία επιλογή.",
		};
	}

	const urlError = bannerUrlError([emergencyUrl, updateUrl]);

	if (urlError) {
		return { error: urlError };
	}

	const schedule = parseBannerSchedule(formData);

	if (!schedule.ok) {
		return { error: schedule.error };
	}

	const bannerTitle = String(formData.get("title") ?? "").trim();

	if (bannerTitle.length > 80) {
		return { error: "Ο τίτλος μπορεί να έχει έως 80 χαρακτήρες." };
	}

	const supabase = await createClient();

	const { data: created, error } = await supabase
		.from("weather_banner")
		.insert({
			title: bannerTitle || null,
			forecast_enabled: forecastEnabled,
			forecast_url: null,
			emergency_enabled: emergencyEnabled,
			emergency_url: emergencyUrl || null,
			update_enabled: updateEnabled,
			update_url: updateUrl || null,
			updated_at: new Date().toISOString(),
			starts_at: schedule.value.starts_at,
			ends_at: schedule.value.ends_at,
			...readPushOption(formData),
		})
		.select("id")
		.single();

	if (error || !created) {
		return {
			error: "Δεν ήταν δυνατή η αποθήκευση του μπάνερ.",
		};
	}

	const saved = await saveForecastEntries(supabase, created.id, forecasts.value);

	if (!saved) {
		return {
			error: "Το μπάνερ αποθηκεύτηκε, αλλά όχι τα άρθρα πρόγνωσης. Άνοιξέ το και δοκίμασε ξανά.",
		};
	}

	// an emergency bulletin that has just gone live is announced to the phones after the response
	after(() => notifyAfterSave());
	revalidatePath("/", "layout");
	revalidatePath("/admin");
	revalidatePath("/admin/banner");

	redirect("/admin/banner");
}

export async function updateBannerAction(_prevState: { error?: string }, formData: FormData) {
	await requireAdmin();

	const id = String(formData.get("id") ?? "");

	if (!id) {
		return {
			error: "Μη έγκυρο μπάνερ.",
		};
	}

	const forecasts = parseForecastEntries(formData);

	if (!forecasts.ok) {
		return { error: forecasts.error };
	}

	const forecastEnabled = forecasts.value.length > 0;
	const emergencyEnabled = formData.get("emergency_enabled") === "on";
	const updateEnabled = formData.get("update_enabled") === "on";

	const emergencyUrl = String(formData.get("emergency_url") ?? "").trim();
	const updateUrl = String(formData.get("update_url") ?? "").trim();

	if (emergencyEnabled && !emergencyUrl) {
		return {
			error: "Το URL του έκτακτου δελτίου είναι υποχρεωτικό.",
		};
	}

	if (updateEnabled && !updateUrl) {
		return {
			error: "Το URL της επικαιροποίησης είναι υποχρεωτικό.",
		};
	}

	if (!forecastEnabled && !emergencyEnabled && !updateEnabled) {
		return {
			error: "Πρέπει να ενεργοποιήσεις τουλάχιστον μία επιλογή.",
		};
	}

	const urlError = bannerUrlError([emergencyUrl, updateUrl]);

	if (urlError) {
		return { error: urlError };
	}

	const schedule = parseBannerSchedule(formData);

	if (!schedule.ok) {
		return { error: schedule.error };
	}

	const bannerTitle = String(formData.get("title") ?? "").trim();

	if (bannerTitle.length > 80) {
		return { error: "Ο τίτλος μπορεί να έχει έως 80 χαρακτήρες." };
	}

	const supabase = await createClient();

	const { error } = await supabase
		.from("weather_banner")
		.update({
			title: bannerTitle || null,
			forecast_enabled: forecastEnabled,
			forecast_url: null,
			emergency_enabled: emergencyEnabled,
			emergency_url: emergencyUrl || null,
			update_enabled: updateEnabled,
			update_url: updateUrl || null,
			updated_at: new Date().toISOString(),
			starts_at: schedule.value.starts_at,
			ends_at: schedule.value.ends_at,
			...readPushOption(formData),
		})
		.eq("id", id);

	if (error) {
		return {
			error: "Δεν ήταν δυνατή η αποθήκευση του μπάνερ.",
		};
	}

	const saved = await saveForecastEntries(supabase, id, forecasts.value);

	if (!saved) {
		return { error: "Δεν ήταν δυνατή η αποθήκευση των άρθρων πρόγνωσης." };
	}

	after(() => notifyAfterSave());
	revalidatePath("/", "layout");
	revalidatePath("/admin");
	revalidatePath("/admin/banner");
	revalidatePath(`/admin/banner/${id}/edit`);

	redirect("/admin/banner");
}

export async function deleteBannerAction(formData: FormData) {
	await requireAdmin();

	const id = String(formData.get("id") ?? "");

	if (!id) {
		throw new Error("Μη έγκυρο μπάνερ.");
	}

	const supabase = await createClient();

	const { data: banner } = await supabase
		.from("weather_banner")
		.select("title,created_at")
		.eq("id", id)
		.single();

	await saveBeforeDelete(
		supabase,
		"weather_banner",
		id,
		banner?.title || `Μπάνερ ${banner?.created_at?.slice(0, 10) ?? ""}`.trim(),
	);

	const { error } = await supabase.from("weather_banner").delete().eq("id", id);

	if (error) {
		throw new Error(error.message);
	}

	revalidatePath("/", "layout");
	revalidatePath("/admin");
	revalidatePath("/admin/banner");

	redirect("/admin/banner");
}

export async function signOutAction() {
	const supabase = await createClient();

	await supabase.auth.signOut();

	redirect("/admin/login");
}

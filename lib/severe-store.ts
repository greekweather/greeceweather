import type { Outlook } from "@/lib/severe";
import { createPublicClient } from "@/lib/supabase/public";

/** The latest map saved by scripts/severe-outlook.mjs, or null when there is none. */
export async function getSevereOutlook(): Promise<Outlook | null> {
	const { data, error } = await createPublicClient()
		.from("severe_outlook")
		.select("data")
		.lte("release_at", new Date().toISOString())
		.order("release_at", { ascending: false })
		.limit(1)
		.maybeSingle();

	if (error) console.error("severe outlook", error.message);
	return drawn(data?.data);
}

/** The archived map whose day 1 starts on this date (YYYY-MM-DD). */
export async function getArchivedOutlook(day: string): Promise<Outlook | null> {
	const { data, error } = await createPublicClient()
		.from("severe_outlook_archive")
		.select("data")
		.eq("day", day)
		.maybeSingle();

	if (error) console.error("severe outlook archive", error.message);
	return drawn(data?.data);
}

/** The most recent dates in the archive, newest first. */
export async function listArchiveDays(): Promise<string[]> {
	const { data, error } = await createPublicClient()
		.from("severe_outlook_archive")
		.select("day")
		.order("day", { ascending: false })
		.limit(30);

	if (error) console.error("severe outlook archive", error.message);
	return data?.map((row) => row.day as string) ?? [];
}

// maps saved in an older format cannot be drawn
function drawn(data: unknown): Outlook | null {
	const outlook = data as Outlook | undefined;
	return outlook?.days?.[0]?.cat && "paths" in outlook.days[0].cat ? outlook : null;
}

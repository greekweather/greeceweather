"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import {
	DEVICE_COOKIE,
	DEVICE_COOKIE_OPTIONS,
	deviceGateOn,
	findDevice,
	hashSecret,
	isSetupKey,
	newSecret,
	PAIR_MINUTES,
} from "@/lib/device";
import { log } from "@/lib/log";
import { createThrottle } from "@/lib/request-guard";
import { createServiceClient } from "@/lib/supabase/service";

const throttled = createThrottle(5);

const labelOf = (formData: FormData) =>
	String(formData.get("label") ?? "")
		.trim()
		.slice(0, 60) || "Συσκευή";

// Makes THIS browser a trusted device, with the setup key or a one-time code. Open to anyone,
// so it says nothing about why it failed.
export async function pairDeviceAction(formData: FormData) {
	if (!deviceGateOn()) notFound();

	const list = await headers();
	const ip = list.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

	if (throttled(ip)) redirect("/pair?error=wait");

	const code = String(formData.get("code") ?? "").trim();

	if (!code || code.length > 200) redirect("/pair?error=code");

	const token = newSecret();
	const supabase = createServiceClient();
	let paired = false;

	if (isSetupKey(code)) {
		const { error } = await supabase
			.from("admin_devices")
			.insert({ label: labelOf(formData), token_hash: hashSecret(token) } as never);

		paired = !error;
	} else {
		// one statement, so a code works exactly once
		const { data } = await supabase
			.from("admin_devices")
			.update({
				token_hash: hashSecret(token),
				pair_hash: null,
				pair_expires_at: null,
			} as Record<never, never>)
			.eq("pair_hash", hashSecret(code))
			.gt("pair_expires_at", new Date().toISOString())
			.select("id");

		paired = Boolean(data?.length);
	}

	if (!paired) {
		log.warn("admin.device.pair_failed");
		redirect("/pair?error=code");
	}

	log.info("admin.device.paired");
	(await cookies()).set(DEVICE_COOKIE, token, DEVICE_COOKIE_OPTIONS);
	redirect("/admin/login");
}

export type PairCodeState = { code?: string; error?: string };

export async function createPairCodeAction(
	_: PairCodeState,
	formData: FormData,
): Promise<PairCodeState> {
	await requireAdmin();

	const code = newSecret(18);
	const { error } = await createServiceClient()
		.from("admin_devices")
		.insert({
			label: labelOf(formData),
			pair_hash: hashSecret(code),
			pair_expires_at: new Date(Date.now() + PAIR_MINUTES * 60_000).toISOString(),
		} as never);

	if (error) return { error: "Ο κωδικός δεν δημιουργήθηκε. Έτρεξες το νέο SQL στη Supabase;" };

	revalidatePath("/admin/devices");

	return { code };
}

export async function revokeDeviceAction(formData: FormData) {
	await requireAdmin();

	const id = String(formData.get("id") ?? "");
	const current = await findDevice((await cookies()).get(DEVICE_COOKIE)?.value);

	// the device in your hand stays: removing it would lock you out on the spot
	if (id && id !== current?.id) {
		const { error } = await createServiceClient().from("admin_devices").delete().eq("id", id);

		if (error) throw new Error("the device could not be removed");
	}

	revalidatePath("/admin/devices");
}

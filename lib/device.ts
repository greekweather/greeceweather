import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";

// Which devices may open /admin. A paired device holds a random token in an HttpOnly cookie;
// the database keeps only its hash, so the token cannot be read back from there.
// The gate is on when ADMIN_SETUP_KEY (at least 24 characters) is set. A key that is set but
// too short keeps the admin shut: a typo must never open it.

const production = process.env.NODE_ENV === "production";

export const DEVICE_COOKIE = production ? "__Host-gw-device" : "gw-device";

export const DEVICE_COOKIE_OPTIONS = {
	httpOnly: true,
	secure: production,
	sameSite: "lax" as const,
	path: "/",
	// the longest a browser keeps a cookie; renewed every time the device is used
	maxAge: 400 * 24 * 60 * 60,
};

export const PAIR_MINUTES = 10;

export const deviceGateOn = () => Boolean(process.env.ADMIN_SETUP_KEY?.trim());

export const hashSecret = (value: string) => createHash("sha256").update(value).digest("hex");

export const newSecret = (bytes = 32) => randomBytes(bytes).toString("base64url");

export function isSetupKey(value: string): boolean {
	const key = process.env.ADMIN_SETUP_KEY?.trim() ?? "";

	if (key.length < 24) return false;

	// hashes have the same length, which timingSafeEqual needs
	return timingSafeEqual(Buffer.from(hashSecret(value)), Buffer.from(hashSecret(key)));
}

/** The id of the paired device that holds this token, or null. Any failure means "no". */
export async function findDevice(token: string | undefined) {
	if (!token || token.length > 100) return null;

	try {
		const { data } = await createServiceClient()
			.from("admin_devices")
			.select("id,last_seen_at")
			.eq("token_hash", hashSecret(token))
			.maybeSingle();

		return data as { id: string; last_seen_at: string | null } | null;
	} catch {
		return null;
	}
}

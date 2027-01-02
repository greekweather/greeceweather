import { type NextRequest, NextResponse } from "next/server";
import { DEVICE_COOKIE, DEVICE_COOKIE_OPTIONS, deviceGateOn, findDevice } from "@/lib/device";
import { updateSession } from "@/lib/supabase/middleware";
import { createServiceClient } from "@/lib/supabase/service";

// how often "last used" is written
const SEEN_EVERY_MS = 60 * 60 * 1000;

export async function proxy(request: NextRequest) {
	if (!deviceGateOn()) return updateSession(request);

	const token = request.cookies.get(DEVICE_COOKIE)?.value;
	const device = await findDevice(token);

	// an unknown device sees the same "not found" page as for any address that does not exist
	if (!token || !device) return NextResponse.rewrite(new URL("/_hidden", request.url));

	const response = await updateSession(request);

	if (Date.now() - Date.parse(device.last_seen_at ?? "1970-01-01") > SEEN_EVERY_MS) {
		await createServiceClient()
			.from("admin_devices")
			.update({ last_seen_at: new Date().toISOString() } as Record<never, never>)
			.eq("id", device.id);

		response.cookies.set(DEVICE_COOKIE, token, DEVICE_COOKIE_OPTIONS);
	}

	return response;
}

export const config = {
	matcher: ["/admin/:path*"],
};

import { cookies } from "next/headers";
import { DEVICE_COOKIE, deviceGateOn, findDevice } from "@/lib/device";

// The same check as proxy.ts, for server actions and API routes: a server action can be
// posted to any address of the site, so the proxy alone is not enough.
export async function isAllowedDevice() {
	if (!deviceGateOn()) return true;

	return Boolean(await findDevice((await cookies()).get(DEVICE_COOKIE)?.value));
}

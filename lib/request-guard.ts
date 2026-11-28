import { clientIp } from "@/lib/log";

/**
 * A counter of requests per key (an IP address) for one server instance. It only slows down a
 * flood, it is not exact. Returns a function that says whether this request is one too many.
 */
export function createThrottle(limit: number, windowMs = 60_000) {
	const hits = new Map<string, { count: number; resetAt: number }>();

	return (key: string): boolean => {
		const now = Date.now();

		if (hits.size > 5000) hits.clear();

		const entry = hits.get(key);

		if (!entry || entry.resetAt < now) {
			hits.set(key, { count: 1, resetAt: now + windowMs });

			return false;
		}

		entry.count += 1;

		return entry.count > limit;
	};
}

const firstValue = (value: string | null) => value?.split(",")[0]?.trim() || null;

/**
 * True when the request has no Origin header (a plain navigation or a script) or its Origin is
 * this very site. A request from another website, or with an Origin that cannot be read, is not.
 */
export function isSameOrigin(request: Request): boolean {
	const origin = request.headers.get("origin");

	if (!origin) return true;

	try {
		const hosts = [
			request.headers.get("host"),
			firstValue(request.headers.get("x-forwarded-host")),
		];

		return hosts.includes(new URL(origin).host);
	} catch {
		return false;
	}
}

/** The address a request came from, for the throttles. */
export const throttleKey = (request: Request) => clientIp(request);

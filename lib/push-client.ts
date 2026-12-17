"use client";

import { useEffect, useSyncExternalStore } from "react";
import { PUSH_TOPICS, type PushTopic, parseTopics } from "@/lib/push-topics";

// Everything the browser side of notifications needs, in one place: the state of the
// permission and of the subscription, turning them on and off, a test message, and the small
// stores behind the guide and the in-app messages (components/NotificationGuide.tsx).

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const WAS_ON = "gw-push-was-on";
const TOPICS_KEY = "gw-push-topics";
const SYNCED_KEY = "gw-push-synced";
const SYNC_EVERY_MS = 12 * 60 * 60 * 1000;

export type PushState =
	| "checking"
	| "unsupported"
	| "ios-install"
	| "off"
	| "on"
	| "denied"
	| "busy";

export type Platform = {
	os: "ios" | "android" | "mac" | "windows" | "other";
	browser: "chrome" | "edge" | "firefox" | "safari" | "samsung" | "other";
	/** opened from the home screen (installed app) rather than a browser tab */
	standalone: boolean;
};

// ---- a tiny store, so every button and the guide see the same thing -----------------------

function createStore<T>(initial: T) {
	let value = initial;
	const listeners = new Set<() => void>();

	return {
		get: () => value,
		set(next: T) {
			value = next;

			for (const listener of listeners) listener();
		},
		subscribe(listener: () => void) {
			listeners.add(listener);

			return () => {
				listeners.delete(listener);
			};
		},
	};
}

const stateStore = createStore<PushState>("checking");
const errorStore = createStore("");

function setState(next: PushState, error = "") {
	errorStore.set(error);
	stateStore.set(next);
}

// ---- helpers -------------------------------------------------------------------------------

export function detectPlatform(): Platform {
	if (typeof navigator === "undefined") {
		return { os: "other", browser: "other", standalone: false };
	}

	const ua = navigator.userAgent;
	const ios =
		/iPad|iPhone|iPod/.test(ua) ||
		(navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

	const os: Platform["os"] = ios
		? "ios"
		: /Android/i.test(ua)
			? "android"
			: /Mac/i.test(ua)
				? "mac"
				: /Windows/i.test(ua)
					? "windows"
					: "other";

	const browser: Platform["browser"] = /SamsungBrowser/i.test(ua)
		? "samsung"
		: /Edg\//.test(ua)
			? "edge"
			: /Firefox|FxiOS/.test(ua)
				? "firefox"
				: /Chrome|CriOS/.test(ua)
					? "chrome"
					: /Safari/.test(ua)
						? "safari"
						: "other";

	const standalone =
		window.matchMedia?.("(display-mode: standalone)").matches ||
		(navigator as Navigator & { standalone?: boolean }).standalone === true;

	return { os, browser, standalone };
}

function keyToBytes(base64url: string) {
	const padded = base64url
		.replace(/-/g, "+")
		.replace(/_/g, "/")
		.padEnd(Math.ceil(base64url.length / 4) * 4, "=");

	return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

function sameKey(subscription: PushSubscription) {
	const have = subscription.options?.applicationServerKey;

	if (!have || !PUBLIC_KEY) return true;

	const a = new Uint8Array(have);
	const b = keyToBytes(PUBLIC_KEY);

	return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

// ---- which notifications this device wants ------------------------------------------------

/** The saved choice, or null if the visitor never made one (then everything is on). */
function storedTopics(): PushTopic[] | null {
	try {
		const raw = localStorage.getItem(TOPICS_KEY);

		return raw ? parseTopics(JSON.parse(raw)) : null;
	} catch {
		return null;
	}
}

const topicsStore = createStore<PushTopic[]>([...PUSH_TOPICS]);

if (typeof window !== "undefined") topicsStore.set(storedTopics() ?? [...PUSH_TOPICS]);

export function useTopics() {
	return useSyncExternalStore(
		topicsStore.subscribe,
		topicsStore.get,
		() => [...PUSH_TOPICS] as PushTopic[],
	);
}

/** Saves the choice on this device and on the server. Returns false if the server said no. */
export async function saveTopics(next: PushTopic[]): Promise<boolean> {
	const topics = parseTopics(next);

	topicsStore.set(topics);

	try {
		localStorage.setItem(TOPICS_KEY, JSON.stringify(topics));
	} catch {}

	try {
		const registration = await readyRegistration();
		const subscription = await registration.pushManager.getSubscription();

		if (!subscription) return false;

		const response = await post("/api/push/preferences", {
			endpoint: subscription.endpoint,
			topics,
		});

		if (response.status === 404) {
			// the server forgot this phone: save it again together with the choice
			const again = await post("/api/push/subscribe", { ...subscription.toJSON(), topics });

			return again.ok;
		}

		return response.ok;
	} catch {
		return false;
	}
}

function remember(on: boolean) {
	try {
		if (on) localStorage.setItem(WAS_ON, "1");
		else {
			localStorage.removeItem(WAS_ON);
			localStorage.removeItem(SYNCED_KEY);
		}
	} catch {}
}

export function wasOn(): boolean {
	try {
		return localStorage.getItem(WAS_ON) === "1";
	} catch {
		return false;
	}
}

// The server is told about this phone when notifications are turned on and then once in a while,
// not on every page view: that kept hitting the request limit for phones that share a network.
// The stamp changes when the phone or its choice of topics changes, so that is sent at once.
function syncStamp(endpoint: string, topics: PushTopic[] | null) {
	return `${endpoint.slice(-40)}|${(topics ?? []).join(",")}`;
}

function recentlySynced(stamp: string): boolean {
	try {
		const saved = JSON.parse(localStorage.getItem(SYNCED_KEY) ?? "null") as {
			stamp?: string;
			at?: number;
		} | null;

		return saved?.stamp === stamp && Date.now() - (saved.at ?? 0) < SYNC_EVERY_MS;
	} catch {
		return false;
	}
}

function markSynced(stamp: string) {
	try {
		localStorage.setItem(SYNCED_KEY, JSON.stringify({ stamp, at: Date.now() }));
	} catch {}
}

async function post(path: string, body: unknown) {
	return fetch(path, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

// The service worker is only registered in production; without it `ready` never answers.
function readyRegistration(): Promise<ServiceWorkerRegistration> {
	return Promise.race([
		navigator.serviceWorker.ready,
		new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("no-sw")), 6000)),
	]);
}

async function subscribeNow(registration: ServiceWorkerRegistration) {
	if (!PUBLIC_KEY) throw new Error("no-key");

	return registration.pushManager.subscribe({
		userVisibleOnly: true,
		applicationServerKey: keyToBytes(PUBLIC_KEY),
	});
}

// ---- checking the situation ------------------------------------------------------------------

let started = false;
let refreshing = false;

function supported() {
	return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** Looks at the permission and the subscription again and updates every button. */
export async function refreshPush() {
	if (refreshing) return;

	refreshing = true;

	try {
		if (!PUBLIC_KEY) {
			setState("unsupported");
			return;
		}

		if (!supported()) {
			setState(detectPlatform().os === "ios" ? "ios-install" : "unsupported");
			return;
		}

		if (Notification.permission === "denied") {
			setState("denied");
			return;
		}

		const registration = await readyRegistration();
		let subscription = await registration.pushManager.getSubscription();

		// The server key changed since this phone subscribed: the old subscription can never
		// receive anything again, so it is replaced quietly.
		if (subscription && !sameKey(subscription)) {
			await subscription.unsubscribe().catch(() => {});
			subscription = null;

			if (Notification.permission === "granted") {
				subscription = await subscribeNow(registration).catch(() => null);
			}
		}

		// Notifications were on, the browser dropped the subscription, the permission is still
		// there: subscribe again without asking anything.
		if (!subscription && Notification.permission === "granted" && wasOn()) {
			subscription = await subscribeNow(registration).catch(() => null);
		}

		if (subscription) {
			const chosen = storedTopics();
			const stamp = syncStamp(subscription.endpoint, chosen);

			if (!recentlySynced(stamp)) {
				const response = await post("/api/push/subscribe", {
					...subscription.toJSON(),
					...(chosen ? { topics: chosen } : {}),
				}).catch(() => null);

				// 429 only means "too many from this network": the phone is fine and the check
				// repeats on a later visit. Any other refusal is shown WITH its code, so it can be
				// found in the Vercel log (search for the event name, e.g. push.subscribe.invalid).
				if (
					response &&
					!response.ok &&
					response.status >= 400 &&
					response.status < 500 &&
					response.status !== 429
				) {
					const data = (await response.json().catch(() => ({}))) as { reason?: string };

					setState(
						"off",
						`Η συσκευή δεν καταχωρήθηκε στον server (${response.status}${
							data.reason ? `: ${data.reason}` : ""
						}). Δοκίμασε ξανά.`,
					);
					return;
				}

				if (response?.ok) markSynced(stamp);
			}

			remember(true);
			setState("on");
		} else {
			setState("off");
		}
	} catch {
		setState("unsupported");
	} finally {
		refreshing = false;
	}
}

function start() {
	if (started) return;

	started = true;
	void refreshPush();

	// Coming back from the phone's settings (or changing the permission from the address bar)
	// is noticed straight away, with no page reload.
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "visible") void refreshPush();
	});

	navigator.permissions
		?.query({ name: "notifications" })
		.then((status) => {
			status.onchange = () => void refreshPush();
		})
		.catch(() => {});
}

// ---- actions ----------------------------------------------------------------------------------

// What went wrong on the server, in words the owner of the site can act on.
function serverReason(status: number, reason?: string) {
	if (reason === "no-service-key") {
		return "Ο server δεν έχει ρυθμιστεί: λείπει το SUPABASE_SERVICE_ROLE_KEY στο Vercel";
	}

	if (reason === "table-missing") {
		return "Λείπει ο πίνακας push_subscriptions: τρέξε το supabase/changes-2026-11-02.sql";
	}

	if (reason === "save-failed") return "Ο server δεν μπόρεσε να αποθηκεύσει τη συσκευή";

	if (reason === "invalid") return "η συσκευή έστειλε στοιχεία που δεν έγιναν δεκτά (400)";

	if (reason === "cross-origin") return "το site άνοιξε από διαφορετική διεύθυνση (403)";

	if (reason === "throttled") return "πολλά αιτήματα από το ίδιο δίκτυο, δοκίμασε σε λίγο (429)";

	return `ο server απάντησε ${status}`;
}

export async function enablePush() {
	if (!PUBLIC_KEY) return;

	setState("busy");

	try {
		const permission = await Notification.requestPermission();

		if (permission !== "granted") {
			setState(permission === "denied" ? "denied" : "off");

			// the visitor said no (or the browser did): show how to change that
			if (permission === "denied") openGuide("denied");

			return;
		}

		const registration = await readyRegistration();
		const subscription =
			(await registration.pushManager.getSubscription()) ?? (await subscribeNow(registration));

		const chosen = storedTopics();
		const response = await post("/api/push/subscribe", {
			...subscription.toJSON(),
			...(chosen ? { topics: chosen } : {}),
		});

		if (!response.ok) {
			// the phone is subscribed but the site could not save it: undo, so nothing is half-done
			await subscription.unsubscribe().catch(() => {});

			const data = (await response.json().catch(() => ({}))) as { reason?: string };

			throw new Error(serverReason(response.status, data.reason));
		}

		markSynced(syncStamp(subscription.endpoint, chosen));
		remember(true);
		setState("on");
		announceEnabled();
	} catch (error) {
		setState(
			"off",
			`Δεν ήταν δυνατή η ενεργοποίηση (${error instanceof Error ? error.message : "άγνωστο σφάλμα"}).`,
		);
	}
}

export async function disablePush() {
	setState("busy");

	try {
		const registration = await readyRegistration();
		const subscription = await registration.pushManager.getSubscription();

		if (subscription) {
			await post("/api/push/unsubscribe", subscription.toJSON()).catch(() => {});
			await subscription.unsubscribe();
		}
	} catch {
	} finally {
		remember(false);
		setState("off");
	}
}

export type TestOutcome = "sent" | "gone" | "no-server-keys" | "failed" | "error";

/** Asks the server to send this device a test notification, so the visitor can see it works. */
export async function sendTestPush(): Promise<TestOutcome> {
	try {
		const registration = await readyRegistration();
		const subscription = await registration.pushManager.getSubscription();

		if (!subscription) return "gone";

		const response = await post("/api/push/test", { endpoint: subscription.endpoint });
		const data = (await response.json().catch(() => ({}))) as { result?: string; error?: string };

		if (data.error === "no-keys") return "no-server-keys";

		if (data.result === "gone") {
			await subscription.unsubscribe().catch(() => {});
			setState("off");

			return "gone";
		}

		return data.result === "sent" ? "sent" : "failed";
	} catch {
		return "error";
	}
}

// ---- hooks ------------------------------------------------------------------------------------

export function usePush() {
	const state = useSyncExternalStore(
		stateStore.subscribe,
		stateStore.get,
		() => "checking" as PushState,
	);
	const error = useSyncExternalStore(errorStore.subscribe, errorStore.get, () => "");

	useEffect(start, []);

	return { state, error };
}

// ---- the guide (what to do when notifications are blocked) -----------------------------------

export type GuideKind = "denied" | "ios-install" | "not-arriving";

const guideStore = createStore<GuideKind | null>(null);

export const openGuide = (kind: GuideKind) => guideStore.set(kind);
export const closeGuide = () => guideStore.set(null);

export function useGuide() {
	return useSyncExternalStore(guideStore.subscribe, guideStore.get, () => null);
}

// ---- in-app messages: a push that arrives while the site is open, and "just enabled" ---------

// ---- the settings panel -------------------------------------------------------------------------

const settingsStore = createStore(false);

export const openSettings = () => settingsStore.set(true);
export const closeSettings = () => settingsStore.set(false);

export function useSettingsOpen() {
	return useSyncExternalStore(settingsStore.subscribe, settingsStore.get, () => false);
}

export type InAppMessage = {
	id: number;
	kind: "push";
	title: string;
	body: string;
	url?: string;
};

let nextId = 1;
const messagesStore = createStore<InAppMessage[]>([]);

export function pushMessage(message: Omit<InAppMessage, "id">) {
	const others = messagesStore.get().filter((m) => m.kind !== message.kind);

	messagesStore.set([...others, { ...message, id: nextId++ }]);
}

export function dismissMessage(id: number) {
	messagesStore.set(messagesStore.get().filter((m) => m.id !== id));
}

// Right after turning notifications on, the panel opens so the visitor picks what to receive.
function announceEnabled() {
	openSettings();
}

const EMPTY_MESSAGES: InAppMessage[] = [];

export function useMessages() {
	return useSyncExternalStore(messagesStore.subscribe, messagesStore.get, () => EMPTY_MESSAGES);
}

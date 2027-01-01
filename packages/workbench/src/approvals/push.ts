import type { PushAnswer } from "./approvals.js";

/**
 * Notifications of this browser (#561). An iPhone or iPad offers them only to a page on the Home Screen, so there the
 * page first says how to put it there.
 */
export type PushSupport = "yes" | "home-screen" | "insecure" | "no";

export interface PushBrowser {
  support(): PushSupport;
  permission(): NotificationPermission;
  /** The address of this browser at its push service, when it has one. */
  endpoint(): Promise<string | null>;
  /** Asks the person and subscribes; null when they said no. Call it right from a click. */
  subscribe(publicKey: string): Promise<PushSubscriptionJSON | null>;
  unsubscribe(): Promise<void>;
}

const bytesOf = (key: string) =>
  Uint8Array.from(atob(key.replace(/-/gu, "+").replace(/_/gu, "/")), (c) => c.charCodeAt(0));

/** The id the server gives a device: the SHA-256 of its address. */
export async function deviceIdOf(endpoint: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replace(/\+/gu, "-")
    .replace(/\//gu, "_")
    .replace(/=+$/u, "");
}

const HERE = "basis-app.push-device";
const storage = () => {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
};
/** This browser keeps the id it has at the server, so that it finds itself there after it lost its address. */
const remembered = () => storage()?.getItem(HERE) ?? null;
export function rememberPushDevice(id: string | null): void {
  if (id) storage()?.setItem(HERE, id);
  else storage()?.removeItem(HERE);
}

/** Where a browser stands: its id at the server (null: never switched on) and what the server answered. */
export interface PushState {
  readonly answer: PushAnswer;
  readonly here: string | null;
}

type Send = (url: string, method?: string, body?: unknown) => Promise<Response>;

/** Subscribes this browser and tells the server; false when the person said no. Call it right from a click. */
export async function switchPushOn(
  push: PushBrowser,
  send: Send,
  api: string,
  { answer, here }: PushState,
): Promise<boolean> {
  const subscription = await push.subscribe(answer.publicKey);
  if (!subscription) return false;
  const response = await send(api, "POST", {
    ...subscription,
    ...(here ? { replaces: here } : {}),
  });
  if (!response.ok) throw new Error(String(response.status));
  if (subscription.endpoint) rememberPushDevice(await deviceIdOf(subscription.endpoint));
  return true;
}

async function stateOf(push: PushBrowser, send: Send, api: string): Promise<PushState> {
  const response = await send(api);
  if (!response.ok) throw new Error(String(response.status));
  const answer = (await response.json()) as PushAnswer;
  if (push.support() !== "yes") return { answer, here: null };
  const endpoint = await push.endpoint();
  const now = endpoint ? await deviceIdOf(endpoint) : null;
  const before = remembered();
  const known = (id: string | null) =>
    id !== null && [...answer.devices, ...(answer.lost ?? [])].some((d) => d.id === id);
  return { answer, here: known(now) ? now : known(before) ? before : null };
}

const renewing = new WeakMap<PushBrowser, Promise<PushState>>();

/**
 * Reads where this browser stands and, when it had notifications on and lost them, switches them on again without a
 * question, as long as the browser still allows them. A device the person switched off or removed stays off. An app
 * calls it when a signed-in person opens it; `ApprovalsPage` does so by itself.
 */
export function renewPush(push: PushBrowser, send: Send, api = "/api/push"): Promise<PushState> {
  const work = async () => {
    const state = await stateOf(push, send, api);
    const { answer, here } = state;
    if (!here) return state;
    const endpoint = await push.endpoint();
    const works =
      answer.devices.some((d) => d.id === here) &&
      endpoint !== null &&
      (await deviceIdOf(endpoint)) === here;
    if (works) {
      rememberPushDevice(here);
      return state;
    }
    if (push.permission() !== "granted") return state;
    try {
      if (!(await switchPushOn(push, send, api, state))) return state;
    } catch {
      // The page shows it as lost, with the button to switch it on again.
      return state;
    }
    return stateOf(push, send, api);
  };
  // Two at once would take each other's subscription away.
  const running = renewing.get(push) ?? work().finally(() => renewing.delete(push));
  renewing.set(push, running);
  return running;
}

export function browserPush(worker = "/push-worker.js"): PushBrowser {
  const existing = async () => {
    const registration = await navigator.serviceWorker?.getRegistration("/");
    return (await registration?.pushManager?.getSubscription()) ?? null;
  };
  return {
    support() {
      if (!isSecureContext) return "insecure";
      if ("Notification" in window && "serviceWorker" in navigator && "PushManager" in window)
        return "yes";
      // An iPad calls itself a Mac; only the touch screen tells them apart.
      const apple =
        /iPhone|iPad/u.test(navigator.userAgent) ||
        (/Macintosh/u.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
      const standalone = (navigator as { standalone?: boolean }).standalone === true;
      return apple && !standalone ? "home-screen" : "no";
    },
    permission: () => ("Notification" in window ? Notification.permission : "default"),
    endpoint: async () => (await existing())?.endpoint ?? null,
    async subscribe(publicKey) {
      // First of all: Safari asks only as the direct answer to a click.
      if ((await Notification.requestPermission()) !== "granted") return null;
      await navigator.serviceWorker.register(worker, { scope: "/" });
      const { pushManager } = await navigator.serviceWorker.ready;
      // One made for another key of the app would be refused.
      await (await pushManager.getSubscription())?.unsubscribe();
      const subscription = await pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: bytesOf(publicKey),
      });
      return subscription.toJSON();
    },
    async unsubscribe() {
      await (await existing())?.unsubscribe();
    },
  };
}

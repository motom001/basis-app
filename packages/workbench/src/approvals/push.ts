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

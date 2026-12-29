import type { Handler } from "../http/node.js";

/**
 * What a browser needs to put the app on the Home Screen and to show its notifications (#561): the web app manifest,
 * the icons and the service worker. Nothing here is private; a phone fetches it without a session.
 *
 * The page links it: `<link rel="manifest" href="/app.webmanifest">` and
 * `<link rel="apple-touch-icon" href="/app-icon-192.png">`.
 */
export interface WebAppOptions {
  name: string;
  /** The page the icon opens, for example `/workbench`. */
  start: string;
  /** PNG icons by size; iPhones and iPads take the one the page links, Android wants 192 and 512. */
  icons: Readonly<Record<number, Uint8Array>>;
  /** Behind the icon while the app opens. */
  background: string;
}

export const WEB_APP_MANIFEST = "/app.webmanifest";
export const PUSH_WORKER = "/push-worker.js";
export const webAppIcon = (size: number) => `/app-icon-${size}.png`;

/** Shows a message of `WebPush` and opens its page; browsers with Declarative Web Push do that without it. */
const WORKER = `"use strict";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data.json().notification || {};
  } catch {}
  event.waitUntil(
    self.registration.showNotification(message.title || self.location.host, {
      body: message.body,
      tag: message.tag,
      lang: message.lang,
      icon: "/app-icon-192.png",
      data: { navigate: message.navigate },
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const to = new URL(event.notification.data?.navigate || "/", self.location.origin);
  if (to.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
      const open = windows.find((w) => new URL(w.url).pathname === to.pathname) || windows[0];
      if (!open) return self.clients.openWindow(to.href);
      await open.focus();
      return open.navigate(to.href).catch(() => self.clients.openWindow(to.href));
    }),
  );
});
`;

export function webAppRoutes(options: WebAppOptions): Handler {
  const sizes = Object.keys(options.icons).map(Number);
  const manifest = JSON.stringify({
    id: "/",
    name: options.name,
    short_name: options.name,
    start_url: options.start,
    scope: "/",
    display: "standalone",
    background_color: options.background,
    theme_color: options.background,
    icons: sizes.map((n) => ({ src: webAppIcon(n), sizes: `${n}x${n}`, type: "image/png" })),
  });
  const files = new Map<string, { type: string; body: string | Uint8Array; cache: string }>([
    [WEB_APP_MANIFEST, { type: "application/manifest+json", body: manifest, cache: "no-cache" }],
    // Always asked for again, so that a new version of the app brings its worker.
    [PUSH_WORKER, { type: "text/javascript; charset=utf-8", body: WORKER, cache: "no-cache" }],
    ...sizes.map(
      (n) =>
        [
          webAppIcon(n),
          { type: "image/png", body: options.icons[n]!, cache: "public, max-age=86400" },
        ] as const,
    ),
  ]);
  return async (request) => {
    if (request.method !== "GET" && request.method !== "HEAD") return null;
    const file = files.get(new URL(request.url).pathname);
    if (!file) return null;
    return new Response(
      request.method === "HEAD"
        ? null
        : typeof file.body === "string"
          ? file.body
          : new Uint8Array(file.body),
      {
        headers: {
          "content-type": file.type,
          "cache-control": file.cache,
          "x-content-type-options": "nosniff",
        },
      },
    );
  };
}

import type { RequestInfo } from "../http/node.js";

/**
 * What every server page needs to answer: the session cookie, the strict headers, the same-origin check for
 * forms, redirects and form bodies. Shared by `pageRoutes` and the account pages.
 */

const COOKIE = "bas_session";
const SECURE_COOKIE = "__Host-bas_session";
export const CSP =
  "default-src 'none'; style-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'";

export function cookieName(info: RequestInfo): string {
  return info.https ? SECURE_COOKIE : COOKIE;
}

export function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return undefined;
}

export function sessionCookie(info: RequestInfo, value: string, maxAgeSeconds: number): string {
  const secure = info.https ? "; Secure" : "";
  return `${cookieName(info)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

/**
 * While an admin is signed in as another person (#347), the admin's own session cookie waits in this one, so that
 * "Back to my own account" brings it back. Same flags as the session cookie.
 */
export function backCookieName(info: RequestInfo): string {
  return `${cookieName(info)}_back`;
}

export function backCookie(info: RequestInfo, value: string, maxAgeSeconds: number): string {
  const secure = info.https ? "; Secure" : "";
  return `${backCookieName(info)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

/** True when a form was sent from this site. */
export function sameOrigin(req: Request, info: RequestInfo): boolean {
  const origin = req.headers.get("origin");
  const site = req.headers.get("sec-fetch-site");
  // A page with a no-referrer policy (for example an app's own) makes browsers send `Origin: null`.
  if (origin === "null") return site === "same-origin";
  if (origin !== null) return origin === info.origin;
  return site === null || site === "same-origin" || site === "none";
}

/** A path on this site, never another site (`//evil`, `/\evil`). */
export function localPath(value: string | null, fallback: string): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return fallback;
  }
  return value;
}

export function page(status: number, body: string, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": CSP,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin",
      ...headers,
    },
  });
}

export function redirect(location: string, headers: Record<string, string> = {}): Response {
  return new Response(null, {
    status: 303,
    headers: { Location: location, "Cache-Control": "no-store", ...headers },
  });
}

export async function readForm(req: Request): Promise<URLSearchParams> {
  const type = req.headers.get("content-type") ?? "";
  if (!type.startsWith("application/x-www-form-urlencoded")) return new URLSearchParams();
  const body = await req.text();
  return new URLSearchParams(body.length > 16_384 ? "" : body);
}

/** `/auth/` → `/auth`; nothing → "". */
export function normalBase(base: string | undefined): string {
  let b = (base ?? "").trim();
  let end = b.length;
  while (end > 0 && b[end - 1] === "/") end--;
  b = b.slice(0, end);
  if (b && !/^\/[\w.~-]+(\/[\w.~-]+)*$/u.test(b)) throw new TypeError(`Not a path: ${base}`);
  return b;
}

/** The path inside `base`, or null when the request is not under it. */
export function withinBase(path: string, base: string): string | null {
  if (!base) return path;
  if (path === base) return "/";
  return path.startsWith(`${base}/`) ? path.slice(base.length) : null;
}

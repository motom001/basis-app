import type { RequestInfo } from "./node.js";

const READS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Does a request that changes something with the browser's sign-in come from a page of this app? Another
 * site, another port and another subdomain are not this app. Requests without a cookie (a key, an AI
 * connector, another server) and reading ones always pass.
 *
 * The browser says it itself (`Sec-Fetch-Site`). It leaves that out on plain http; then the host in
 * `Origin` counts. A program that sends neither is no browser page.
 */
export function fromThisSite(request: Request, info: Pick<RequestInfo, "origin">): boolean {
  if (READS.has(request.method)) return true;
  if (!request.headers.has("cookie") || request.headers.has("authorization")) return true;
  const site = request.headers.get("sec-fetch-site");
  if (site !== null) return site === "same-origin" || site === "none";
  const origin = request.headers.get("origin");
  if (origin === null) return true;
  try {
    return new URL(origin).host === new URL(info.origin).host;
  } catch {
    return false;
  }
}

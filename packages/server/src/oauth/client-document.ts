import { BlockList, isIP } from "node:net";
import { goodRedirect } from "./redirects.js";

/**
 * Client ID metadata documents (MCP authorization 2025-11-25, draft-ietf-oauth-client-id-metadata-document):
 * the `client_id` is an https address, and the document there names the app and its return addresses. The
 * server reads it itself, so the address is checked before it is fetched: https only, a path, no addresses of
 * this computer or the local network written as numbers, at most 5 KiB, 5 seconds and no redirects.
 *
 * A host name that resolves to a private address is not caught here (that needs the resolver); installations
 * that must rule this out leave metadata documents off or put an egress filter in front.
 */

/** Reads a document; returns the parsed JSON or throws. Tests pass their own. */
export type FetchDocument = (url: string) => Promise<unknown>;

const MAX_BYTES = 5 * 1024;

const PRIVATE = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
] as const) {
  PRIVATE.addSubnet(net, bits, "ipv4");
}
PRIVATE.addSubnet("::", 127, "ipv6");
PRIVATE.addSubnet("fc00::", 7, "ipv6");
PRIVATE.addSubnet("fe80::", 10, "ipv6");

/** True when `id` may be a metadata document address: https, a path, not a local host. */
export function isDocumentId(id: string): boolean {
  if (id.length > 500 || !id.startsWith("https://")) return false;
  let url: URL;
  try {
    url = new URL(id);
  } catch {
    return false;
  }
  if (url.username || url.password || url.hash || url.pathname === "/") return false;
  const host = url.hostname.replace(/^\[|\]$/gu, "").toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return false;
  const family = isIP(host);
  if (family !== 0 && PRIVATE.check(host, family === 4 ? "ipv4" : "ipv6")) return false;
  return true;
}

/** Fetches a document with the limits above. */
export const fetchDocument: FetchDocument = async (url) => {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(5000),
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`Status ${response.status}`);
  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES) throw new Error("Too large");
  const reader = response.body?.getReader();
  if (!reader) throw new Error("No body");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new Error("Too large");
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
};

export interface ClientDocument {
  name: unknown;
  redirectUris: string[];
}

/** Checks a fetched document against its address; throws with a short reason. */
export function readDocument(id: string, data: unknown): ClientDocument {
  const d = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
  if (d.client_id !== id) throw new Error("client_id does not match the address");
  const uris = d.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0 || uris.length > 10 || !uris.every(goodRedirect)) {
    throw new Error("redirect_uris");
  }
  const method = d.token_endpoint_auth_method ?? "none";
  if (method !== "none") throw new Error("Only public apps (token_endpoint_auth_method none)");
  if ("client_secret" in d || "client_secret_expires_at" in d) throw new Error("No secrets");
  return { name: d.client_name, redirectUris: uris };
}

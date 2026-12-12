/**
 * Return addresses of apps (taken over from DomusVox `oauth.ts`). An app may take the code back to https, to a
 * loopback address on this computer (any port, RFC 8252 7.3), or to its own scheme.
 */

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const BAD_SCHEMES = new Set(["javascript:", "data:", "file:", "vbscript:", "blob:", "about:"]);

/** The callback of claude.ai and Claude Desktop for custom connectors. */
export const CLAUDE_CALLBACK = "https://claude.ai/api/mcp/auth_callback";

function parse(uri: string): URL | null {
  try {
    return new URL(uri);
  } catch {
    return null;
  }
}

/** True for an address an app may register: https, a loopback, or an app's own scheme. No fragment, no user. */
export function goodRedirect(uri: unknown): uri is string {
  if (typeof uri !== "string" || uri.length > 500) return false;
  const url = parse(uri);
  if (!url || url.hash !== "" || url.username !== "" || url.password !== "") return false;
  if (url.protocol === "https:") return true;
  if (url.protocol === "http:") return LOOPBACK.has(url.hostname);
  return !BAD_SCHEMES.has(url.protocol) && /^[a-z][a-z0-9+.-]*:$/u.test(url.protocol);
}

export function isLoopback(uri: string): boolean {
  const url = parse(uri);
  return url !== null && url.protocol === "http:" && LOOPBACK.has(url.hostname);
}

/** Exact match, and on a loopback any port (Claude Code picks one per session). */
export function redirectMatches(registered: string, given: string): boolean {
  if (registered === given) return true;
  const a = parse(registered);
  const b = parse(given);
  return (
    a !== null &&
    b !== null &&
    isLoopback(registered) &&
    b.protocol === "http:" &&
    a.hostname === b.hostname &&
    a.pathname === b.pathname &&
    a.search === b.search
  );
}

/** True when `uri` fits one of the allowed addresses; null allows every good address. */
export function redirectAllowed(uri: string, allowed: readonly string[] | null): boolean {
  if (!goodRedirect(uri)) return false;
  return allowed === null || allowed.some((a) => redirectMatches(a, uri));
}

/** What the consent page names as the app's home, for example `claude.ai`. */
export function hostOf(uri: string): string {
  const url = parse(uri);
  if (!url) return uri;
  return url.host || url.protocol.replace(/:$/u, "");
}

/** Adds query parameters to a return address. */
export function withParams(uri: string, params: Record<string, string | undefined>): string {
  const url = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, v);
  return url.href;
}

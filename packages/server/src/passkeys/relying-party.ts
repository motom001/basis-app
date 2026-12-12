// From Ablago (motom001/dms), server/src/anmeldung/passkeys.ts.

/** Relying party: whom a passkey belongs to. */
export interface RelyingParty {
  /** The host name; a passkey works only there. */
  rpId: string;
  /** `https://host[:port]`, the origin the browser must report. */
  origin: string;
  /** Name the device shows when a passkey is made. */
  name: string;
}

/**
 * The relying party of an address such as `https://app.example.org` or `http://localhost:8080`; null where
 * passkeys do not work: without HTTPS (except `localhost`) or with an IP address (an RP id must be a name).
 * `httpsOnly` refuses `localhost` over http too (for requirements).
 */
export function relyingParty(
  address: string | null | undefined,
  name: string,
  httpsOnly = false,
): RelyingParty | null {
  if (!address) return null;
  let u: URL;
  try {
    u = new URL(address);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  const local = host === "localhost" || host.endsWith(".localhost");
  if (u.protocol !== "https:" && !(u.protocol === "http:" && local && !httpsOnly)) return null;
  if (/^[\d.]+$/u.test(host) || host.includes(":") || host.startsWith("[")) return null;
  return { rpId: host, origin: u.origin, name: name || host };
}

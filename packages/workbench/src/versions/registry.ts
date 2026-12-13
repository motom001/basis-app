/**
 * The newest version of an app's image on its channel, from the registry (#266). The shared image workflow
 * of basis-app writes the OCI annotation `org.opencontainers.image.version` on the image index, so one manifest
 * request answers it: no layer is downloaded and no account is needed for a public image.
 */

/** The channel of a version: `1.2.3-next.202612131900` is "next", `1.2.3-beta.4` "beta", `1.2.3` "latest". */
export function channelOf(version: string): "next" | "beta" | "latest" {
  if (/-next\./u.test(version)) return "next";
  if (/-beta(\.|$)/u.test(version)) return "beta";
  return "latest";
}

const INDEX = [
  "application/vnd.oci.image.index.v1+json",
  "application/vnd.docker.distribution.manifest.list.v2+json",
  "application/vnd.oci.image.manifest.v1+json",
].join(", ");

/** `ghcr.io/owner/name` → host and repository path. */
function parseImage(image: string): { host: string; path: string } {
  const at = image.indexOf("/");
  if (at < 1) throw new TypeError(`Not an image with registry: ${image}`);
  return { host: image.slice(0, at), path: image.slice(at + 1) };
}

/** `Bearer realm="…",service="…",scope="…"` → the URL of the anonymous token. */
function tokenUrl(challenge: string): string | null {
  if (!/^Bearer\s/iu.test(challenge)) return null;
  const params = new Map<string, string>();
  for (const m of challenge.matchAll(/(\w+)="([^"]*)"/gu)) params.set(m[1]!, m[2]!);
  const realm = params.get("realm");
  if (!realm?.startsWith("https://")) return null;
  const url = new URL(realm);
  for (const key of ["service", "scope"]) {
    const value = params.get(key);
    if (value) url.searchParams.set(key, value);
  }
  return url.toString();
}

export interface RegistryVersionOptions {
  /** The image without tag, e.g. `ghcr.io/motom001/custoshome`. */
  readonly image: string;
  /** The running version; its channel names the tag to look at. */
  readonly version: string;
  readonly fetch?: typeof fetch;
  /** How long an answer is kept, so the overview does not ask the registry on every visit. Default 6 h. */
  readonly keepMs?: number;
  readonly timeoutMs?: number;
  readonly now?: () => number;
}

/**
 * The version on the image's channel tag, or null when the index carries none. Throws when the registry cannot
 * be asked; the overview then says "check failed". Answers, failures included, are kept for `keepMs` (failures
 * 10 minutes).
 */
export function registryLatestVersion(
  options: RegistryVersionOptions,
): () => Promise<string | null> {
  const { host, path } = parseImage(options.image);
  const tag = channelOf(options.version);
  const get = options.fetch ?? ((...a) => fetch(...a));
  const keep = options.keepMs ?? 6 * 60 * 60 * 1000;
  const ms = options.timeoutMs ?? 8000;
  const now = options.now ?? (() => Date.now());
  const url = `https://${host}/v2/${path}/manifests/${tag}`;
  let kept: { until: number; value: string | null } | { until: number; error: unknown } | null =
    null;

  async function ask(): Promise<string | null> {
    const headers: Record<string, string> = { accept: INDEX };
    let response = await get(url, { headers, signal: AbortSignal.timeout(ms) });
    if (response.status === 401) {
      const token = tokenUrl(response.headers.get("www-authenticate") ?? "");
      if (!token) throw new Error(`${host}: sign-in needed`);
      const answer = await get(token, { signal: AbortSignal.timeout(ms) });
      if (!answer.ok) throw new Error(`${host}: no token (${String(answer.status)})`);
      const body = (await answer.json()) as { token?: string; access_token?: string };
      const bearer = body.token ?? body.access_token;
      if (!bearer) throw new Error(`${host}: no token`);
      response = await get(url, {
        headers: { ...headers, authorization: `Bearer ${bearer}` },
        signal: AbortSignal.timeout(ms),
      });
    }
    if (!response.ok) throw new Error(`${host}: ${String(response.status)} for ${path}:${tag}`);
    const index = (await response.json()) as { annotations?: Record<string, string> };
    return index.annotations?.["org.opencontainers.image.version"] ?? null;
  }

  return async () => {
    if (kept && kept.until > now()) {
      if ("error" in kept) throw kept.error;
      return kept.value;
    }
    try {
      const value = await ask();
      kept = { until: now() + keep, value };
      return value;
    } catch (error) {
      kept = { until: now() + 10 * 60 * 1000, error };
      throw error;
    }
  };
}

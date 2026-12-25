/**
 * Fetching catalogues and archives over HTTPS with limits on size, time and redirects.
 * From Ablago (motom001/dms), path server/src/pakete/verwaltung/abruf.ts.
 */

export const KB = 1024;
export const MB = 1024 * KB;
/** Largest package archive. */
export const ARCHIVE_MAX = 128 * MB;
/** Catalogue, signature and key are small: no JSON of 128 MB. */
export const SMALL_MAX = 10 * MB;
const REDIRECTS_MAX = 5;

/** Why a fetch failed; `status` is the HTTP status when there was one (404/410: the file is missing). */
export class FetchError extends Error {
  constructor(
    readonly key: string,
    readonly values: Record<string, string> = {},
    readonly status?: number,
    options?: ErrorOptions,
  ) {
    super(`${key} ${JSON.stringify(values)}`, options);
  }
}

export interface FetchOptions {
  max?: number;
  /** For tests: a fetch in place of the global one. */
  fetch?: typeof globalThis.fetch;
  /** `User-Agent` of the request; default `basis-app-packages`. */
  userAgent?: string;
  /** Until the headers arrive. */
  headerTimeoutMs?: number;
  /** For the whole transfer. */
  totalTimeoutMs?: number;
}

const local = (u: URL) =>
  u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);

/**
 * Fetches an address: HTTPS only (HTTP for localhost). Follows redirects itself, at most five, and only to HTTPS.
 * Reads piece by piece and stops as soon as the size limit is passed.
 */
export async function fetchBytes(url: string, o: FetchOptions = {}): Promise<Uint8Array> {
  const max = o.max ?? ARCHIVE_MAX;
  const doFetch = o.fetch ?? globalThis.fetch;
  let u = new URL(url);
  if (u.protocol !== "https:" && !local(u)) throw new FetchError("fetch.httpsOnly", { url });
  const all = new AbortController();
  const clock = setTimeout(
    () => all.abort(new FetchError("fetch.timeLimit", { url })),
    o.totalTimeoutMs ?? 300_000,
  );
  try {
    for (let n = 0; ; n++) {
      const head = new AbortController();
      const headClock = setTimeout(
        () => head.abort(new FetchError("fetch.noAnswer", { url })),
        o.headerTimeoutMs ?? 20_000,
      );
      let r: Response;
      try {
        r = await doFetch(u, {
          signal: AbortSignal.any([head.signal, all.signal]),
          redirect: "manual",
          headers: { "user-agent": o.userAgent ?? "basis-app-packages" },
        });
      } finally {
        clearTimeout(headClock);
      }
      const location = r.headers.get("location");
      if (r.status >= 300 && r.status < 400 && location) {
        await r.body?.cancel().catch(() => {});
        if (n >= REDIRECTS_MAX) throw new FetchError("fetch.tooManyRedirects", { url });
        const target = new URL(location, u);
        if (target.protocol !== "https:")
          throw new FetchError("fetch.redirectNotHttps", { url, target: target.href });
        u = target;
        continue;
      }
      if (!r.ok) {
        await r.body?.cancel().catch(() => {});
        throw new FetchError(
          "fetch.status",
          { url, status: String(r.status), reason: r.statusText },
          r.status,
        );
      }
      const tooLarge = (size: number) =>
        new FetchError("fetch.tooLarge", { url, max: String(max), size: String(size) });
      const length = Number(r.headers.get("content-length") ?? Number.NaN);
      if (length > max) {
        await r.body?.cancel().catch(() => {});
        throw tooLarge(length);
      }
      const pieces: Uint8Array[] = [];
      let total = 0;
      if (r.body)
        for await (const s of r.body as unknown as AsyncIterable<Uint8Array>) {
          total += s.length;
          if (total > max) {
            all.abort();
            throw tooLarge(total);
          }
          pieces.push(s);
        }
      const out = new Uint8Array(total);
      let at = 0;
      for (const p of pieces) {
        out.set(p, at);
        at += p.length;
      }
      return out;
    }
  } catch (e) {
    // The request, a transfer that breaks off, or a redirect to an invalid address.
    if (e instanceof FetchError) throw e;
    throw new FetchError("fetch.failed", { url, reason: (e as Error).message }, undefined, {
      cause: e,
    });
  } finally {
    clearTimeout(clock);
  }
}

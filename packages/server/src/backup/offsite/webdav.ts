// From Ablago (motom001/dms), package "Backup target WebDAV" as described in docs/handbuch/admin/docs/sicherung-ausser-haus.md.
/**
 * The built-in WebDAV target on `fetch`: PROPFIND (Depth 1) to list, PUT to store, GET to read back, DELETE, MKCOL to
 * create the folder. Basic auth; HTTPS required unless the host is in the home network; redirects are never followed
 * (the credentials go only to the address the admin entered).
 */
import { inHomeNetwork } from "../../oidc/id-token.js";
import { OffsiteError, withoutCredentials, type OffsiteTarget, type RemoteFile } from "./ports.js";

export interface WebdavConfig {
  /** Address of the WebDAV root or share, e.g. `https://cloud.example.org/remote.php/dav/files/sam/`. */
  url: string;
  /** Folder below the address, created when missing, e.g. `backups/app`; empty = the address itself. */
  folder?: string;
  user: string;
  password: string;
}

export interface WebdavOptions {
  /** `fetch` to use (tests); default the global one. */
  fetch?: typeof fetch;
  /** Time limit for listing, creating folders and deleting; default 30 s. Transfers have none. */
  timeoutMs?: number;
}

const FOLDER = /^[\w.\- /]*$/;

/** The address with the folder, ending in `/`; throws an `OffsiteError` when it is not allowed. */
export function webdavFolderUrl(url: string, folder = ""): URL {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    throw new OffsiteError(422, "error.url");
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new OffsiteError(422, "error.url");
  if (u.username || u.password) throw new OffsiteError(422, "error.urlCredentials");
  if (u.protocol === "http:" && !inHomeNetwork(u)) throw new OffsiteError(422, "error.https");
  if (u.search || u.hash) throw new OffsiteError(422, "error.url");
  const parts = folder.split("/").filter((p) => p.trim());
  if (!FOLDER.test(folder) || parts.some((p) => p === "." || p === ".."))
    throw new OffsiteError(422, "error.folder");
  const path = u.pathname.replace(/\/*$/, "/");
  u.pathname = path + parts.map((p) => encodeURIComponent(p.trim())).join("/");
  if (!u.pathname.endsWith("/")) u.pathname += "/";
  return u;
}

const decodeXml = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(Number.parseInt(n, 16)))
    .replace(/&amp;/g, "&");

/** The files directly in `folder` from a PROPFIND (Depth 1) answer; any namespace prefix. */
export function parseMultistatus(xml: string, folder: URL): RemoteFile[] {
  if (!/<(?:[\w-]+:)?multistatus[\s>]/.test(xml)) throw new OffsiteError(502, "target.badList");
  const tag = (block: string, name: string) =>
    new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`).exec(
      block,
    )?.[1];
  const out: RemoteFile[] = [];
  const blocks = xml.split(/<(?:[\w-]+:)?response(?=[\s>])/).slice(1);
  for (const block of blocks) {
    const href = tag(block, "href");
    if (!href) continue;
    let path: string;
    try {
      path = new URL(decodeXml(href.trim()), folder).pathname;
    } catch {
      continue;
    }
    if (/<(?:[\w-]+:)?collection[\s/>]/.test(block)) continue;
    const decoded = (p: string) => {
      try {
        return decodeURIComponent(p);
      } catch {
        return p;
      }
    };
    const dir = decoded(folder.pathname);
    const full = decoded(path);
    if (!full.startsWith(dir)) continue;
    const name = full.slice(dir.length);
    if (!name || name.includes("/")) continue;
    // Several propstat blocks are possible (200 and 404); the values sit in the 200 one.
    const length = tag(block, "getcontentlength")?.trim();
    const size = length && /^\d+$/.test(length) ? Number(length) : null;
    const modified = tag(block, "getlastmodified")?.trim();
    const ms = modified ? Date.parse(modified) : NaN;
    out.push({ name, size, ...(Number.isNaN(ms) ? {} : { modified: new Date(ms).toISOString() }) });
  }
  return out;
}

const PROPFIND_BODY =
  '<?xml version="1.0" encoding="utf-8"?>\n<d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getcontentlength/><d:getlastmodified/></d:prop></d:propfind>';

/** WebDAV as an off-site target. */
export class WebdavTarget implements OffsiteTarget {
  readonly folder: URL;
  private readonly auth: string;
  private readonly fetch: typeof fetch;
  private readonly timeoutMs: number;
  private folderReady = false;

  constructor(
    private readonly config: WebdavConfig,
    options: WebdavOptions = {},
  ) {
    this.folder = webdavFolderUrl(config.url, config.folder);
    this.auth = `Basic ${Buffer.from(`${config.user}:${config.password}`, "utf8").toString("base64")}`;
    this.fetch = options.fetch ?? globalThis.fetch;
    this.timeoutMs = options.timeoutMs ?? 30_000;
  }

  describe(): string {
    return `WebDAV ${withoutCredentials(this.folder.href)}`;
  }

  private fileUrl(name: string): URL {
    if (!/^[\w.-]+$/.test(name) || name.startsWith(".."))
      throw new OffsiteError(422, "error.invalidName");
    return new URL(encodeURIComponent(name), this.folder);
  }

  private async send(
    method: string,
    url: URL,
    init: { headers?: Record<string, string>; body?: RequestInit["body"]; timed?: boolean } = {},
  ): Promise<Response> {
    try {
      return await this.fetch(url, {
        method,
        redirect: "manual",
        headers: { authorization: this.auth, ...init.headers },
        ...(init.body !== undefined ? { body: init.body } : {}),
        ...(init.body instanceof ReadableStream ? { duplex: "half" } : {}),
        ...(init.timed === false ? {} : { signal: AbortSignal.timeout(this.timeoutMs) }),
      } as RequestInit);
    } catch (e) {
      const err = e as Error & { cause?: { code?: string; message?: string } };
      if (err.name === "TimeoutError" || err.name === "AbortError")
        throw new OffsiteError(504, "target.timeout");
      throw new OffsiteError(502, "target.network", {
        message: withoutCredentials(err.cause?.code ?? err.cause?.message ?? err.message ?? "?"),
      });
    }
  }

  /** Throws for an answer that is not a success; `allowed` lists further statuses that are fine. */
  private async expect(res: Response, allowed: number[] = []): Promise<Response> {
    if ((res.status >= 200 && res.status < 300) || allowed.includes(res.status)) return res;
    await res.body?.cancel().catch(() => {});
    if (res.status === 401 || res.status === 403)
      throw new OffsiteError(502, "target.auth", {}, true);
    if (res.status >= 300 && res.status < 400)
      throw new OffsiteError(502, "target.redirect", {}, true);
    if (res.status === 404 || res.status === 409) throw new OffsiteError(502, "target.notFound");
    if (res.status === 507) throw new OffsiteError(507, "target.full");
    throw new OffsiteError(502, "target.status", { status: res.status });
  }

  /** Create the folder (each part below the address) when it is missing. */
  private async ensureFolder(): Promise<void> {
    if (this.folderReady) return;
    const probe = await this.send("PROPFIND", this.folder, {
      headers: { depth: "0", "content-type": "application/xml; charset=utf-8" },
      body: PROPFIND_BODY,
    });
    await probe.body?.cancel().catch(() => {});
    if (probe.status !== 207 && probe.status !== 200) {
      if (probe.status !== 404 && probe.status !== 409) await this.expect(probe);
      const root = webdavFolderUrl(this.config.url);
      const parts = (this.config.folder ?? "").split("/").filter((p) => p.trim());
      let at = root;
      for (const p of parts) {
        at = new URL(`${encodeURIComponent(p.trim())}/`, at);
        // 405: exists already.
        const res = await this.expect(await this.send("MKCOL", at), [405]);
        await res.body?.cancel().catch(() => {});
      }
    }
    this.folderReady = true;
  }

  async test(): Promise<void> {
    await this.ensureFolder();
    const probe = this.fileUrl(".basis-app-test");
    const put = await this.expect(
      await this.send("PUT", probe, {
        headers: { "content-type": "text/plain" },
        body: "basis-app off-site test\n",
      }),
    );
    await put.body?.cancel().catch(() => {});
    // A file drop may not delete; that is fine for the test.
    const del = await this.send("DELETE", probe);
    await del.body?.cancel().catch(() => {});
  }

  async list(): Promise<RemoteFile[]> {
    await this.ensureFolder();
    const res = await this.expect(
      await this.send("PROPFIND", this.folder, {
        headers: { depth: "1", "content-type": "application/xml; charset=utf-8" },
        body: PROPFIND_BODY,
      }),
    );
    return parseMultistatus(await res.text(), this.folder);
  }

  async upload(
    name: string,
    body: ReadableStream<Uint8Array> | Uint8Array,
    size: number,
  ): Promise<void> {
    const url = this.fileUrl(name);
    await this.ensureFolder();
    const res = await this.expect(
      await this.send("PUT", url, {
        headers: { "content-type": "application/octet-stream", "content-length": String(size) },
        body: body as RequestInit["body"],
        timed: false,
      }),
    );
    await res.body?.cancel().catch(() => {});
  }

  async download(name: string): Promise<{ body: ReadableStream<Uint8Array>; size: number | null }> {
    const res = await this.expect(await this.send("GET", this.fileUrl(name), { timed: false }));
    if (!res.body) throw new OffsiteError(502, "target.status", { status: res.status });
    const length = res.headers.get("content-length");
    return { body: res.body, size: length && /^\d+$/.test(length) ? Number(length) : null };
  }

  async remove(name: string): Promise<void> {
    const res = await this.expect(await this.send("DELETE", this.fileUrl(name)), [404]);
    await res.body?.cancel().catch(() => {});
  }
}

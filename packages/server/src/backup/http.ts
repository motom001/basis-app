// From Ablago (motom001/dms), server/src/sicherung/sicherung.routen.ts.
/**
 * HTTP routes of the backup on the Web Fetch types (ADR 0001, decision 1): `handle(request)` answers or returns
 * undefined ("not mine"). JSON in and out, every route only for admins. Default prefix `/api/backup`.
 *
 * Restore with another key (#202): `POST {prefix}/<name>/check-key` `{ key }` checks a key from the emergency sheet
 * (fingerprint and check word) without touching anything; `POST {prefix}/<name>/restore` takes `key` and
 * `keyChoice` (`adopt` | `reencrypt`); the finished run's `result.encryption` says what is readable.
 */
import { Readable } from "node:stream";
import type { Backups } from "./backups.js";
import { BackupError, messageOf, type Actor, type Message } from "./ports.js";
import { localeOf, text, type Locale } from "./texts.js";
import { signInHeaders } from "../http/sign-in.js";

export interface BackupRoutesOptions {
  backups: Backups;
  /** Who is asking; null = not signed in. */
  authenticate(request: Request): Promise<Actor | null>;
  /** Path prefix, default `/api/backup`. */
  prefix?: string;
  /**
   * Was the asker signed in freshly (#202)? When given, a restore and the check of a key from the emergency sheet
   * need it (`requireFresh` of the accounts); without it they are open to every admin as before.
   */
  fresh?(request: Request, actor: Actor): Promise<boolean> | boolean;
  /**
   * The fresh sign-in page (default `/signin/fresh`). Downloading a backup needs a fresh sign-in when `fresh` is
   * given, as in Ablago: a link followed in the browser is sent there and comes back to the file; a `HEAD` or a
   * JSON request gets 403 `error.freshSignIn`, so a page can ask first.
   */
  freshPath?: string;
  /** Routes of the off-site copy (`offsiteRoutes`, #201), asked first; they check sign-in themselves. */
  offsite?: { handle(request: Request): Promise<Response | undefined> };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...signInHeaders(status),
    },
  });

/** Adds `text` (in the language of the request) to every message in a value. */
function withTexts(value: unknown, locale: Locale): unknown {
  if (Array.isArray(value)) return value.map((v) => withTexts(v, locale));
  if (!value || typeof value !== "object") return value;
  const o = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) out[k] = withTexts(v, locale);
  if (
    typeof o.key === "string" &&
    (o.values === undefined || typeof o.values === "object") &&
    Object.keys(o).length <= 3
  )
    out.text = text(locale, o.key as Message["key"], (o.values ?? {}) as Record<string, string>);
  return out;
}

async function body(request: Request): Promise<Record<string, unknown>> {
  const raw = await request.text();
  if (!raw.trim()) return {};
  try {
    const v = JSON.parse(raw) as unknown;
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    /* below */
  }
  throw new BackupError(400, "error.badRequest");
}

/** One byte range of `bytes=a-b`; null = whole file; "bad" = not satisfiable. */
function range(header: string | null, size: number): { start: number; end: number } | null | "bad" {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (!m[1] && !m[2])) return null;
  let start: number;
  let end: number;
  if (!m[1]) {
    start = Math.max(0, size - Number(m[2]));
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  }
  if (start > end || start >= size) return "bad";
  return { start, end };
}

export function backupRoutes(options: BackupRoutesOptions) {
  const prefix = (options.prefix ?? "/api/backup").replace(/\/$/, "");
  const b = options.backups;

  async function route(
    request: Request,
    rest: string,
    actor: Actor,
  ): Promise<Response | undefined> {
    const method = request.method;
    const parts = rest.split("/").filter(Boolean).map(decodeURIComponent);
    // Overview
    if (parts.length === 0 && method === "GET") {
      const list = await b.list();
      return json({
        run: b.currentRun(),
        restore: b.restorer.currentRun(),
        list,
        inZips: await b.inZips(list),
        plan: await b.plan(),
        testPlan: await b.testPlan(),
        storage: await b.storage(),
        status: await b.status(),
      });
    }
    if (parts.length === 1) {
      const [p] = parts;
      if (p === "run" && method === "GET") return json(b.currentRun());
      if (p === "now" && method === "POST") {
        const { run } = await b.create("manual", actor, { reason: (await body(request)).reason });
        return json(run, 202);
      }
      if (p === "plan" && method === "PUT")
        return json(await b.savePlan(await body(request), actor));
      if (p === "test-plan" && method === "PUT")
        return json(await b.saveTestPlan(await body(request), actor));
      if (p === "storage" && method === "GET") return json(await b.storage());
      if (p === "delete" && method === "POST")
        return json(await b.remove((await body(request)).names, actor));
      if (p === "test" && method === "GET") return json(b.restorer.currentRun());
      if (p === "test" && method === "POST") {
        const name = (await body(request)).name;
        const { run } = await b.restorer.startTest(typeof name === "string" ? name : null, actor);
        return json(run, 202);
      }
      if (p === "restore" && method === "GET") return json(b.restorer.currentRun());
    }
    if (parts.length === 2 && parts[0] === "upload" && method === "PUT") {
      const length = Number(request.headers.get("content-length"));
      if (!request.body) throw new BackupError(422, "error.uploadEmpty");
      const entry = await b.receive(
        parts[1] as string,
        request.body as unknown as AsyncIterable<Uint8Array>,
        Number.isFinite(length) && length > 0 ? length : null,
        actor,
      );
      return json(entry, 201);
    }
    // Restore with the key from the emergency sheet (#202): only after a fresh sign-in.
    if (
      parts.length === 2 &&
      method === "POST" &&
      (parts[1] === "restore" || parts[1] === "check-key") &&
      options.fresh &&
      !(await options.fresh(request, actor))
    )
      throw new BackupError(403, "error.freshSignIn");
    if (parts.length === 2 && parts[1] === "check-key" && method === "POST")
      return json(await b.restorer.checkKey(parts[0]!, (await body(request)).key));
    if (parts.length === 2) {
      const [name, what] = parts as [string, string];
      if (what === "reason" && method === "PUT")
        return json({ reason: await b.setReason(name, (await body(request)).reason, actor) });
      if (what === "check" && method === "POST") return json(b.check(name, actor).run, 202);
      if (what === "compare" && method === "POST") {
        const key = (await body(request)).key;
        return json(await b.restorer.compare(name, typeof key === "string" ? key : undefined));
      }
      if (what === "restore" && method === "POST") {
        const { run } = await b.restorer.restore({ ...(await body(request)), name }, actor);
        return json(run, 202);
      }
      if (what === "metadata" && method === "GET") {
        const m = await b.metadataFile(name);
        return new Response(new Uint8Array(m.content), {
          headers: {
            "content-type": "application/json",
            "content-disposition": `attachment; filename="${m.filename}"`,
            "cache-control": "no-store",
          },
        });
      }
      if ((what === "file" || what === "zip") && (method === "GET" || method === "HEAD")) {
        if (options.fresh && !(await options.fresh(request, actor))) {
          const asks =
            method === "HEAD" || (request.headers.get("accept") ?? "").includes("application/json");
          if (asks) throw new BackupError(403, "error.freshSignIn");
          const url = new URL(request.url);
          return new Response(null, {
            status: 303,
            headers: {
              location: `${options.freshPath ?? "/signin/fresh"}?next=${encodeURIComponent(url.pathname + url.search)}`,
              "cache-control": "no-store",
            },
          });
        }
        const f = what === "zip" ? await b.zip(name) : await b.bare(name);
        if (!f) return undefined;
        const r = range(request.headers.get("range"), f.size);
        const ifRange = request.headers.get("if-range");
        const useRange =
          r && r !== "bad" && (!ifRange || (f.etag && ifRange === `"${f.etag}"`)) ? r : null;
        if (r === "bad")
          return new Response(null, {
            status: 416,
            headers: { "content-range": `bytes */${f.size}` },
          });
        const headers: Record<string, string> = {
          "content-type": f.type,
          "content-disposition": `attachment; filename="${f.filename}"`,
          "accept-ranges": "bytes",
          "cache-control": "no-store",
          ...(f.etag ? { etag: `"${f.etag}"` } : {}),
        };
        if (method === "HEAD") {
          headers["content-length"] = String(f.size);
          return new Response(null, { status: 200, headers });
        }
        const stream = f.open(useRange ?? { start: 0, end: f.size - 1 });
        b.record("backup.downloaded", actor, {
          name,
          ...(useRange ? { from: useRange.start, to: useRange.end } : {}),
        });
        if (useRange) {
          headers["content-range"] = `bytes ${useRange.start}-${useRange.end}/${f.size}`;
          headers["content-length"] = String(useRange.end - useRange.start + 1);
        } else headers["content-length"] = String(f.size);
        return new Response(Readable.toWeb(stream) as ReadableStream, {
          status: useRange ? 206 : 200,
          headers,
        });
      }
    }
    return undefined;
  }

  return {
    async handle(request: Request): Promise<Response | undefined> {
      const url = new URL(request.url);
      if (url.pathname !== prefix && !url.pathname.startsWith(`${prefix}/`)) return undefined;
      const own = await options.offsite?.handle(request);
      if (own) return own;
      const locale = localeOf(request.headers.get("accept-language"));
      try {
        const actor = await options.authenticate(request);
        if (!actor) throw new BackupError(401, "error.signIn");
        if (actor.role !== "admin") throw new BackupError(403, "error.adminOnly");
        const response = await route(request, url.pathname.slice(prefix.length), actor);
        if (!response) return undefined;
        if (
          !response.headers.get("content-type")?.startsWith("application/json") ||
          response.status === 204
        )
          return response;
        const data = (await response.json()) as unknown;
        return json(withTexts(data, locale), response.status);
      } catch (e) {
        const m = messageOf(e);
        const status = e instanceof BackupError ? e.status : 500;
        const extra = e instanceof BackupError ? e.extra : {};
        return json(
          withTexts({ error: { ...m, text: text(locale, m.key, m.values) }, ...extra }, locale),
          status,
        );
      }
    },
  };
}

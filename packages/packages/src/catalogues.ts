/**
 * Catalogues and sources: fetch on a button press, check signature and age, the official catalogue, own catalogues
 * with their own key and an ordered key change. Nothing is ever fetched in the background.
 * From Ablago (motom001/dms), paths server/src/pakete/verwaltung/kataloge.ts and paketverwaltung.ts (sources).
 */
import { readCatalogue, CatalogueFormatError, type Catalogue } from "./catalogue.js";
import { PackageError } from "./errors.js";
import { fetchBytes, FetchError, SMALL_MAX } from "./fetch.js";
import type { Actor, AppInfo, Logger, Store, Texts } from "./ports.js";
import type { OriginCheck } from "./publisher.js";
import {
  besides,
  onlyTestKeys,
  projectKeys,
  readPublicKey,
  SIGNATURE_MAX,
  SignatureError,
  signatureFiles,
  timeOf,
  verifySignature,
  type PublicKey,
  type VerifyResult,
} from "./signature.js";
import { packageTexts } from "./texts.js";
import { suggestPackages, type PackageSuggestion, type SuggestOptions } from "./suggest.js";

/** Store keys of this module. */
export const SOURCES_KEY = "packages.sources";
export const CREATED_KEY = "packages.catalogueCreated";
/** At most this many further catalogues. */
export const SOURCES_MAX = 20;
/** A fetched catalogue is reused this long for preview and install. */
export const CATALOGUE_FRESH_MS = 15 * 60_000;

/** A confirmed key of an own catalogue. */
export interface ConfirmedKey {
  pem: string;
  fingerprint: string;
  by: string | null;
  at: string;
}

/** A further catalogue as stored. */
export interface SourceEntry {
  url: string;
  active: boolean;
  by: string | null;
  at: string;
  key?: ConfirmedKey;
  /** Its key changed without an ordered change: locked until an admin confirms the new key. */
  locked?: ConfirmedKey | null;
}

/** A catalogue source as the Workbench shows it. */
export interface Source {
  url: string;
  official: boolean;
  active: boolean;
  by?: string | null;
  at?: string;
  fingerprint?: string | null;
  locked?: { fingerprint: string; since: string } | null;
}

export interface FetchedCatalogue {
  url: string;
  official: boolean;
  catalogue: Catalogue | null;
  check: OriginCheck | null;
  error: string | null;
}

export interface CataloguesOptions {
  store: Store;
  logger: Logger;
  app: AppInfo;
  texts?: Texts;
  /** For tests: fetches an address with a size limit. */
  fetch?: (url: string, max: number) => Promise<Uint8Array>;
  /** For tests: the clock. */
  now?: () => number;
}

const who = (a: Actor) => a.name ?? a.id;

/** Catalogue sources, fetching and signature checks. */
export class Catalogues {
  private readonly t: Texts;
  private readonly cache = new Map<
    string,
    { catalogue: Catalogue; check: OriginCheck; time: number }
  >();

  constructor(private readonly o: CataloguesOptions) {
    this.t = o.texts ?? packageTexts();
  }

  get officialUrl(): string {
    return this.o.app.catalogueUrl;
  }

  private now() {
    return this.o.now?.() ?? Date.now();
  }

  private iso() {
    return new Date(this.now()).toISOString();
  }

  /** Throws a translated PackageError. */
  private fail(
    status: number,
    key: string,
    values: Record<string, string> = {},
    details?: Record<string, unknown>,
  ): never {
    throw new PackageError(status, this.t(key, values), details);
  }

  private async get(url: string, max = SMALL_MAX): Promise<Uint8Array> {
    if (this.o.fetch) return this.o.fetch(url, max);
    return fetchBytes(url, { max });
  }

  private fetchMessage(e: unknown): string {
    if (e instanceof FetchError) return this.t(e.key, e.values);
    return (e as Error).message;
  }

  private async entries(): Promise<SourceEntry[]> {
    return (await this.o.store.get<SourceEntry[]>(SOURCES_KEY)) ?? [];
  }

  private async saveEntries(list: SourceEntry[]) {
    await this.o.store.set(SOURCES_KEY, list);
  }

  private async changeEntry(url: string, change: Partial<SourceEntry>) {
    const list = await this.entries();
    await this.saveEntries(list.map((q) => (q.url === url ? { ...q, ...change } : q)));
  }

  /** The official catalogue and the further ones from the settings. */
  async sources(): Promise<Source[]> {
    const more = (await this.entries()).filter((q) => q.url !== this.officialUrl);
    return [
      { url: this.officialUrl, official: true, active: true },
      ...more.map((q) => ({
        url: q.url,
        official: false,
        active: q.active,
        by: q.by,
        at: q.at,
        fingerprint: q.key?.fingerprint ?? null,
        locked: q.locked ? { fingerprint: q.locked.fingerprint, since: q.locked.at } : null,
      })),
    ];
  }

  /** The public key next to a catalogue; null if none can be fetched. */
  private async keyOf(url: string): Promise<{ key: PublicKey; raw: Uint8Array } | null> {
    let raw: Uint8Array;
    try {
      raw = await this.get(besides(url, signatureFiles(url).key), SIGNATURE_MAX);
    } catch {
      return null;
    }
    try {
      if (raw.length > SIGNATURE_MAX) throw new SignatureError("signature.tooLarge");
      return { key: readPublicKey(Buffer.from(raw).toString("utf8")), raw };
    } catch (e) {
      const err = e as SignatureError;
      return this.fail(422, "catalogue.keyFile", { url, reason: this.t(err.key, err.values) });
    }
  }

  /** The fingerprint must be exactly the one the admin saw and confirmed, as with SSH on first contact. */
  private confirmed(k: PublicKey, fingerprint: unknown) {
    if (String(fingerprint ?? "") === k.fingerprint) return;
    this.fail(
      409,
      fingerprint ? "source.keyDiffers" : "source.confirmKey",
      {},
      {
        key: true,
        fingerprint: k.fingerprint,
      },
    );
  }

  /**
   * Adds a further catalogue. If it publishes a key, the admin must confirm its fingerprint first (409 with the
   * fingerprint to show); never silently.
   */
  async addSource(e: { url?: unknown; fingerprint?: unknown }, by: Actor): Promise<Source[]> {
    let u: URL;
    try {
      u = new URL(String(e.url ?? "").trim());
    } catch {
      return this.fail(422, "source.invalidUrl");
    }
    if (u.protocol !== "https:") this.fail(422, "source.httpsOnly");
    const url = u.toString();
    const list = await this.entries();
    if (url === this.officialUrl || list.some((q) => q.url === url))
      this.fail(409, "source.exists");
    if (list.length >= SOURCES_MAX) this.fail(422, "source.tooMany", { max: String(SOURCES_MAX) });
    const k = await this.keyOf(url);
    if (k) this.confirmed(k.key, e.fingerprint);
    const at = this.iso();
    await this.saveEntries([
      ...list,
      {
        url,
        active: true,
        by: by.id,
        at,
        ...(k ? { key: { pem: k.key.pem, fingerprint: k.key.fingerprint, by: by.id, at } } : {}),
      },
    ]);
    this.o.logger.warn(
      "Package source added",
      {
        by: who(by),
        url,
        key: k ? k.key.fingerprint : "without key",
      },
      "workbench.log.line.source-added",
    );
    return this.sources();
  }

  /** Confirms the key of an own catalogue: after a lock, or when the provider publishes a key later. */
  async confirmSourceKey(
    e: { url?: unknown; fingerprint?: unknown },
    by: Actor,
  ): Promise<Source[]> {
    const url = String(e.url ?? "");
    const q = (await this.entries()).find((x) => x.url === url);
    if (!q) return this.fail(404, "source.notFound");
    const k = await this.keyOf(url);
    if (!k) return this.fail(404, "catalogue.noKey", { url });
    this.confirmed(k.key, e.fingerprint);
    await this.changeEntry(url, {
      key: { pem: k.key.pem, fingerprint: k.key.fingerprint, by: by.id, at: this.iso() },
      locked: null,
    });
    this.cache.delete(url);
    this.o.logger.warn(
      "Catalogue key confirmed",
      {
        by: who(by),
        url,
        key: k.key.fingerprint,
        before: q.key?.fingerprint ?? "without key",
      },
      "workbench.log.line.catalogue-key-confirmed",
    );
    return this.sources();
  }

  async switchSource(e: { url?: unknown; active?: unknown }, by: Actor): Promise<Source[]> {
    const url = String(e.url ?? "");
    const list = await this.entries();
    if (!list.some((q) => q.url === url)) this.fail(404, "source.notFound");
    const active = e.active === true;
    await this.saveEntries(list.map((q) => (q.url === url ? { ...q, active } : q)));
    this.cache.delete(url);
    this.o.logger.warn(
      active ? "Package source switched on" : "Package source switched off",
      {
        by: who(by),
        url,
      },
      active ? "workbench.log.line.source-on" : "workbench.log.line.source-off",
    );
    return this.sources();
  }

  async removeSource(url: string, by: Actor): Promise<Source[]> {
    const list = await this.entries();
    if (!list.some((q) => q.url === url)) this.fail(404, "source.notFound");
    await this.saveEntries(list.filter((q) => q.url !== url));
    this.cache.delete(url);
    this.o.logger.warn(
      "Package source removed",
      { by: who(by), url },
      "workbench.log.line.source-removed",
    );
    return this.sources();
  }

  /** Only the official catalogue and switched-on further ones; nothing else is asked. */
  private async allowed(url: string | undefined): Promise<string> {
    if (!url || url === this.officialUrl) return this.officialUrl;
    if ((await this.sources()).some((q) => q.url === url && q.active)) return url;
    return this.fail(422, "source.notAllowed");
  }

  /** Fetches one catalogue: on a button press, or for a preview and an install. */
  async fetchCatalogue(
    url?: string,
  ): Promise<{ url: string; catalogue: Catalogue; check: OriginCheck; fetched: string }> {
    const u = await this.allowed(url);
    let data: Uint8Array;
    let catalogue: Catalogue;
    try {
      data = await this.get(u, SMALL_MAX);
      catalogue = readCatalogue(JSON.parse(Buffer.from(data).toString("utf8")));
    } catch (e) {
      const reason =
        e instanceof CatalogueFormatError
          ? this.t(e.key, e.values)
          : e instanceof FetchError
            ? this.fetchMessage(e)
            : (e as Error).message;
      return this.fail(502, "catalogue.cannotRead", { reason });
    }
    const check = await this.check(u, data, catalogue);
    this.cache.set(u, { catalogue, check, time: this.now() });
    return { url: u, catalogue, check, fetched: this.iso() };
  }

  /** Normal view: only the official catalogue; extended view: also the switched-on further ones. */
  async fetchAll(all: boolean): Promise<{ catalogues: FetchedCatalogue[]; fetched: string }> {
    const sources = (await this.sources()).filter((q) => q.official || (all && q.active));
    const catalogues = await Promise.all(
      sources.map(async (q): Promise<FetchedCatalogue> => {
        try {
          const k = await this.fetchCatalogue(q.url);
          return {
            url: q.url,
            official: q.official,
            catalogue: k.catalogue,
            check: k.check,
            error: null,
          };
        } catch (e) {
          return {
            url: q.url,
            official: q.official,
            catalogue: null,
            check: null,
            error: (e as Error).message,
          };
        }
      }),
    );
    return { catalogues, fetched: this.iso() };
  }

  /** The catalogue last fetched from a source if at most 15 minutes old, else fetched anew. */
  async recentCatalogue(
    url?: string,
  ): Promise<{ url: string; catalogue: Catalogue; check: OriginCheck }> {
    const u = await this.allowed(url);
    const k = this.cache.get(u);
    if (k && this.now() - k.time < CATALOGUE_FRESH_MS)
      return { url: u, catalogue: k.catalogue, check: k.check };
    const fresh = await this.fetchCatalogue(u);
    return { url: fresh.url, catalogue: fresh.catalogue, check: fresh.check };
  }

  /** The official catalogue last fetched, only with a valid signature; else as if not fetched. */
  officialCatalogue(): Catalogue | undefined {
    const k = this.cache.get(this.officialUrl);
    return k?.check.kind === "project" ? k.catalogue : undefined;
  }

  /** Packages that may fit (#311), from the official catalogue last fetched; none before a fetch. Fetches nothing. */
  suggest<R = unknown>(options: SuggestOptions<R>): PackageSuggestion<R>[] {
    const catalogue = this.officialCatalogue();
    return catalogue ? suggestPackages(catalogue, options) : [];
  }

  private check(url: string, data: Uint8Array, catalogue: Catalogue): Promise<OriginCheck> {
    return url === this.officialUrl
      ? this.checkOfficial(url, data, catalogue)
      : this.checkOwn(url, data, catalogue);
  }

  /**
   * Own catalogue: with a confirmed key a valid signature is required. A new key counts only if signed with the
   * previous one; otherwise the catalogue is locked until an admin confirms the new key.
   */
  private async checkOwn(
    url: string,
    data: Uint8Array,
    catalogue: Catalogue,
  ): Promise<OriginCheck> {
    const files = signatureFiles(url);
    const sig = await this.get(besides(url, files.signature), SIGNATURE_MAX).catch(() => null);
    const q = (await this.entries()).find((x) => x.url === url);
    if (!q?.key) return { kind: "unsigned", official: false, confirm: true };
    if (q.locked)
      this.fail(
        409,
        "catalogue.locked",
        { url, fingerprint: q.locked.fingerprint },
        { locked: true },
      );
    let key = readPublicKey(q.key.pem);
    let change = false;
    let r: VerifyResult = sig
      ? verifySignature(data, sig, [key])
      : { ok: false, reason: "catalogue.signatureMissing", values: { file: files.signature } };
    if (!r.ok) {
      // The signature does not match: maybe the provider changed its key.
      const next = await this.keyOf(url).catch(() => null);
      if (next && next.key.fingerprint !== key.fingerprint) {
        const entry: ConfirmedKey = {
          pem: next.key.pem,
          fingerprint: next.key.fingerprint,
          by: null,
          at: this.iso(),
        };
        const w = await this.get(besides(url, files.keyChange), SIGNATURE_MAX).catch(() => null);
        if (!w || !verifySignature(next.raw, w, [key]).ok) {
          await this.changeEntry(url, { locked: entry });
          this.cache.delete(url);
          this.o.logger.warn(
            "Catalogue key changed: catalogue locked until an admin confirms the new key",
            {
              url,
              before: key.fingerprint,
              now: next.key.fingerprint,
            },
            "workbench.log.line.catalogue-locked",
          );
          this.fail(
            409,
            "catalogue.locked",
            { url, fingerprint: next.key.fingerprint },
            { locked: true },
          );
        }
        // Ordered change: the new key is signed with the previous one.
        await this.changeEntry(url, { key: entry, locked: null });
        this.o.logger.warn(
          "Catalogue key changed in order (new key signed with the previous one)",
          {
            url,
            before: key.fingerprint,
            now: next.key.fingerprint,
          },
          "workbench.log.line.catalogue-key-changed",
        );
        key = next.key;
        change = true;
        if (sig) r = verifySignature(data, sig, [key]);
      }
    }
    const created = r.ok ? await this.created(url, catalogue, true) : null;
    if (!r.ok || !created) {
      const reason = r.ok ? this.t("catalogue.withoutCreated") : this.t(r.reason, r.values);
      this.o.logger.warn(
        "Catalogue signature not valid",
        { url, reason },
        "workbench.log.line.catalogue-invalid",
      );
      return this.fail(502, "catalogue.signatureInvalid", { url, reason });
    }
    return {
      kind: "provider",
      official: false,
      created,
      fingerprint: key.fingerprint,
      ...(change ? { keyChange: true } : {}),
      confirm: false,
    };
  }

  /**
   * Official catalogue: official only with a valid signature of a project key and a time it was built. Without a
   * signature (404/410), when it cannot be fetched, or when it is not valid: not official, the origin must be
   * confirmed. Older catalogues than the newest seen signed are refused even then.
   */
  private async checkOfficial(
    url: string,
    data: Uint8Array,
    catalogue: Catalogue,
  ): Promise<OriginCheck> {
    let sig: Uint8Array;
    try {
      sig = await this.get(besides(url, signatureFiles(url).signature), SIGNATURE_MAX);
    } catch (e) {
      const status = e instanceof FetchError ? e.status : undefined;
      const missing = status === 404 || status === 410;
      this.o.logger.warn(
        missing
          ? "Official catalogue without signature"
          : "Signature of the official catalogue cannot be fetched",
        { url, reason: this.fetchMessage(e) },
        missing
          ? "workbench.log.line.catalogue-unsigned"
          : "workbench.log.line.catalogue-unchecked",
      );
      await this.created(url, catalogue, true, false);
      return { kind: missing ? "unsigned" : "unchecked", official: false, confirm: true };
    }
    const r = verifySignature(data, sig, projectKeys(this.o.app.catalogueKeys));
    const created = await this.created(url, catalogue, true, r.ok);
    if (!r.ok || !created) {
      this.o.logger.warn(
        "Catalogue signature not valid",
        {
          url,
          reason: r.ok ? "without created" : this.t(r.reason, r.values),
        },
        "workbench.log.line.catalogue-invalid",
      );
      return { kind: "invalid", official: false, confirm: true };
    }
    return {
      kind: "project",
      official: true,
      created,
      ...(onlyTestKeys(this.o.app.catalogueKeys) ? { test: true } : {}),
      confirm: false,
    };
  }

  /**
   * `created` of a catalogue against the newest seen signed. Online, older ones are refused (they may have been
   * slipped in); offline (bundle) only shown. Remembered only with a valid signature (`remember`).
   */
  async created(
    url: string,
    catalogue: Catalogue,
    online: boolean,
    remember = true,
  ): Promise<string | null> {
    const time = timeOf(catalogue.created);
    if (Number.isNaN(time)) return null;
    const seenAll = (await this.o.store.get<Record<string, string>>(CREATED_KEY)) ?? {};
    const seen = seenAll[url];
    if (seen && time < timeOf(seen)) {
      if (!online) return catalogue.created;
      this.o.logger.warn(
        "Older signed catalogue refused",
        {
          url,
          created: catalogue.created,
          seen,
        },
        "workbench.log.line.catalogue-older",
      );
      return this.fail(502, "catalogue.olderThanSeen", { url, created: catalogue.created, seen });
    }
    if (remember && (!seen || time > timeOf(seen)))
      await this.o.store.set(CREATED_KEY, { ...seenAll, [url]: catalogue.created });
    return catalogue.created;
  }
}

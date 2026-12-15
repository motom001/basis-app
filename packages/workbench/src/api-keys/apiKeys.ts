import { useCallback, useEffect, useState } from "react";
import type { ApiKeyLine, ApiKeyOptions } from "../account/account.js";
import { browserFetch } from "../web/fetch.js";

/**
 * Workbench → API keys (#319): every API key of the REST API, whoever made it, for admins. Whose it is, what it may
 * do, when it was last used, when it ends; and revoke. Read from `GET /api/keys?all=1` of `@basis-app/server`.
 */

/** One key with its owner. */
export interface AdminApiKey extends ApiKeyLine {
  readonly accountId: string;
}

/** `GET /api/keys?all=1`. */
export interface AllApiKeysAnswer {
  readonly max: number;
  readonly keys: readonly AdminApiKey[];
  readonly owners?: Readonly<Record<string, { readonly name: string }>>;
}

export interface ApiKeysView {
  readonly keys: readonly AdminApiKey[] | null;
  readonly owners: Readonly<Record<string, { readonly name: string }>>;
  readonly options: ApiKeyOptions | null;
  readonly failed: boolean;
  readonly busy: boolean;
  /** What the last revoke said: `done`, `fresh` (sign in again) or `failed`. */
  readonly said: "done" | "fresh" | "failed" | null;
  reload(): Promise<void>;
  revoke(id: string): Promise<boolean>;
}

/** Ended: its end lies in the past. */
export const expired = (key: ApiKeyLine, now: number) =>
  key.expiresAt !== null && key.expiresAt <= now;

/** What the key may do, in the words of the server's options. */
export function levelOf(key: ApiKeyLine, options: ApiKeyOptions | null): string {
  const level = options?.levels.find((l) => l.level === key.level)?.title ?? key.level;
  if (key.level !== "tool" || !key.tool) return level;
  const tool = options?.tools.find((t) => t.name === key.tool)?.title ?? key.tool;
  return `${level}: ${tool}`;
}

/** Filters by words in name, owner, prefix or tool. */
export function filterKeys(
  keys: readonly AdminApiKey[],
  owners: Readonly<Record<string, { readonly name: string }>>,
  words: string,
): AdminApiKey[] {
  const w = words.trim().toLowerCase();
  if (!w) return [...keys];
  return keys.filter((k) =>
    [k.name, owners[k.accountId]?.name ?? "", k.prefix, k.tool ?? ""].some((x) =>
      x.toLowerCase().includes(w),
    ),
  );
}

export function useApiKeys(
  options: { api?: string; visible?: boolean; fetcher?: typeof fetch } = {},
): ApiKeysView {
  const api = (options.api ?? "/api/keys").replace(/\/$/u, "");
  const fetcher = options.fetcher ?? browserFetch;
  const visible = options.visible ?? true;
  const [answer, setAnswer] = useState<AllApiKeysAnswer | null>(null);
  const [opts, setOpts] = useState<ApiKeyOptions | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<ApiKeysView["said"]>(null);
  const get = useCallback(
    async <T>(url: string): Promise<T> => {
      const r = await fetcher(url, {
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      if (!r.ok) throw new Error(String(r.status));
      return (await r.json()) as T;
    },
    [fetcher],
  );
  const reload = useCallback(async () => {
    try {
      const [a, o] = await Promise.all([
        get<AllApiKeysAnswer>(`${api}?all=1`),
        get<ApiKeyOptions>(`${api}/options`).catch(() => null),
      ]);
      setAnswer(a);
      setOpts(o);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api, get]);
  const revoke = useCallback(
    async (id: string) => {
      setBusy(true);
      setSaid(null);
      try {
        const r = await fetcher(`${api}/${encodeURIComponent(id)}`, {
          method: "DELETE",
          credentials: "same-origin",
          headers: { accept: "application/json" },
        });
        if (r.ok) {
          setSaid("done");
          await reload();
          return true;
        }
        const body = (await r.json().catch(() => ({}))) as { code?: string };
        setSaid(body.code === "not-fresh" ? "fresh" : "failed");
        return false;
      } catch {
        setSaid("failed");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [api, fetcher, reload],
  );
  useEffect(() => {
    if (visible) void reload();
  }, [visible, reload]);
  return {
    keys: answer?.keys ?? null,
    owners: answer?.owners ?? {},
    options: opts,
    failed,
    busy,
    said,
    reload,
    revoke,
  };
}

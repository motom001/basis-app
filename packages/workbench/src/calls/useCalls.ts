import { useCallback, useEffect, useRef, useState } from "react";
import { useLive } from "@basis-app/ui";
import { browserFetch } from "../web/fetch.js";
import {
  matchesCall,
  newestOnTop,
  type CallEntry,
  type CallsAnswer,
  type CallsFound,
  type CallsView,
} from "./calls.js";

/** The search asks the server this long after the last letter. */
const SEARCH_WAIT = 300;

/**
 * Loads the newest calls while `visible`; `older()` adds the next ones. While live (on by default, #406) the newest
 * calls are fetched again every `every` ms and put on top; the older ones already loaded stay. A search (#488) asks
 * the server, which looks through every kept call; `older()` then searches on.
 */
export function useCalls(
  options: {
    api?: string;
    visible?: boolean;
    fetcher?: typeof fetch;
    limit?: number;
    every?: number;
  } = {},
): CallsView {
  const api = (options.api ?? "/api/workbench").replace(/\/$/u, "");
  const fetcher = options.fetcher ?? browserFetch;
  const visible = options.visible ?? true;
  const limit = options.limit ?? 200;
  const [calls, setCalls] = useState<readonly CallEntry[] | null>(null);
  const [more, setMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [live, setLive] = useState(true);
  const [search, setSearchText] = useState("");
  const [found, setFound] = useState<CallsFound | null>(null);
  const word = search.trim();
  /** The search that counts now: an answer to an earlier one is dropped. */
  const current = useRef("");
  const load = useCallback(
    async (before?: number, quiet = false, search = ""): Promise<CallsAnswer | null> => {
      if (!quiet) setLoading(true);
      try {
        const q = new URLSearchParams({
          limit: String(limit),
          ...(before ? { before: String(before) } : {}),
          ...(search ? { search } : {}),
        });
        const r = await fetcher(`${api}/calls?${q.toString()}`, {
          credentials: "same-origin",
          headers: { accept: "application/json" },
        });
        if (!r.ok) throw new Error(String(r.status));
        setFailed(false);
        return (await r.json()) as CallsAnswer;
      } catch {
        setFailed(true);
        return null;
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [api, fetcher, limit],
  );
  const find = useCallback(
    async (text: string, from: CallsFound | null) => {
      const a = await load(from?.searched?.seq, false, text);
      if (!a || current.current !== text) return;
      setFound((now) => ({
        calls: [...(from ? (now?.calls ?? []) : []), ...a.calls],
        searched: a.searched
          ? { ...a.searched, count: a.searched.count + (from ? (now?.searched?.count ?? 0) : 0) }
          : (from?.searched ?? null),
        more: a.more,
      }));
    },
    [load],
  );
  const setSearch = useCallback((text: string) => {
    if (current.current !== text.trim()) setFound(null);
    current.current = text.trim();
    setSearchText(text);
  }, []);
  useEffect(() => {
    if (!visible || !word) return;
    const timer = setTimeout(() => void find(word, null), SEARCH_WAIT);
    return () => {
      clearTimeout(timer);
    };
  }, [visible, word, find]);
  const reload = useCallback(async () => {
    const a = await load();
    if (!a) return;
    setCalls(a.calls);
    setMore(a.more);
    if (current.current) await find(current.current, null);
  }, [load, find]);
  const older = useCallback(async () => {
    if (current.current) {
      if (found) await find(current.current, found);
      return;
    }
    const last = calls?.at(-1);
    if (!last) return;
    const a = await load(last.seq);
    if (!a) return;
    setCalls([...(calls ?? []), ...a.calls]);
    setMore(a.more);
  }, [calls, found, load, find]);
  const refresh = useCallback(async () => {
    const a = await load(undefined, true);
    if (!a) return;
    const newest = calls?.[0]?.seq ?? 0;
    setCalls((loaded) => newestOnTop(a.calls, loaded));
    // New calls join the hits without asking the server to search again.
    const fresh = a.calls.filter((c) => c.seq > newest);
    if (current.current && fresh.length)
      setFound(
        (now) =>
          now && {
            ...now,
            calls: newestOnTop(
              fresh.filter((c) => matchesCall(c, current.current)),
              now.calls,
            ),
            searched: now.searched && {
              ...now.searched,
              count: now.searched.count + fresh.length,
            },
          },
      );
  }, [load, calls]);
  useEffect(() => {
    if (visible) void reload();
  }, [visible, reload]);
  useLive(refresh, { on: live, visible, every: options.every ?? 3000 });
  return {
    calls,
    more,
    failed,
    loading,
    reload,
    older,
    live,
    setLive,
    search,
    setSearch,
    found: word ? found : null,
  };
}

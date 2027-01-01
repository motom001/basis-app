import { useCallback, useEffect, useRef, useState } from "react";
import { useLive } from "@basis-app/ui";
import { browserFetch } from "../web/fetch.js";
import {
  hasResult,
  isCaller,
  matchesCall,
  newestOnTop,
  type CallEntry,
  type CallResult,
  type CallsAnswer,
  type CallsFound,
  type CallsView,
} from "./calls.js";

/** The search asks the server this long after the last letter. */
const SEARCH_WAIT = 300;

/** What the server looks for among every kept call. */
interface Query {
  readonly search: string;
  readonly who: string;
  readonly result: CallResult | null;
}
const NOTHING: Query = { search: "", who: "", result: null };
const asks = (q: Query) => q.search !== "" || q.who !== "" || q.result !== null;

/**
 * Loads the newest calls while `visible`; `older()` adds the next ones. While live (on by default, #406) the newest
 * calls are fetched again every `every` ms and put on top; the older ones already loaded stay. A search (#488) asks
 * the server, which looks through every kept call, and so does choosing a caller or an outcome; `older()` then
 * searches on. Caller and outcome are forgotten when the list closes.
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
  const [query, setQuery] = useState(NOTHING);
  /** The query that counts now: an answer to an earlier one is dropped. */
  const current = useRef(NOTHING);
  const load = useCallback(
    async (before?: number, quiet = false, q = NOTHING): Promise<CallsAnswer | null> => {
      if (!quiet) setLoading(true);
      try {
        const params = new URLSearchParams({
          limit: String(limit),
          ...(before ? { before: String(before) } : {}),
          ...(q.search ? { search: q.search } : {}),
          ...(q.who ? { who: q.who } : {}),
          ...(q.result ? { result: q.result } : {}),
        });
        const r = await fetcher(`${api}/calls?${params.toString()}`, {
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
    async (q: Query, from: CallsFound | null) => {
      const a = await load(from?.searched?.seq, false, q);
      if (!a || current.current !== q) return;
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
  const ask = useCallback((change: Partial<Query>) => {
    const next = { ...current.current, ...change };
    const now = current.current;
    if (next.search === now.search && next.who === now.who && next.result === now.result) return;
    current.current = next;
    setQuery(next);
    setFound(null);
  }, []);
  const setSearch = useCallback(
    (text: string) => {
      setSearchText(text);
      ask({ search: text.trim() });
    },
    [ask],
  );
  const setWho = useCallback((who: string) => ask({ who }), [ask]);
  const setResult = useCallback((result: CallResult | null) => ask({ result }), [ask]);
  useEffect(() => {
    if (!visible) ask({ who: "", result: null });
  }, [visible, ask]);
  useEffect(() => {
    if (!visible || !asks(query)) return;
    const timer = setTimeout(() => void find(query, null), SEARCH_WAIT);
    return () => {
      clearTimeout(timer);
    };
  }, [visible, query, find]);
  const reload = useCallback(async () => {
    const a = await load();
    if (!a) return;
    setCalls(a.calls);
    setMore(a.more);
    if (asks(current.current)) await find(current.current, null);
  }, [load, find]);
  const older = useCallback(async () => {
    if (asks(current.current)) {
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
    const q = current.current;
    if (asks(q) && fresh.length)
      setFound(
        (now) =>
          now && {
            ...now,
            calls: newestOnTop(
              fresh.filter(
                (c) =>
                  (!q.who || isCaller(c, q.who)) &&
                  (!q.result || hasResult(c, q.result)) &&
                  matchesCall(c, q.search),
              ),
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
    who: query.who,
    setWho,
    result: query.result,
    setResult,
    found: asks(query) ? found : null,
  };
}

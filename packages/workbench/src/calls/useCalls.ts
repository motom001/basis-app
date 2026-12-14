import { useCallback, useEffect, useState } from "react";
import { browserFetch } from "../web/fetch.js";
import type { CallEntry, CallsAnswer, CallsView } from "./calls.js";

/** Loads the newest calls while `visible`; `older()` adds the next ones. */
export function useCalls(
  options: { api?: string; visible?: boolean; fetcher?: typeof fetch; limit?: number } = {},
): CallsView {
  const api = (options.api ?? "/api/workbench").replace(/\/$/u, "");
  const fetcher = options.fetcher ?? browserFetch;
  const visible = options.visible ?? true;
  const limit = options.limit ?? 200;
  const [calls, setCalls] = useState<readonly CallEntry[] | null>(null);
  const [more, setMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const load = useCallback(
    async (before?: number): Promise<CallsAnswer | null> => {
      setLoading(true);
      try {
        const q = new URLSearchParams({
          limit: String(limit),
          ...(before ? { before: String(before) } : {}),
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
        setLoading(false);
      }
    },
    [api, fetcher, limit],
  );
  const reload = useCallback(async () => {
    const a = await load();
    if (!a) return;
    setCalls(a.calls);
    setMore(a.more);
  }, [load]);
  const older = useCallback(async () => {
    const last = calls?.at(-1);
    if (!last) return;
    const a = await load(last.seq);
    if (!a) return;
    setCalls([...(calls ?? []), ...a.calls]);
    setMore(a.more);
  }, [calls, load]);
  useEffect(() => {
    if (visible) void reload();
  }, [visible, reload]);
  return { calls, more, failed, loading, reload, older };
}

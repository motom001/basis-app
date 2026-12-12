import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { AreaList } from "../areas.js";
import type { Texts } from "../texts/texts.js";
import type { FrameAnswer } from "../server/handler.js";
import type { HelpInfo } from "../help.js";

/**
 * The person's rights and the counts, fetched once on entering the Workbench (one request), so the
 * navigation shows every count at once. An area that adds or removes something sets its own count
 * (`setCount`) or asks for all again (`reload`). From Ablago (motom001/dms), the counts of the
 * overview (#375) and the counts of a loaded area in web/src/werkbank/rahmen/leiste.ts.
 */
export interface FrameState {
  /** `undefined` while loading; `null` = full admin rights. */
  readonly managed: readonly string[] | null | undefined;
  readonly counts: Readonly<Record<string, number | null>>;
  readonly loading: boolean;
  readonly failed: boolean;
  /** Manual and support link (#53); `null` without them, `undefined` while loading. */
  readonly help?: HelpInfo | null | undefined;
  reload(): Promise<void>;
  /** After "Help online or offline" changed. */
  setHelp?(help: HelpInfo | null): void;
  setCount(area: string, count: number | null): void;
}

/** Fetches `GET <api>/frame` with the session cookie. */
export const fetchFrame =
  (api = "/api/workbench") =>
  async (): Promise<FrameAnswer> => {
    const response = await fetch(`${api}/frame`, {
      credentials: "same-origin",
      headers: { accept: "application/json" },
    });
    if (!response.ok) throw new Error(`Workbench frame: ${String(response.status)}`);
    return (await response.json()) as FrameAnswer;
  };

export function useFrame(load: () => Promise<FrameAnswer>): FrameState {
  const [managed, setManaged] = useState<readonly string[] | null | undefined>(undefined);
  const [counts, setCounts] = useState<Readonly<Record<string, number | null>>>({});
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [help, setHelp] = useState<HelpInfo | null | undefined>(undefined);
  const latest = useRef(load);
  latest.current = load;
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const answer = await latest.current();
      setManaged(answer.managed);
      setCounts(answer.counts);
      setHelp(answer.help ?? null);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  const setCount = useCallback((area: string, count: number | null) => {
    setCounts((now) => (now[area] === count ? now : { ...now, [area]: count }));
  }, []);
  return { managed, counts, loading, failed, help, reload, setCount, setHelp };
}

/** What a page inside the Workbench may use. */
export interface WorkbenchContextValue {
  readonly areas: AreaList;
  readonly texts: Texts;
  readonly narrow: boolean;
  /** Link into the admin manual for an area (its `help`), or `undefined`. */
  helpHref(area: string): string | undefined;
  setCount(area: string, count: number | null): void;
  reloadCounts(): Promise<void>;
}

export const WorkbenchContext = createContext<WorkbenchContextValue | null>(null);

export function useWorkbench(): WorkbenchContextValue {
  const value = useContext(WorkbenchContext);
  if (!value) throw new Error("useWorkbench() is used outside <Workbench>");
  return value;
}

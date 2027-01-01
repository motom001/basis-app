import { useEffect, useMemo, useRef, useState } from "react";
import {
  Icon,
  SEARCH_RESULTS_TEXTS_DE,
  SEARCH_RESULTS_TEXTS_EN,
  type AppBarSearch,
  type SearchResult,
} from "@basis-app/ui";
import { OVERVIEW, OVERVIEW_ICON, type AreaList } from "../areas.js";
import type { SearchAnswer, SearchManualAnswer } from "../server/search.js";
import { searchedWords, searchWorkbench, type SearchEntry, type SearchHit } from "../search.js";
import type { Texts } from "../texts/texts.js";
import { browserFetch } from "./fetch.js";
import { markSetting } from "./mark-setting.js";

const GROUPS = ["settings", "entries", "manual"] as const;

/** What the server prepared; `null` for a part it does not have (an older server, no manual). */
interface Prepared {
  readonly language: string;
  readonly answer: SearchAnswer | null;
  readonly manual: SearchManualAnswer | null;
}

/**
 * Loads what there is to search when somebody begins to type. Entries and values are asked for anew
 * each time the search begins, since they change; the manual once per language.
 */
function usePrepared(
  searching: boolean,
  language: string,
  api: string,
  fetcher: typeof fetch,
): Prepared | null {
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const manuals = useRef(new Map<string, Promise<SearchManualAnswer | null>>());
  useEffect(() => {
    if (!searching) return;
    let live = true;
    const load = async <T,>(path: string): Promise<T | null> => {
      try {
        const response = await fetcher(`${api}/${path}?lang=${encodeURIComponent(language)}`, {
          credentials: "same-origin",
          headers: { accept: "application/json" },
        });
        return response.ok ? ((await response.json()) as T | null) : null;
      } catch {
        // Areas and settings are found without the server; the connection bar says it is away.
        return null;
      }
    };
    const part = (next: Partial<Prepared>) => {
      if (!live) return;
      setPrepared((old) => ({
        answer: null,
        manual: null,
        ...(old?.language === language ? old : {}),
        ...next,
        language,
      }));
    };
    void load<SearchAnswer>("search").then((answer) => {
      if (answer) part({ answer });
    });
    let manual = manuals.current.get(language);
    if (!manual) {
      manual = load<SearchManualAnswer>("search/manual");
      manuals.current.set(language, manual);
      // Nothing came: the next search tries again.
      void manual.then((got) => {
        if (!got) manuals.current.delete(language);
      });
    }
    void manual.then((got) => part({ manual: got }));
    return () => {
      live = false;
    };
  }, [searching, language, api, fetcher]);
  return prepared?.language === language ? prepared : null;
}

/**
 * The search of the Workbench for the app bar (#577): pass what it returns as `search` of `AppBar`
 * while the Workbench is open. "/" jumps in, the arrow keys choose, Enter or a click opens. It finds
 * areas, settings with their values, entries of the app and sections of its manual; what the app
 * adds is named on the server (`search` of `createWorkbenchServer`).
 */
export function useWorkbenchSearch({
  areas,
  texts,
  managed,
  entries,
  api = "/api/workbench",
  fetcher = browserFetch,
}: {
  readonly areas: AreaList;
  readonly texts: Texts;
  /** What the person manages: `adminAreas` of `GET /api/account` or `managed` of `useFrame`. */
  readonly managed: readonly string[] | null | undefined;
  /** What the app adds in the browser; what the server knows belongs into its `search.entries`. */
  readonly entries?: readonly SearchEntry[] | undefined;
  /** Start of the Workbench's routes, as on the server. */
  readonly api?: string;
  readonly fetcher?: typeof fetch;
}): AppBarSearch {
  const [query, setQuery] = useState("");
  const prepared = usePrepared(query.trim() !== "", texts.language, api, fetcher);
  // Packages add and remove areas while the page is open.
  const version = areas.version();
  const hits = useMemo(
    () =>
      searchWorkbench({
        areas,
        texts,
        managed,
        query,
        entries: [...(entries ?? []), ...(prepared?.answer?.entries ?? [])],
        values: prepared?.answer?.values ?? {},
        manual: prepared?.manual?.sections ?? [],
      }),
    // oxlint-disable-next-line react/exhaustive-deps -- `version` stands for the content of `areas`
    [areas, version, texts, managed, query, entries, prepared],
  );
  const manualStart = prepared?.manual?.href ?? "";
  const result = (hit: SearchHit): SearchResult => {
    const { mark, area } = hit;
    const group = area === undefined ? undefined : areas.get(area)?.group;
    const icon =
      area === undefined
        ? "book-open"
        : area === OVERVIEW
          ? OVERVIEW_ICON
          : (areas.get(area)?.icon ?? (group === undefined ? undefined : areas.groupIcon(group)));
    const href =
      area === undefined
        ? `${manualStart.endsWith("/") ? manualStart : `${manualStart}/`}${hit.href}`
        : hit.href;
    return {
      id: hit.id,
      label: hit.label,
      href,
      ...(hit.path === undefined ? {} : { path: [hit.path] }),
      ...(hit.sub === undefined ? {} : { kind: hit.sub }),
      ...(hit.text === undefined ? {} : { text: hit.text }),
      ...(hit.value === undefined ? {} : { value: hit.value }),
      icon: <Icon name={icon ?? "settings"} />,
      ...(area === undefined ? { external: true } : {}),
      ...(mark === undefined ? {} : { onOpen: () => markSetting(href, mark) }),
    };
  };
  return {
    value: query,
    onChange: setQuery,
    label: texts.t("workbench.find.label"),
    placeholder: texts.t("workbench.find.placeholder"),
    results: {
      groups: GROUPS.map((id) => ({
        id,
        label: texts.t(`workbench.find.${id}`),
        items: hits.filter((hit) => hit.group === id).map(result),
      })),
      words: searchedWords(query, texts),
      note: texts.t("workbench.find.where"),
      texts: texts.language.startsWith("de") ? SEARCH_RESULTS_TEXTS_DE : SEARCH_RESULTS_TEXTS_EN,
      status:
        hits.length > 0
          ? texts.t("workbench.find.found", { count: hits.length })
          : texts.t("workbench.find.nothing", { query: query.trim() }),
    },
  };
}

import { useMemo, useState } from "react";
import type { AppBarSearch } from "@basis-app/ui";
import type { AreaList } from "../areas.js";
import { searchWorkbench, type SearchEntry } from "../search.js";
import type { Texts } from "../texts/texts.js";

/**
 * The search of the Workbench for the app bar (#577): pass what it returns as `search` of `AppBar`
 * while the Workbench is open. "/" jumps in, the arrow keys choose, Enter or a click opens.
 */
export function useWorkbenchSearch({
  areas,
  texts,
  managed,
  entries,
}: {
  readonly areas: AreaList;
  readonly texts: Texts;
  /** What the person manages: `adminAreas` of `GET /api/account` or `managed` of `useFrame`. */
  readonly managed: readonly string[] | null | undefined;
  /** What the app adds: settings of its own areas, people, … */
  readonly entries?: readonly SearchEntry[] | undefined;
}): AppBarSearch {
  const [query, setQuery] = useState("");
  // Packages add and remove areas while the page is open.
  const version = areas.version();
  const items = useMemo(
    () => searchWorkbench({ areas, texts, managed, query, ...(entries ? { entries } : {}) }),
    // oxlint-disable-next-line react/exhaustive-deps -- `version` stands for the content of `areas`
    [areas, version, texts, managed, query, entries],
  );
  return {
    value: query,
    onChange: setQuery,
    label: texts.t("workbench.find.label"),
    placeholder: texts.t("workbench.find.placeholder"),
    results: {
      items,
      status:
        items.length > 0
          ? texts.t("workbench.find.found", { count: items.length })
          : texts.t("workbench.find.nothing", { query: query.trim() }),
    },
  };
}

/**
 * The app's manual for the search of the Workbench: from Markdown pages that lie with the app, or
 * from the search index of a manual on the web.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { manualFromMarkdown, manualFromMkdocs, type ManualSection } from "../assistant/manual.js";
import { manualHref } from "../help.js";
import type { ManualSource } from "./search.js";

const base = (language: string) => language.split("-")[0]?.toLowerCase() ?? "en";

/** "**English** · [Deutsch](x.de.md)" on top of a page is no content. */
const isSwitch = (line: string) => {
  const parts = line.split(" · ");
  return (
    parts.length > 1 && parts.every((p) => /^(?:\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\.md\))$/u.test(p))
  );
};
const withoutSwitch = (markdown: string) =>
  markdown
    .split(/\r?\n/u)
    .filter((line) => !isSwitch(line))
    .join("\n");

/**
 * Markdown pages in a folder, English as `page.md` and other languages as `page.de.md`. A page that
 * is missing in the person's language comes in English. Without the folder there is no manual.
 */
export function manualFolder({
  folder,
  href,
  leaveOut = [],
  path = (file) => file,
}: {
  readonly folder: string | URL;
  /** Where the pages open, e.g. "https://github.com/me/app/blob/main/docs/". */
  readonly href?: string;
  /** Pages that are not for the admin, without language, e.g. ["personas.md"]. */
  readonly leaveOut?: readonly string[];
  /** Address of a page below `href`, default its file name, e.g. "backup.de.md". */
  readonly path?: (file: string) => string;
}): ManualSource {
  const dir = typeof folder === "string" ? folder : fileURLToPath(folder);
  const kept = new Map<string, readonly ManualSection[]>();
  const read = (language: string): readonly ManualSection[] => {
    const files = readdirSync(dir).filter((file) => file.endsWith(".md"));
    const pages = files
      .filter((file) => !/\.[a-z]{2,3}\.md$/u.test(file) && !leaveOut.includes(file))
      .sort()
      .map((file) => {
        const own = file.replace(/\.md$/u, `.${language}.md`);
        return files.includes(own) ? own : file;
      });
    return manualFromMarkdown(
      pages.map((file) => ({
        path: path(file),
        markdown: withoutSwitch(readFileSync(join(dir, file), "utf8")),
      })),
    );
  };
  return {
    ...(href ? { href } : {}),
    async load(language) {
      const code = base(language);
      let sections = kept.get(code);
      if (!sections) {
        sections = read(code);
        kept.set(code, sections);
      }
      return sections;
    },
  };
}

const HOUR = 3_600_000;

/**
 * A manual on the web with a search index as mkdocs writes it (`search/search_index.json`). The
 * server asks for it only when somebody searches, and keeps it for a day; without the net the last
 * one counts, and after a failure it tries again after an hour.
 */
export function manualIndex({
  href,
  version = "",
  fetcher = fetch,
  clock = Date.now,
}: {
  /** Start of the manual; `{lang}` and `{version}` are filled in. */
  readonly href: string;
  readonly version?: string;
  readonly fetcher?: typeof fetch;
  readonly clock?: () => number;
}): ManualSource {
  const kept = new Map<string, { sections: readonly ManualSection[] | null; until: number }>();
  return {
    href,
    async load(language) {
      const code = base(language);
      const last = kept.get(code);
      if (last && clock() < last.until) return last.sections;
      let sections = last?.sections ?? null;
      let hours = 24;
      try {
        const url = manualHref(
          { mode: "online", online: href, version },
          "search/search_index.json",
          code,
        );
        const response = await fetcher(url ?? "", { signal: AbortSignal.timeout(5000) });
        if (!response.ok) throw new Error(String(response.status));
        sections = manualFromMkdocs(await response.json());
      } catch {
        hours = 1;
      }
      kept.set(code, { sections, until: clock() + hours * HOUR });
      return sections;
    },
  };
}

import { useState } from "react";
import { Button } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import type { Anchor, LineError } from "./discover.js";

/**
 * Help for writing tours and tips (#60, #61): every anchor point of the app with its description.
 * A click puts the anchor in (in a tour at the cursor, in a tip as its target), so nobody has to
 * know anchor names by heart. From Ablago (motom001/dms), path web/src/werkbank/AnkerHilfe.tsx.
 */
export function AnchorHelp({
  texts,
  anchors,
  insert,
  withPageOnly,
}: {
  readonly texts: Texts;
  readonly anchors: readonly Anchor[];
  readonly insert: (anchor: string) => void;
  /** Tips: only anchors with a fixed page. */
  readonly withPageOnly?: boolean;
}) {
  const t = texts.t;
  const [search, setSearch] = useState("");
  const words = search.trim().toLowerCase().split(/\s+/u).filter(Boolean);
  const list = anchors.filter(
    (a) =>
      !a.anchor.includes("<") &&
      (!withPageOnly || a.page) &&
      words.every((w) =>
        [a.anchor, a.description ?? "", a.page ?? ""].some((x) => x.toLowerCase().includes(w)),
      ),
  );
  return (
    <aside className="ba-anchor-help" aria-labelledby="ba-anchor-help-title">
      <h3 id="ba-anchor-help-title" className="ba-anchor-help__title">
        {t("workbench.discover.anchors.title")}
      </h3>
      <p className="ba-discover__quiet">{t("workbench.discover.anchors.lead")}</p>
      <input
        type="search"
        className="ba-anchor-help__search"
        value={search}
        aria-label={t("workbench.discover.anchors.search")}
        placeholder={t("workbench.discover.anchors.search")}
        onChange={(e) => {
          setSearch(e.currentTarget.value);
        }}
      />
      <ul className="ba-anchor-help__list">
        {list.map((a) => (
          <li key={a.anchor}>
            <Button
              small
              kind="link"
              title={t("workbench.discover.anchors.insert", { anchor: a.anchor })}
              onClick={() => {
                insert(a.anchor);
              }}
            >
              <code>{a.anchor}</code>
            </Button>{" "}
            <span className="ba-discover__quiet">
              {a.description ?? ""}
              {a.page ? ` · ${a.page}` : ""}
            </span>
          </li>
        ))}
      </ul>
    </aside>
  );
}

/**
 * The cause of a check error in the person's language. The registry's checks speak English; the
 * common causes are known and said in German too, the rest stays as the check wrote it.
 */
export function cause(text: string, texts: Texts): string {
  const m = /^(?:(.+?):\s)?(.*)$/u.exec(text);
  const where = m?.[1] ?? "";
  const what = m?.[2] ?? text;
  const known: [RegExp, string][] = [
    [/^unknown anchor "([^"]*)"$/u, "anchor"],
    [/^the (?:English|German) text \(([a-z]+)\) is missing$/u, "language"],
    [/^text in English and German \(en, de\) is missing$/u, "both"],
    [/^(\d+) characters, at most (\d+)$/u, "long"],
    [/^at most (\d+) sentences$/u, "sentences"],
    [/^control characters or angle brackets$/u, "characters"],
    [/^1 to 12 steps$/u, "steps"],
    [/^key in lower-case letters, digits and _$/u, "key"],
    [/^the key is there twice$/u, "twice"],
    [/^exactly one of target \(anchor\), tour or manual$/u, "one-way"],
    [/^the anchor "([^"]*)" has no fixed page; a tip cannot point at it$/u, "no-page"],
    [/^unknown tour "([^"]*)".*$/u, "tour"],
    [/^everyone or admins$/u, "audience"],
  ];
  for (const [pattern, key] of known) {
    const found = pattern.exec(what);
    if (!found) continue;
    const said = texts.t(`workbench.discover.cause.${key}`, {
      a: found[1] ?? "",
      b: found[2] ?? "",
    });
    return where ? `${where}: ${said}` : said;
  }
  return text;
}

/** Errors of a check, with line. */
export function LineErrors({
  errors,
  texts,
}: {
  readonly errors: readonly LineError[];
  readonly texts: Texts;
}) {
  if (!errors.length) return null;
  return (
    <ul className="ba-discover__errors" role="alert">
      {errors.map((e, i) => (
        <li key={i}>
          {e.line !== null && (
            <strong>{texts.t("workbench.discover.line", { line: e.line })} </strong>
          )}
          {cause(e.text, texts)}
        </li>
      ))}
    </ul>
  );
}

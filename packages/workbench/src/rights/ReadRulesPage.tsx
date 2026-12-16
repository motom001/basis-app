import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  type Condition,
  type Mark,
  type Rule,
  type RuleSet,
  type Tests,
  type Trace,
  evaluate,
  inPath,
} from "@basis-app/rules";
import {
  Button,
  Notice,
  SAVE_BAR_TEXTS_DE,
  SAVE_BAR_TEXTS_EN,
  SaveBar,
  Section,
  Tag,
  useDraft,
  useSections,
} from "@basis-app/ui";
import { PageHead } from "../web/PageHead.js";
import type { AreaDefinition } from "../areas.js";
import type { Texts } from "../texts/texts.js";
import type { MatrixRow, RightsAnswer } from "./matrix.js";
import { browserFetch } from "../web/fetch.js";

/**
 * Workbench → Read rules (ADR 0003): which connected app may read which system, group or tool. Each system
 * has a standard and rules from top to bottom (`@basis-app/rules`); the overview on top is their result for
 * every connected app and for a new one, and the test run shows step by step why a mark stands as it does.
 * The page computes with the same function as the server. Changes are a draft until the save bar saves them.
 */
export interface ReadRulesPageProps {
  readonly texts: Texts;
  /** Default `/api/rights`; the rules are saved under `{api}/rules/<system>`. */
  readonly api?: string;
  readonly help?: string;
  readonly narrow?: boolean;
  /** Where "Confirm it is you" leads; `{next}` is replaced by this page's address. */
  readonly freshSignIn?: string;
  /** Where a system's package is shown; without it the system names are no links. */
  readonly packageHref?: (system: string) => string | null;
  readonly fetcher?: typeof fetch;
}

/** The area of the read rules (group "settings"), next to the rights matrix. */
export const READ_RULES_AREA: AreaDefinition = { path: "read-rules", group: "settings" };

type R = "R";
type Rules = Record<string, RuleSet<R> | null>;
interface Context {
  readonly app: string;
  readonly tool: string;
}
interface App {
  readonly id: string;
  readonly title: string;
  readonly note: string;
}

/** The start of the id of a rule made by a click in the overview. */
export const QUICK = "q-";
/** Stands for an app no rule names yet; never a connection id. */
export const NEW_APP = "~new";
const TESTS: Tests<Context> = {
  app: (value, c) => c.app === value,
  tool: (value, c) => inPath(value, c.tool),
};
const KINDS = ["app", "tool"] as const;
type SectionKey = "overview" | "standard" | "rules" | "test";
const SECTIONS: readonly SectionKey[] = ["overview", "standard", "rules", "test"];

/** +R granted, −R taken away, R = left as it is. */
export const readSign = (granted: boolean | undefined) =>
  granted === undefined ? "R =" : granted ? "+R" : "−R";

/** Whether an app may read a tool under the rules; a system without rules does not gate. */
export function mayRead(rules: Rules, app: string, tool: string): boolean {
  const set = rules[tool.split(".")[0]!];
  return !set || evaluate(set, { app, tool }, TESTS).result.R;
}

/**
 * The rule set after a click on a mark of the overview (#320): the app reads the tool, or no longer does. A rule
 * that a click made before for the same app and tool goes away first; if that is not enough, a rule for just this
 * app and tool comes in, with "stop", where the check would reach it: at the end, or in front of the first rule
 * that stops the check for them. For the new app, the rule names every known app with "not". A system without
 * rules gets the standard +R first. `rule.id` must start with `QUICK`, so the next click finds it again.
 */
export function flipRead(
  set: RuleSet<R> | null,
  app: string,
  tool: string,
  known: readonly string[],
  rule: { readonly id: string; readonly name: string },
): RuleSet<R> {
  const base: RuleSet<R> = set ?? { standard: { R: true }, rules: [] };
  const context = { app, tool };
  const target = !evaluate(base, context, TESTS).result.R;
  const when: Condition[] = [
    ...(app === NEW_APP
      ? known.filter((k) => k !== NEW_APP).map((k) => ({ kind: "app", value: k, not: true }))
      : [{ kind: "app", value: app }]),
    { kind: "tool", value: tool },
  ];
  const same = (r: Rule<R>) =>
    r.id.startsWith(QUICK) && JSON.stringify(r.when) === JSON.stringify(when);
  const without: RuleSet<R> = { ...base, rules: base.rules.filter((r) => !same(r)) };
  if (evaluate(without, context, TESTS).result.R === target) return without;
  const trace = evaluate(without, context, TESTS);
  const stop = trace.steps.findIndex((s) => s.rule?.stop && s.matched === "yes");
  const at = stop < 0 ? without.rules.length : stop - 1;
  const added: Rule<R> = { ...rule, when, does: { R: target ? "grant" : "deny" }, stop: true };
  return { ...without, rules: [...without.rules.slice(0, at), added, ...without.rules.slice(at)] };
}

export function ReadRulesPage({
  texts,
  api = "/api/rights",
  help,
  narrow = false,
  freshSignIn = "/signin/fresh?next={next}",
  packageHref,
  fetcher = browserFetch,
}: ReadRulesPageProps) {
  const t = texts.t;
  const de = texts.language.startsWith("de");
  const [answer, setAnswer] = useState<RightsAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const [rules, setRules] = useState<Rules>({});
  const [current, setCurrent] = useState<string | null>(null);
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  const [openRules, setOpenRules] = useState<ReadonlySet<string>>(() => new Set());
  const [testApp, setTestApp] = useState<string>(NEW_APP);
  const [testTool, setTestTool] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string }>();
  const [notFresh, setNotFresh] = useState(false);
  const sections = useSections(SECTIONS);

  const load = useCallback(async () => {
    try {
      const response = await fetcher(api, {
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      if (!response.ok) throw new Error(String(response.status));
      const body = (await response.json()) as RightsAnswer;
      setAnswer(body);
      setRules({ ...body.rules });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api, fetcher]);
  useEffect(() => {
    void load();
  }, [load]);

  const saved: Rules = useMemo(() => ({ ...answer?.rules }), [answer]);
  const changed = useMemo(
    () =>
      Object.keys({ ...saved, ...rules }).filter(
        (s) => JSON.stringify(saved[s] ?? null) !== JSON.stringify(rules[s] ?? null),
      ),
    [saved, rules],
  );
  const saveTexts = de ? SAVE_BAR_TEXTS_DE : SAVE_BAR_TEXTS_EN;
  const draft = useDraft(saved, rules, {
    texts: saveTexts,
    off: !answer,
    reset: () => {
      setRules({ ...saved });
      setMessage(undefined);
      setNotFresh(false);
    },
  });

  const rows = useMemo(() => answer?.rows ?? [], [answer]);
  const systems = rows.filter((r) => r.depth === 0);
  const children = useMemo(() => {
    const out = new Map<string, MatrixRow[]>();
    for (const r of rows) if (r.parent) out.set(r.parent, [...(out.get(r.parent) ?? []), r]);
    return out;
  }, [rows]);
  const toolsOf = (name: string): MatrixRow[] =>
    rows.filter((r) => r.kind === "tool" && (r.name === name || r.name.startsWith(`${name}.`)));
  const rowTitle = (r: MatrixRow) => (de ? r.title.de : r.title.en);
  const titleOf = (name: string) => {
    const row = rows.find((r) => r.name === name);
    return row ? rowTitle(row) : name;
  };
  const apps: App[] = [
    ...(answer?.columns ?? [])
      .filter((c) => c.kind === "connection")
      .map((c) => ({
        id: c.key.slice("connection:".length),
        title: c.title,
        note: [c.host, c.account?.name].filter(Boolean).join(" · "),
      })),
    ...(answer?.keys ?? []).map((k) => ({
      id: k.id,
      title: k.title,
      note: [t("workbench.read-rules.key"), k.account?.name].filter(Boolean).join(" · "),
    })),
    {
      id: NEW_APP,
      title: t("workbench.read-rules.new-app"),
      note: t("workbench.read-rules.new-app.note"),
    },
  ];
  const appTitle = (id: string) =>
    apps.find((a) => a.id === id)?.title ?? t("workbench.read-rules.gone", { value: id });

  const system = systems.find((s) => s.name === current) ?? systems[0];
  const set = system ? (rules[system.name] ?? null) : null;
  const systemTools = system ? toolsOf(system.name) : [];
  const tool = systemTools.find((x) => x.name === testTool) ?? systemTools[0];
  const app = apps.some((a) => a.id === testApp) ? testApp : apps[0]!.id;

  async function save(): Promise<void> {
    if (changed.length === 0) return;
    if (Object.values(rules).some((s) => s?.rules.some((r) => !r.name.trim()))) return;
    setBusy(true);
    setMessage(undefined);
    setNotFresh(false);
    try {
      for (const name of changed) {
        const response = await fetcher(`${api}/rules/${encodeURIComponent(name)}`, {
          method: "PUT",
          credentials: "same-origin",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({ rules: rules[name] ?? null }),
        });
        if (!response.ok) {
          const body = (await response.json().catch(() => ({}))) as { code?: string };
          if (body.code === "not-fresh") {
            setNotFresh(true);
            return;
          }
          throw new Error(String(response.status));
        }
      }
      await load();
      setMessage({ tone: "good", text: t("workbench.read-rules.saved") });
    } catch {
      setMessage({ tone: "bad", text: t("workbench.read-rules.save-failed") });
    } finally {
      setBusy(false);
    }
  }

  const head = (
    <PageHead
      title={t("workbench.read-rules.title")}
      {...(help ? { help } : {})}
      narrow={narrow}
      texts={texts}
    >
      <p>{t("workbench.read-rules.lead")}</p>
    </PageHead>
  );
  if (!answer)
    return (
      <div className="ba-wb-page ba-read-rules">
        {head}
        {failed ? (
          <Notice tone="bad">{t("workbench.read-rules.failed")}</Notice>
        ) : (
          <p className="ba-wb-quiet">{t("workbench.read-rules.loading")}</p>
        )}
      </div>
    );
  if (!system)
    return (
      <div className="ba-wb-page ba-read-rules">
        {head}
        <p>{t("workbench.read-rules.empty")}</p>
      </div>
    );

  const change = (fn: (s: RuleSet<R> | null) => RuleSet<R> | null) => {
    setMessage(undefined);
    setRules((all) => ({ ...all, [system.name]: fn(all[system.name] ?? null) }));
  };
  const changeRules = (fn: (list: readonly Rule<R>[]) => Rule<R>[]) =>
    change((s) => (s ? { ...s, rules: fn(s.rules) } : s));
  const changeRule = (id: string, fn: (r: Rule<R>) => Rule<R> | null) =>
    changeRules((list) =>
      list.flatMap((r) => {
        if (r.id !== id) return [r];
        const next = fn(r);
        return next ? [next] : [];
      }),
    );
  const toggleIn =
    (setter: (f: (s: ReadonlySet<string>) => ReadonlySet<string>) => void) => (key: string) =>
      setter((now) => {
        const next = new Set(now);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
  const toggleRule = toggleIn(setOpenRules);
  const fold = toggleIn(setFolded);
  /** A click on a mark of the overview turns it around and shows the test run for it (#320). */
  const flip = (appId: string, row: MatrixRow) => {
    const systemName = row.name.split(".")[0]!;
    const id = `${QUICK}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const name = t("workbench.read-rules.quick", { tool: rowTitle(row), app: appTitle(appId) });
    setMessage(undefined);
    setRules((all) => ({
      ...all,
      [systemName]: flipRead(
        all[systemName] ?? null,
        appId,
        row.name,
        apps.map((a) => a.id),
        { id, name: name.slice(0, 100) },
      ),
    }));
    showTest(systemName, appId, row.name);
  };
  const showTest = (systemName: string, appId: string, toolName: string) => {
    setCurrent(systemName);
    setTestApp(appId);
    setTestTool(toolName);
    sections.open(["test"]);
  };

  const mark = (granted: boolean | undefined) =>
    granted === undefined ? (
      <span className="ba-read-rules__keep">{readSign(undefined)}</span>
    ) : (
      <Tag tone={granted ? "good" : "bad"} small>
        {readSign(granted)}
      </Tag>
    );
  const isTool = (name: string) => rows.some((r) => r.name === name && r.kind === "tool");
  /**
   * A rule that names a connection removed since (ADR 0004, `wallbox.@garage…`) stays, marked "connection
   * removed": the matrix no longer has its group.
   */
  const connectionGone = (name: string) => {
    const parts = name.split(".");
    const at = parts.findIndex((p, i) => i > 0 && p.startsWith("@"));
    if (at < 0 || rows.length === 0) return false;
    const group = parts.slice(0, at + 1).join(".");
    return !rows.some((r) => r.name === group || r.name.startsWith(`${group}.`));
  };
  const conditionText = (c: Condition) => {
    const not = c.not ? `${t("workbench.read-rules.not")} ` : "";
    if (c.kind === "app")
      return t("workbench.read-rules.kind.app.says", { not, value: appTitle(c.value) });
    if (c.kind === "tool")
      return t(`workbench.read-rules.kind.tool${isTool(c.value) ? ".is" : ""}.says`, {
        not,
        value: connectionGone(c.value)
          ? t("workbench.read-rules.connection-removed", { value: c.value })
          : titleOf(c.value),
      });
    return t("workbench.read-rules.kind.unknown.says", { kind: c.kind, not, value: c.value });
  };
  const ruleSummary = (r: Rule<R>) => {
    const when =
      r.when.length === 0
        ? t("workbench.read-rules.always")
        : r.when.map(conditionText).join(` ${t("workbench.read-rules.and")} `);
    const then = readSign(r.does.R ? r.does.R === "grant" : undefined);
    return `${t("workbench.read-rules.if")} ${when} → ${then}${r.stop ? ` · ${t("workbench.read-rules.stop")}` : ""}`;
  };

  // --- Overview: the result of the rules for every app ---
  const reads = (appId: string, toolName: string) => mayRead(rules, appId, toolName);
  const cell = (row: MatrixRow, appId: string): ReactNode => {
    const gated = (rules[row.name.split(".")[0]!] ?? null) !== null;
    const leaves = toolsOf(row.name);
    const yes = leaves.filter((l) => reads(appId, l.name)).length;
    const no = leaves.length - yes;
    if (row.kind === "tool") {
      const granted = yes === 1;
      return (
        <button
          type="button"
          className={[
            "ba-read-rules__cell",
            `ba-read-rules__cell--${granted ? "yes" : "no"}`,
            gated ? "" : "ba-read-rules__cell--open",
          ].join(" ")}
          title={
            gated
              ? t("workbench.read-rules.overview.flip")
              : t("workbench.read-rules.overview.ungated")
          }
          aria-label={`${rowTitle(row)}, ${appTitle(appId)}: ${readSign(granted)}`}
          onClick={() => flip(appId, row)}
        >
          {readSign(granted)}
        </button>
      );
    }
    if (!folded.has(row.name) || leaves.length === 0) return null;
    if (no === 0 || yes === 0)
      return (
        <span
          className={`ba-read-rules__sum ba-read-rules__sum--${no === 0 ? "yes" : "no"}`}
          title={t("workbench.read-rules.overview.all", { count: leaves.length })}
        >
          {readSign(no === 0)} <small>× {leaves.length}</small>
        </span>
      );
    return (
      <span className="ba-read-rules__sums">
        <span className="ba-read-rules__sum ba-read-rules__sum--yes">
          {readSign(true)} <small>× {yes}</small>
        </span>
        <span className="ba-read-rules__sum ba-read-rules__sum--no">
          {readSign(false)} <small>× {no}</small>
        </span>
      </span>
    );
  };
  const treeRows = (row: MatrixRow): ReactNode[] => {
    const kids = children.get(row.name) ?? [];
    const open = !folded.has(row.name);
    const link = row.depth === 0 ? (packageHref?.(row.name) ?? null) : null;
    const name = link ? (
      <a href={link} title={t("workbench.read-rules.overview.package")}>
        {rowTitle(row)}
      </a>
    ) : (
      rowTitle(row)
    );
    const out: ReactNode[] = [
      <tr
        key={row.name}
        className={
          row.depth === 0 ? "ba-read-rules__system" : kids.length ? "ba-read-rules__group" : ""
        }
      >
        <th scope="row" style={{ paddingLeft: `${0.5 + row.depth * 1.25}rem` }}>
          {kids.length ? (
            <>
              <button
                type="button"
                className="ba-read-rules__fold"
                aria-expanded={open}
                aria-label={rowTitle(row)}
                onClick={() => fold(row.name)}
              >
                <span aria-hidden="true">{open ? "▾" : "▸"}</span>
              </button>{" "}
              {name}
            </>
          ) : (
            <span className="ba-read-rules__leaf">{name}</span>
          )}
        </th>
        {apps.map((a) => (
          <td key={a.id}>{cell(row, a.id)}</td>
        ))}
      </tr>,
    ];
    if (open) for (const k of kids) out.push(...treeRows(k));
    return out;
  };
  const allGroups = rows.filter((r) => children.has(r.name)).map((r) => r.name);

  // --- Rules of the chosen system ---
  const valuesOf = (kind: string) =>
    kind === "app"
      ? apps.filter((a) => a.id !== NEW_APP).map((a) => ({ value: a.id, label: a.title }))
      : rows
          .filter((r) => r.name.startsWith(`${system.name}.`))
          .map((r) => ({
            value: r.name,
            label: `${"  ".repeat(r.depth - 1)}${rowTitle(r)}`,
          }));
  const conditionRow = (rule: Rule<R>, c: Condition, i: number) => {
    const put = (next: Condition) =>
      changeRule(rule.id, (r) => ({ ...r, when: r.when.map((x, j) => (j === i ? next : x)) }));
    const values = valuesOf(c.kind);
    return (
      <div className="ba-read-rules__condition" key={i}>
        <select
          aria-label={t("workbench.read-rules.condition.kind")}
          value={c.kind}
          onChange={(e) =>
            put({
              kind: e.currentTarget.value,
              value: valuesOf(e.currentTarget.value)[0]?.value ?? "",
            })
          }
        >
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`workbench.read-rules.kind.${k}`)}
            </option>
          ))}
          {!KINDS.includes(c.kind as (typeof KINDS)[number]) && (
            <option value={c.kind} disabled>
              {c.kind}
            </option>
          )}
        </select>
        <label className="ba-read-rules__check">
          <input
            type="checkbox"
            checked={c.not ?? false}
            onChange={(e) => {
              const rest = { ...c };
              delete rest.not;
              put(e.currentTarget.checked ? { ...rest, not: true } : rest);
            }}
          />{" "}
          {t("workbench.read-rules.not")}
        </label>
        <select
          aria-label={t("workbench.read-rules.condition.value")}
          value={c.value}
          onChange={(e) => put({ ...c, value: e.currentTarget.value })}
        >
          {!values.some((v) => v.value === c.value) && (
            <option value={c.value}>{conditionText({ ...c, not: false })}</option>
          )}
          {values.map((v) => (
            <option key={v.value} value={v.value}>
              {v.label}
            </option>
          ))}
        </select>
        <Button
          small
          onClick={() =>
            changeRule(rule.id, (r) => ({ ...r, when: r.when.filter((_, j) => j !== i) }))
          }
        >
          × {t("workbench.read-rules.condition.remove")}
        </Button>
      </div>
    );
  };
  const nextMark = (m: Mark | undefined): Mark | undefined =>
    m === undefined ? "grant" : m === "grant" ? "deny" : undefined;
  const ruleCard = (rule: Rule<R>, index: number, count: number) => {
    const open = openRules.has(rule.id);
    const move = (by: number) =>
      changeRules((list) => {
        const next = [...list];
        const [r] = next.splice(index, 1);
        next.splice(index + by, 0, r!);
        return next;
      });
    const head = (
      <div className="ba-read-rules__rule-head">
        <span className="ba-read-rules__rule-number">{index + 1}.</span>
        <button
          type="button"
          className="ba-read-rules__rule-title"
          aria-expanded={open}
          onClick={() => toggleRule(rule.id)}
        >
          <strong>{rule.name || t("workbench.read-rules.rule.unnamed")}</strong>
          <span className="ba-read-rules__rule-summary">{ruleSummary(rule)}</span>
        </button>
        <Button
          small
          disabled={index === 0}
          aria-label={t("workbench.read-rules.rule.up")}
          onClick={() => move(-1)}
        >
          ↑
        </Button>
        <Button
          small
          disabled={index === count - 1}
          aria-label={t("workbench.read-rules.rule.down")}
          onClick={() => move(1)}
        >
          ↓
        </Button>
      </div>
    );
    if (!open)
      return (
        <li key={rule.id} className={rule.name.trim() ? "" : "ba-read-rules__rule--bad"}>
          {head}
        </li>
      );
    return (
      <li key={rule.id} className="ba-read-rules__rule--open">
        {head}
        <label className="ba-read-rules__field">
          <span>{t("workbench.read-rules.rule.name")}</span>
          <input
            type="text"
            value={rule.name}
            maxLength={100}
            placeholder={t("workbench.read-rules.rule.name-example")}
            onChange={(e) => {
              const name = e.currentTarget.value;
              changeRule(rule.id, (r) => ({ ...r, name }));
            }}
          />
        </label>
        {!rule.name.trim() && (
          <p className="ba-read-rules__error">{t("workbench.read-rules.rule.name-missing")}</p>
        )}
        <p className="ba-read-rules__label">{t("workbench.read-rules.if")}</p>
        {rule.when.map((c, i) => conditionRow(rule, c, i))}
        <div className="ba-read-rules__row">
          <Button
            small
            onClick={() =>
              changeRule(rule.id, (r) => ({
                ...r,
                when: [
                  ...r.when,
                  { kind: "tool", value: valuesOf("tool")[0]?.value ?? system.name },
                ],
              }))
            }
          >
            + {t("workbench.read-rules.condition.add")}
          </Button>
          <span className="ba-wb-quiet">{t("workbench.read-rules.condition.all")}</span>
        </div>
        <p className="ba-read-rules__label">{t("workbench.read-rules.then")}</p>
        <div className="ba-read-rules__row">
          <button
            type="button"
            className={`ba-read-rules__mark ba-read-rules__mark--${rule.does.R ?? "keep"}`}
            title={t("workbench.read-rules.then.click")}
            onClick={() =>
              changeRule(rule.id, (r) => {
                const m = nextMark(r.does.R);
                return { ...r, does: m ? { R: m } : {} };
              })
            }
          >
            {readSign(rule.does.R ? rule.does.R === "grant" : undefined)}
          </button>
          <label className="ba-read-rules__check">
            <input
              type="checkbox"
              checked={rule.stop ?? false}
              onChange={(e) => {
                const stop = e.currentTarget.checked;
                changeRule(rule.id, (r) => {
                  const next = { ...r };
                  delete next.stop;
                  return stop ? { ...next, stop: true } : next;
                });
              }}
            />{" "}
            <strong>{t("workbench.read-rules.stop")}</strong>{" "}
            <span className="ba-wb-quiet">{t("workbench.read-rules.stop.note")}</span>
          </label>
        </div>
        <div className="ba-read-rules__row">
          <Button kind="danger" small onClick={() => changeRule(rule.id, () => null)}>
            × {t("workbench.read-rules.rule.remove")}
          </Button>
          <Button small onClick={() => toggleRule(rule.id)}>
            {t("workbench.read-rules.rule.fold")}
          </Button>
        </div>
      </li>
    );
  };
  const addRule = () => {
    const id = `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const first = apps.find((a) => a.id !== NEW_APP);
    changeRules((list) => [
      ...list,
      {
        id,
        name: "",
        when: first ? [{ kind: "app", value: first.id }] : [],
        does: { R: "grant" },
      },
    ]);
    setOpenRules((now) => new Set([...now, id]));
  };

  // --- Test run ---
  const testTable = (tr: Trace<R>) => (
    <div className="ba-read-rules__scroll">
      <table className="ba-read-rules__trace">
        <thead>
          <tr>
            <th scope="col">{t("workbench.read-rules.test.step")}</th>
            <th scope="col">{t("workbench.read-rules.test.matches")}</th>
            <th scope="col">{t("workbench.read-rules.test.sets")}</th>
            <th scope="col">{t("workbench.read-rules.test.after")}</th>
          </tr>
        </thead>
        <tbody>
          {tr.steps.map((step, i) => (
            <tr
              key={step.rule?.id ?? "standard"}
              className={`ba-read-rules__step--${step.rule ? step.matched : "standard"}`}
            >
              <th scope="row">
                {step.rule
                  ? `${i}. ${step.rule.name || t("workbench.read-rules.rule.unnamed")}`
                  : t("workbench.read-rules.standard")}
              </th>
              <td>
                {step.rule ? (
                  <>
                    {t(`workbench.read-rules.test.${step.matched}`)}
                    {step.conditions.length > 0 && (
                      <ul className="ba-read-rules__checks">
                        {step.conditions.map((c, j) => (
                          <li key={j}>
                            {c.holds === null ? "?" : c.holds ? "✓" : "✗"}{" "}
                            {conditionText(c.condition)}
                          </li>
                        ))}
                      </ul>
                    )}
                    {step.matched === "yes" && step.rule.stop && (
                      <div className="ba-wb-quiet">{t("workbench.read-rules.test.stopped")}</div>
                    )}
                  </>
                ) : (
                  "–"
                )}
              </td>
              <td>{step.sets.R === undefined ? "–" : mark(step.sets.R)}</td>
              <td>{step.matched === "skipped" ? "–" : mark(step.after.R)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const here = typeof location === "undefined" ? "/" : location.pathname + location.search;
  const trace = set && tool ? evaluate(set, { app, tool: tool.name }, TESTS) : null;

  return (
    <form
      className="ba-wb-page ba-read-rules"
      onKeyDown={draft.onKeyDown}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {head}
      {notFresh && (
        <Notice tone="bad">
          {t("workbench.read-rules.not-fresh")}{" "}
          <a href={freshSignIn.replace("{next}", encodeURIComponent(here))}>
            {t("workbench.read-rules.not-fresh.link")}
          </a>
        </Notice>
      )}

      <Section id="overview" state={sections} title={t("workbench.read-rules.overview")}>
        <p className="ba-wb-quiet">{t("workbench.read-rules.overview.lead")}</p>
        {apps.length === 1 && <p className="ba-wb-quiet">{t("workbench.read-rules.no-apps")}</p>}
        <div className="ba-read-rules__row">
          <span className="ba-wb-quiet">
            {mark(true)} {t("workbench.read-rules.overview.granted")} · {mark(false)}{" "}
            {t("workbench.read-rules.overview.denied")}
          </span>
          <Button small onClick={() => setFolded(new Set())}>
            {t("workbench.read-rules.overview.open-all")}
          </Button>
          <Button small onClick={() => setFolded(new Set(allGroups))}>
            {t("workbench.read-rules.overview.fold-all")}
          </Button>
        </div>
        <div className="ba-read-rules__scroll">
          <table className="ba-read-rules__matrix">
            <colgroup>
              <col className="ba-read-rules__col-where" />
              {apps.map((a) => (
                <col key={a.id} className="ba-read-rules__col-app" />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th scope="col">{t("workbench.read-rules.overview.where")}</th>
                {apps.map((a) => (
                  <th scope="col" key={a.id}>
                    <span className="ba-read-rules__app">{a.title}</span>
                    <span className="ba-read-rules__note">{a.note}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>{systems.flatMap(treeRows)}</tbody>
          </table>
        </div>
      </Section>

      <div
        className="ba-read-rules__systems"
        role="group"
        aria-label={t("workbench.read-rules.system")}
      >
        <span>{t("workbench.read-rules.system")}</span>
        {systems.map((s) => (
          <button
            type="button"
            key={s.name}
            aria-pressed={s.name === system.name}
            onClick={() => {
              setCurrent(s.name);
              setTestTool(null);
            }}
          >
            {rowTitle(s)}
            {changed.includes(s.name) ? " •" : ""}
          </button>
        ))}
      </div>

      {!set ? (
        <Notice tone="info">
          {t("workbench.read-rules.ungated")}{" "}
          <Button
            small
            kind="create"
            onClick={() => change(() => ({ standard: { R: true }, rules: [] }))}
          >
            {t("workbench.read-rules.ungated.add")}
          </Button>
        </Notice>
      ) : (
        <>
          <Section
            id="standard"
            state={sections}
            title={`${t("workbench.read-rules.standard")} · ${rowTitle(system)}`}
            summary={mark(set.standard.R)}
          >
            <p className="ba-wb-quiet">{t("workbench.read-rules.standard.lead")}</p>
            <div className="ba-read-rules__row">
              <button
                type="button"
                className={`ba-read-rules__mark ba-read-rules__mark--${set.standard.R ? "grant" : "deny"}`}
                onClick={() => change((s) => (s ? { ...s, standard: { R: !s.standard.R } } : s))}
              >
                {readSign(set.standard.R)}
              </button>
              <Button small kind="danger" onClick={() => change(() => null)}>
                × {t("workbench.read-rules.remove-all")}
              </Button>
            </div>
          </Section>

          <Section
            id="rules"
            state={sections}
            title={`${t("workbench.read-rules.rules")} · ${rowTitle(system)}`}
            summary={t("workbench.read-rules.rules.count", { count: set.rules.length })}
          >
            <p className="ba-wb-quiet">{t("workbench.read-rules.rules.lead")}</p>
            {set.rules.length === 0 ? (
              <p className="ba-wb-quiet">{t("workbench.read-rules.rules.none")}</p>
            ) : (
              <ol className="ba-read-rules__list">
                {set.rules.map((r, i) => ruleCard(r, i, set.rules.length))}
              </ol>
            )}
            <Button kind="create" onClick={addRule}>
              + {t("workbench.read-rules.rule.add")}
            </Button>
          </Section>

          <Section
            id="test"
            state={sections}
            title={`${t("workbench.read-rules.test")} · ${rowTitle(system)}`}
          >
            <p className="ba-wb-quiet">{t("workbench.read-rules.test.lead")}</p>
            <div className="ba-read-rules__pick">
              <label className="ba-read-rules__field">
                <span>{t("workbench.read-rules.test.app")}</span>
                <select value={app} onChange={(e) => setTestApp(e.currentTarget.value)}>
                  {apps.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title}
                    </option>
                  ))}
                </select>
              </label>
              {tool && (
                <label className="ba-read-rules__field">
                  <span>{t("workbench.read-rules.test.tool")}</span>
                  <select value={tool.name} onChange={(e) => setTestTool(e.currentTarget.value)}>
                    {systemTools.map((x) => (
                      <option key={x.name} value={x.name}>
                        {x.parent && x.parent !== system.name ? `${titleOf(x.parent)} › ` : ""}
                        {rowTitle(x)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {trace && tool && (
              <>
                <p className="ba-read-rules__result">
                  <strong>
                    {t("workbench.read-rules.test.result", {
                      app: appTitle(app),
                      tool: rowTitle(tool),
                    })}
                  </strong>{" "}
                  {mark(trace.result.R)}
                </p>
                {testTable(trace)}
              </>
            )}
          </Section>
        </>
      )}
      <SaveBar
        draft={draft}
        item={t("workbench.read-rules.item")}
        texts={saveTexts}
        busy={busy}
        {...(message ? { message } : {})}
      />
    </form>
  );
}

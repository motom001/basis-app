/**
 * Clickable mockup of ADR 0003: rights of connected apps from rules, after Ablago's folder-type rights.
 * Step 1 knows only R (read): which connected app may read which system, group or tool. Per system a
 * standard and rules from top to bottom; the matrix on top is their result; the test run shows step by
 * step why a cell stands as it does. Nothing is saved: it is a mockup to get a feeling for it.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Button, Notice, Section, Tag, useSections } from "@basis-app/ui";
import { PageHead, type Texts } from "@basis-app/workbench";
import {
  type Condition,
  type Granted,
  type HomeRight,
  type Mark,
  type Rule,
  type Trace,
  HOME_TESTS,
  evaluate,
} from "./engine.js";
import {
  DEMO_APPS,
  NEW_APP,
  type DemoNode,
  type DemoSystem,
  demoSystems,
  nodesOf,
  toolsOf,
} from "./demo.js";

type SectionKey = "overview" | "standard" | "rules" | "test";
const SECTIONS: readonly SectionKey[] = ["overview", "standard", "rules", "test"];

/** Kinds of condition; the later ones show what the model is ready for, but cannot be chosen yet. */
const KINDS = ["app", "tool"] as const;
const LATER_KINDS = ["role", "time", "date", "away"] as const;

export function RulesMockup({
  texts,
  narrow,
  packageHref,
}: {
  readonly texts: Texts;
  readonly narrow: boolean;
  /** Where a system's package is shown. */
  readonly packageHref: (id: string) => string;
}) {
  const t = texts.t;
  const de = texts.language.startsWith("de");
  const title = (n: { en: string; de: string }) => (de ? n.de : n.en);
  const [systems, setSystems] = useState<DemoSystem[]>(() => demoSystems(de));
  const [current, setCurrent] = useState(systems[0]!.name);
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  const [openRules, setOpenRules] = useState<ReadonlySet<string>>(() => new Set());
  const [testApp, setTestApp] = useState(DEMO_APPS[0]!.id);
  const [testTool, setTestTool] = useState<string | null>(null);
  const sections = useSections(SECTIONS);
  // The example's rule names follow the language (a real rule keeps the name it was given).
  useEffect(() => setSystems(demoSystems(de)), [de]);

  const system = systems.find((s) => s.name === current) ?? systems[0]!;
  const tools = toolsOf(system);
  const tool = tools.find((x) => x.name === testTool) ?? tools[0]!;
  const appTitle = (id: string) => {
    const app = DEMO_APPS.find((a) => a.id === id);
    return app ? title(app.title) : id;
  };
  const nodeTitle = (name: string) => {
    for (const s of systems) {
      if (s.name === name) return title(s.title);
      const hit = nodesOf(s).find((n) => n.node.name === name);
      if (hit) return title(hit.node.title);
    }
    return name;
  };

  const isTool = (name: string) => systems.some((s) => toolsOf(s).some((x) => x.name === name));

  const result = useMemo(() => {
    const out = new Map<string, boolean>();
    for (const s of systems)
      for (const tl of toolsOf(s))
        for (const app of DEMO_APPS)
          out.set(
            `${app.id}|${tl.name}`,
            evaluate(s.rules, { app: app.id, tool: tl.name }, HOME_TESTS).result.R,
          );
    return out;
  }, [systems]);

  const trace = evaluate(system.rules, { app: testApp, tool: tool.name }, HOME_TESTS);

  const change = (fn: (s: DemoSystem) => DemoSystem) =>
    setSystems((all) => all.map((s) => (s.name === system.name ? fn(s) : s)));
  const changeRule = (id: string, fn: (r: Rule<HomeRight>) => Rule<HomeRight> | null) =>
    change((s) => ({
      ...s,
      rules: {
        ...s.rules,
        rules: s.rules.rules.flatMap((r) => {
          if (r.id !== id) return [r];
          const next = fn(r);
          return next ? [next] : [];
        }),
      },
    }));
  const move = (index: number, by: number) =>
    change((s) => {
      const list = [...s.rules.rules];
      const [rule] = list.splice(index, 1);
      list.splice(index + by, 0, rule!);
      return { ...s, rules: { ...s.rules, rules: list } };
    });
  const toggleOpen = (id: string) =>
    setOpenRules((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const showTest = (systemName: string, app: string, toolName: string) => {
    setCurrent(systemName);
    setTestApp(app);
    setTestTool(toolName);
    sections.open(["test"]);
  };

  /** +R granted, −R taken away, R = left as it is. */
  const sign = (granted: boolean | undefined) =>
    granted === undefined ? "R =" : granted ? "+R" : "\u2212R";
  const mark = (granted: boolean | undefined, small = false) =>
    granted === undefined ? (
      <span className="showcase-rules__keep">{sign(undefined)}</span>
    ) : (
      <Tag tone={granted ? "good" : "bad"} small={small}>
        {sign(granted)}
      </Tag>
    );
  const marks = (g: Granted<HomeRight>) => mark(g.R, true);

  const conditionText = (c: Condition) =>
    t(`showcase.rules.kind.${c.kind}${c.kind === "tool" && isTool(c.value) ? ".is" : ""}.says`, {
      not: c.not ? t("showcase.rules.not") + " " : "",
      value: c.kind === "app" ? appTitle(c.value) : nodeTitle(c.value),
    });
  const ruleSummary = (r: Rule<HomeRight>) => {
    const when =
      r.when.length === 0
        ? t("showcase.rules.always")
        : r.when.map(conditionText).join(` ${t("showcase.rules.and")} `);
    const then = sign(r.does.R ? r.does.R === "grant" : undefined);
    return `${t("showcase.rules.if")} ${when} → ${then}${r.stop ? ` · ${t("showcase.rules.stop")}` : ""}`;
  };

  // --- Overview: the matrix as the result of the rules ---
  // A tool shows its own +R / −R. An open group shows nothing (its rows below say it); a folded one
  // sums up what is inside it: one mark if all agree, else how many of each.
  const cell = (s: DemoSystem, node: DemoNode, app: string) => {
    const leaves = toolsOf(node);
    const yes = leaves.filter((l) => result.get(`${app}|${l.name}`)).length;
    const no = leaves.length - yes;
    if (!node.children) {
      const granted = yes === 1;
      return (
        <button
          type="button"
          className={`showcase-rules__cell showcase-rules__cell--${granted ? "yes" : "no"}`}
          title={t("showcase.rules.overview.why")}
          onClick={() => showTest(s.name, app, node.name)}
        >
          {sign(granted)}
        </button>
      );
    }
    if (!folded.has(node.name)) return null;
    if (no === 0 || yes === 0)
      return (
        <span
          className={`showcase-rules__sum showcase-rules__sum--${no === 0 ? "yes" : "no"}`}
          title={t("showcase.rules.overview.all", { count: leaves.length })}
        >
          {sign(no === 0)} <small>× {leaves.length}</small>
        </span>
      );
    return (
      <span className="showcase-rules__sums">
        <span className="showcase-rules__sum showcase-rules__sum--yes">
          {sign(true)} <small>× {yes}</small>
        </span>
        <span className="showcase-rules__sum showcase-rules__sum--no">
          {sign(false)} <small>× {no}</small>
        </span>
      </span>
    );
  };

  const fold = (name: string) =>
    setFolded((now) => {
      const next = new Set(now);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  const rows = (s: DemoSystem, node: DemoNode, depth: number): ReactNode[] => {
    const open = !folded.has(node.name);
    const row = (
      <tr
        key={node.name}
        className={
          depth === 0 ? "showcase-rules__system" : node.children ? "showcase-rules__group" : ""
        }
      >
        <th scope="row" style={{ paddingLeft: `${0.5 + depth * 1.25}rem` }}>
          {node.children ? (
            <button
              type="button"
              className="showcase-rules__fold"
              aria-expanded={open}
              aria-label={depth === 0 ? title(node.title) : undefined}
              onClick={() => fold(node.name)}
            >
              <span aria-hidden="true">{open ? "▾" : "▸"}</span>
              {depth > 0 && ` ${title(node.title)}`}
            </button>
          ) : null}
          {depth === 0 ? (
            <>
              {" "}
              <a href={packageHref(node.name)} title={t("showcase.rules.overview.package")}>
                {title(node.title)}
              </a>
            </>
          ) : node.children ? null : (
            <span className="showcase-rules__leaf">{title(node.title)}</span>
          )}
        </th>
        {DEMO_APPS.map((app) => (
          <td key={app.id}>{cell(s, node, app.id)}</td>
        ))}
      </tr>
    );
    if (!node.children || !open) return [row];
    return [row, ...node.children.flatMap((c) => rows(s, c, depth + 1))];
  };

  const overview = (
    <>
      <div className="showcase-rules__row">
        <span className="showcase-rules__hint">
          <Tag tone="good" small>
            {sign(true)}
          </Tag>{" "}
          {t("showcase.rules.overview.granted")} ·{" "}
          <Tag tone="bad" small>
            {sign(false)}
          </Tag>{" "}
          {t("showcase.rules.overview.denied")}
        </span>
        <Button small onClick={() => setFolded(new Set())}>
          {t("showcase.rules.overview.open-all")}
        </Button>
        <Button
          small
          onClick={() =>
            setFolded(
              new Set(systems.flatMap((x) => [x.name, ...nodesOf(x).map((n) => n.node.name)])),
            )
          }
        >
          {t("showcase.rules.overview.fold-all")}
        </Button>
      </div>
      <div className="showcase-rules__scroll">
        <table className="showcase-rules__matrix">
          <colgroup>
            <col className="showcase-rules__col-where" />
            {DEMO_APPS.map((app) => (
              <col key={app.id} className="showcase-rules__col-app" />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col">{t("showcase.rules.overview.where")}</th>
              {DEMO_APPS.map((app) => (
                <th scope="col" key={app.id}>
                  <span className="showcase-rules__app">{title(app.title)}</span>
                  <span className="showcase-rules__host">
                    {app.host ?? t("showcase.rules.overview.new-note")}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{systems.flatMap((s) => rows(s, s, 0))}</tbody>
        </table>
      </div>
    </>
  );

  // --- Rules of the chosen system ---
  const valuesOf = (kind: string) =>
    kind === "app"
      ? DEMO_APPS.filter((a) => a.id !== NEW_APP).map((a) => ({
          value: a.id,
          label: title(a.title),
        }))
      : nodesOf(system).map(({ node, depth }) => ({
          value: node.name,
          label: `${"  ".repeat(depth)}${title(node.title)}`,
        }));

  const conditionRow = (rule: Rule<HomeRight>, c: Condition, i: number) => {
    const set = (next: Condition) =>
      changeRule(rule.id, (r) => ({ ...r, when: r.when.map((x, j) => (j === i ? next : x)) }));
    return (
      <div className="showcase-rules__condition" key={i}>
        <select
          aria-label={t("showcase.rules.condition.kind")}
          value={c.kind}
          onChange={(e) =>
            set({ kind: e.target.value, value: valuesOf(e.target.value)[0]?.value ?? "" })
          }
        >
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`showcase.rules.kind.${k}`)}
            </option>
          ))}
          {LATER_KINDS.map((k) => (
            <option key={k} value={k} disabled>
              {t(`showcase.rules.kind.${k}`)} {t("showcase.rules.later")}
            </option>
          ))}
        </select>
        <label className="showcase-rules__not">
          <input
            type="checkbox"
            checked={c.not ?? false}
            onChange={(e) => set({ ...c, not: e.target.checked })}
          />{" "}
          {t("showcase.rules.not")}
        </label>
        <select
          aria-label={t("showcase.rules.condition.value")}
          value={c.value}
          onChange={(e) => set({ ...c, value: e.target.value })}
        >
          {valuesOf(c.kind).map((v) => (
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
          × {t("showcase.rules.condition.remove")}
        </Button>
      </div>
    );
  };

  const nextMark = (m: Mark | undefined): Mark | undefined =>
    m === undefined ? "grant" : m === "grant" ? "deny" : undefined;

  const ruleCard = (rule: Rule<HomeRight>, index: number) => {
    const open = openRules.has(rule.id);
    const count = system.rules.rules.length;
    const head = (
      <div className="showcase-rules__rule-head">
        <span className="showcase-rules__rule-number">{index + 1}.</span>
        <button
          type="button"
          className="showcase-rules__rule-title"
          aria-expanded={open}
          onClick={() => toggleOpen(rule.id)}
        >
          <strong>{rule.name || t("showcase.rules.rule.unnamed")}</strong>
          <span className="showcase-rules__rule-summary">{ruleSummary(rule)}</span>
        </button>
        <Button
          small
          disabled={index === 0}
          aria-label={t("showcase.rules.rule.up")}
          onClick={() => move(index, -1)}
        >
          ↑
        </Button>
        <Button
          small
          disabled={index === count - 1}
          aria-label={t("showcase.rules.rule.down")}
          onClick={() => move(index, 1)}
        >
          ↓
        </Button>
      </div>
    );
    if (!open) return <li key={rule.id}>{head}</li>;
    return (
      <li key={rule.id} className="showcase-rules__rule--open">
        {head}
        <label className="showcase-rules__field">
          <span>{t("showcase.rules.rule.name")}</span>
          <input
            type="text"
            value={rule.name}
            placeholder={t("showcase.rules.rule.name-example")}
            onChange={(e) => changeRule(rule.id, (r) => ({ ...r, name: e.target.value }))}
          />
        </label>
        {!rule.name.trim() && (
          <p className="showcase-rules__error">{t("showcase.rules.rule.name-missing")}</p>
        )}
        <p className="showcase-rules__label">{t("showcase.rules.if")}</p>
        {rule.when.map((c, i) => conditionRow(rule, c, i))}
        <div className="showcase-rules__row">
          <Button
            small
            onClick={() =>
              changeRule(rule.id, (r) => ({
                ...r,
                when: [...r.when, { kind: "app", value: valuesOf("app")[0]!.value }],
              }))
            }
          >
            + {t("showcase.rules.condition.add")}
          </Button>
          <span className="showcase-rules__hint">{t("showcase.rules.condition.all")}</span>
        </div>
        <p className="showcase-rules__label">{t("showcase.rules.then")}</p>
        <div className="showcase-rules__row">
          <button
            type="button"
            className={`showcase-rules__mark showcase-rules__mark--${rule.does.R ?? "keep"}`}
            title={t("showcase.rules.then.click")}
            onClick={() =>
              changeRule(rule.id, (r) => {
                const m = nextMark(r.does.R);
                return { ...r, does: m ? { R: m } : {} };
              })
            }
          >
            {sign(rule.does.R ? rule.does.R === "grant" : undefined)}
          </button>
          <label className="showcase-rules__stop">
            <input
              type="checkbox"
              checked={rule.stop ?? false}
              onChange={(e) => changeRule(rule.id, (r) => ({ ...r, stop: e.target.checked }))}
            />{" "}
            <strong>{t("showcase.rules.stop")}</strong>
            <span className="showcase-rules__hint">{t("showcase.rules.stop.note")}</span>
          </label>
        </div>
        <div className="showcase-rules__row">
          <Button kind="danger" small onClick={() => changeRule(rule.id, () => null)}>
            × {t("showcase.rules.rule.remove")}
          </Button>
          <Button small onClick={() => toggleOpen(rule.id)}>
            {t("showcase.rules.rule.fold")}
          </Button>
        </div>
      </li>
    );
  };

  const addRule = () => {
    const id = `new-${Date.now().toString(36)}`;
    change((s) => ({
      ...s,
      rules: {
        ...s.rules,
        rules: [
          ...s.rules.rules,
          { id, name: "", when: [{ kind: "app", value: DEMO_APPS[0]!.id }], does: { R: "grant" } },
        ],
      },
    }));
    setOpenRules((now) => new Set([...now, id]));
  };

  // --- Test run ---
  const testTable = (tr: Trace<HomeRight>) => (
    <div className="showcase-rules__scroll">
      <table className="showcase-rules__trace">
        <thead>
          <tr>
            <th scope="col">{t("showcase.rules.test.step")}</th>
            <th scope="col">{t("showcase.rules.test.matches")}</th>
            <th scope="col">{t("showcase.rules.test.sets")}</th>
            <th scope="col">{t("showcase.rules.test.after")}</th>
          </tr>
        </thead>
        <tbody>
          {tr.steps.map((step, i) => (
            <tr
              key={step.rule?.id ?? "standard"}
              className={`showcase-rules__step--${step.rule ? step.matched : "standard"}`}
            >
              <th scope="row">
                {step.rule
                  ? `${i}. ${step.rule.name || t("showcase.rules.rule.unnamed")}`
                  : t("showcase.rules.standard")}
              </th>
              <td>
                {step.rule ? (
                  <>
                    {t(`showcase.rules.test.${step.matched}`)}
                    {step.conditions.length > 0 && (
                      <ul className="showcase-rules__checks">
                        {step.conditions.map((c, j) => (
                          <li key={j}>
                            {c.holds === null ? "?" : c.holds ? "✓" : "✗"}{" "}
                            {conditionText(c.condition)}
                          </li>
                        ))}
                      </ul>
                    )}
                    {step.matched === "yes" && step.rule.stop && (
                      <div className="showcase-rules__hint">{t("showcase.rules.test.stopped")}</div>
                    )}
                  </>
                ) : (
                  "–"
                )}
              </td>
              <td>{step.sets.R === undefined ? "–" : mark(step.sets.R, true)}</td>
              <td>{step.matched === "skipped" ? "–" : marks(step.after)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className={`showcase-rules${narrow ? " showcase-rules--narrow" : ""}`}>
      <PageHead title={t("showcase.rules.title")} texts={texts} narrow={narrow}>
        {t("showcase.rules.lead")}
      </PageHead>
      <Notice tone="info">
        <strong>{t("showcase.rules.mockup.title")}</strong> {t("showcase.rules.mockup.body")}{" "}
        <Button
          small
          kind="link"
          onClick={() => {
            setSystems(demoSystems(de));
            setOpenRules(new Set());
          }}
        >
          {t("showcase.rules.mockup.reset")}
        </Button>
      </Notice>

      <Section id="overview" state={sections} title={t("showcase.rules.overview")}>
        <p className="showcase-rules__lead">{t("showcase.rules.overview.lead")}</p>
        {overview}
      </Section>

      <div className="showcase-rules__systems" role="group" aria-label={t("showcase.rules.system")}>
        <span>{t("showcase.rules.system")}</span>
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
            {title(s.title)}
          </button>
        ))}
      </div>

      <Section
        id="standard"
        state={sections}
        title={`${t("showcase.rules.standard")} · ${title(system.title)}`}
        summary={marks(system.rules.standard)}
      >
        <p className="showcase-rules__lead">{t("showcase.rules.standard.lead")}</p>
        <div className="showcase-rules__row">
          <button
            type="button"
            className={`showcase-rules__mark showcase-rules__mark--${system.rules.standard.R ? "grant" : "deny"}`}
            onClick={() =>
              change((s) => ({
                ...s,
                rules: { ...s.rules, standard: { R: !s.rules.standard.R } },
              }))
            }
          >
            {sign(system.rules.standard.R)}
          </button>
          <span className="showcase-rules__hint">{t("showcase.rules.standard.later")}</span>
        </div>
      </Section>

      <Section
        id="rules"
        state={sections}
        title={`${t("showcase.rules.rules")} · ${title(system.title)}`}
        summary={t("showcase.rules.rules.count", { count: system.rules.rules.length })}
      >
        <p className="showcase-rules__lead">{t("showcase.rules.rules.lead")}</p>
        {system.rules.rules.length === 0 ? (
          <p className="showcase-rules__hint">{t("showcase.rules.rules.none")}</p>
        ) : (
          <ol className="showcase-rules__list">{system.rules.rules.map(ruleCard)}</ol>
        )}
        <Button kind="create" onClick={addRule}>
          + {t("showcase.rules.rule.add")}
        </Button>
      </Section>

      <Section
        id="test"
        state={sections}
        title={`${t("showcase.rules.test")} · ${title(system.title)}`}
      >
        <p className="showcase-rules__lead">{t("showcase.rules.test.lead")}</p>
        <div className="showcase-rules__pick">
          <label className="showcase-rules__field">
            <span>{t("showcase.rules.test.app")}</span>
            <select value={testApp} onChange={(e) => setTestApp(e.target.value)}>
              {DEMO_APPS.map((a) => (
                <option key={a.id} value={a.id}>
                  {title(a.title)}
                </option>
              ))}
            </select>
          </label>
          <label className="showcase-rules__field">
            <span>{t("showcase.rules.test.tool")}</span>
            <select value={tool.name} onChange={(e) => setTestTool(e.target.value)}>
              {(system.children ?? []).map((g) => (
                <optgroup key={g.name} label={title(g.title)}>
                  {toolsOf(g).map((x) => (
                    <option key={x.name} value={x.name}>
                      {title(x.title)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        </div>
        <p className="showcase-rules__result">
          <strong>
            {t("showcase.rules.test.result", { app: appTitle(testApp), tool: title(tool.title) })}
          </strong>{" "}
          {marks(trace.result)}
        </p>
        {testTable(trace)}
      </Section>
    </div>
  );
}

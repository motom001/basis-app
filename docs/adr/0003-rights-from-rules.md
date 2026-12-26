# ADR 0003: Rights of connected apps come from rules

**English** · [Deutsch](0003-rights-from-rules.de.md)

- **Status:** replaced by [ADR 0006](0006-one-table-of-rights.md); step 1 was built and its rules move into the one table
- **Date:** 2026-12-13
- **Builds on:** #197 (rights per connected app), #198 (rights matrix page)

## Context

The rights matrix (#198) shows connected apps as columns and systems → groups → tools as rows; each cell holds a level or inherits one. With a few apps and many tools it grows into a large grid where nobody can tell why a cell stands as it does.

Ablago solved the same problem for folder types: a **standard** per folder type, **rules from top to bottom** (if … then ✓/✗, optionally stop) and a **test run** that shows for one person and one folder, step by step, what matched, what was set and how it stood afterwards. The rights are the letters C, R, U, D and P (password).

CustosHome needs the same idea for the MCP interface: which connected app (agent) may reach which system, group or tool. Thomas wants to start small to get a feeling for it.

## Decision

### 1. Step 1: only R, only "which app reads where"

- The only right is **R** (read). An app without R on a tool does not see it in `tools/list` and cannot call it.
- The only subject is the **connected app** (an OAuth connection, a fixed client, an API key). "New app" is any app no rule names; it gets the standard. An API key counts as the app `key:<id>` (#321).
- C, U, D, P (sensitive contents) and B (only after confirmation) come later; the model below takes them without a change of format.
- Tools that change something keep their level from #197 (`confirm`, `write`) as today. R is an extra gate in front: no R, no call. So step 1 can only take rights away, never add any.

### 2. A rule set per system

Like Ablago's rules per folder type, each system (Docker, Home Assistant, Omada …) has its own rule set. This keeps lists short and lets a package bring a sensible rule set for its system.

```ts
interface RuleSet<R extends string> {
  standard: Record<R, boolean>; // holds as long as no rule says otherwise
  rules: Rule<R>[]; // from top to bottom
}
interface Rule<R extends string> {
  id: string;
  name: string;
  when: { kind: string; value: string; not?: boolean }[]; // all must hold; none: always
  does: Partial<Record<R, "grant" | "deny">>; // a right left out stays as it is ("–")
  stop?: boolean; // if it holds, the rules below are not checked
}
```

Kinds of condition in step 1: `app` (app is …) and `tool` (tool is or lies in a group, by its path `docker.containers`). Later kinds are only new entries in the table of tests: person has role, time of day, date, nobody at home, room.

### 3. Evaluation and test run are the same function

`evaluate(ruleSet, context, tests)` starts with the standard, walks the rules from top to bottom, and returns the result **and every step** (conditions with their outcome, what the rule set, the state afterwards, "not checked" after a stop). The server uses the result; the Workbench shows the steps as the test run. So the test run can never disagree with what the server does.

- **Unknown kind of condition** (a rule set written by a newer version): the rule counts as matching for its ✗ only. An unknown condition never grants more.
- **Effective right** = rules (R) and the existing caps: the person behind the connection and the connection's scopes (#197). A connection never gets more than its person.

### 4. The matrix stays, as the result

The matrix page (#198) becomes the overview of the result: each tool shows +R (granted) or −R (taken away); open groups show nothing, a folded group sums up what is inside it ("+R × 2", or "+R × 1 −R × 1"). A click on a cell opens the test run for that app and tool. Below it, per system: standard, rules, test run, laid out like Ablago's.

### 5. Where the code lives

- The engine (`evaluate`, types, validation) is pure TypeScript without dependencies and goes into a new package **`@basis-app/rules`**, so Ablago and CustosHome share it, in the browser and on the server. Ablago can move its folder-type rules onto it later (rights C, R, U, D, P; conditions role, person, field of the folder …).
- `@basis-app/server` keeps the rule sets per system in the `Store` (`rules:<system>`, with a format version), applies them in `authorize` and `tools/list`, logs every change, and needs a fresh sign-in to save a rule set that grants more.
- `@basis-app/workbench` brings the page parts (standard, rule editor, test run) and puts them under the matrix.
- Step 1: the engine is in `packages/rules`, the server part in `Rights.setReadRules` / `mayRead` with the route `PUT /api/rights/rules/<system>`, the page is `ReadRulesPage` (area `read-rules`).

### 6. "None" of the matrix becomes rules

Before read rules, the level "None" in an app's column (or in the default of new apps) was the only way to hide a tool from it. `Rights.moveNoneToReadRules(connections)` moves that into the rules once, at start: per system concerned a block at the end of its rule set, one rule per row with "stop", first the rows of each app, then those of the default, deepest first each (as `lookUp`). "None" becomes −R; another level that stands in front of a "None" keeps R as it is. Being at the end, the block only takes away: every app reads exactly what it read before (a test checks this on many made-up matrices). Then the "None" rows leave the matrix; the other levels stay, since they decide what an app may change. With `hideByRules` (CustosHome) the matrix no longer offers "None" for apps afterwards, so the rules are the one place that hides a tool from an app.

## Consequences

- Admins write a handful of rules ("Claude may read everything", "Logs only for Claude") instead of filling cells, and can see for every cell why it stands so.
- One more concept next to the levels of #197. As long as only R exists, the two do not overlap: R decides "may see and read", the level decides "may change".
- Order matters, as in Ablago. The test run and the "not checked (stop above)" line make that visible.
- Moving the per-connection levels of #197 (`connection-default`, `connection:*`) into rules follows when C/U/D come; until then they stay.

## Not now

C, U, D, P and B; conditions on person, role, time, date or presence; copying rules to other systems; rules that packages bring along. Each one is an issue of its own once step 1 runs.

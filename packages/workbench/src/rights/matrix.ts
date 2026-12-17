/**
 * The rights matrix in the browser (#198): the answer of `GET /api/rights` of `@basis-app/server` (#197), and the
 * same inheritance as the server, so that a changed cell shows at once what holds below it.
 */
import type { RuleSet } from "@basis-app/rules";

export type Level = "none" | "read" | "confirm" | "write";
export const LEVELS: readonly Level[] = ["none", "read", "confirm", "write"];

export interface MatrixRow {
  name: string;
  parent: string | null;
  depth: number;
  kind: "group" | "tool";
  title: { en: string; de: string };
  toolKind?: "read" | "write";
  default?: Level;
  /** Locked for AI assistants until allowed (#344): their default level for this tool. */
  assistant?: Level;
}

export interface MatrixColumn {
  key: string;
  kind: "role" | "person" | "connection" | "connection-default" | "key";
  title: string;
  host?: string;
  account?: { id: string; name: string };
  role?: string;
  scopes?: string[];
  createdAt?: number;
  lastUsedAt?: number | null;
  /** API keys (#321): the key's own level, and for `tool` its one tool. */
  keyLevel?: "read" | "write" | "tool";
  tool?: string | null;
  expiresAt?: number | null;
  /** API keys: the most the key allows before its own cells; with `tools` only those tools. */
  cap?: Level;
  tools?: readonly string[];
}

export interface MatrixCell {
  set: Level | null;
  effective: Level | null;
}

export interface RightsAnswer {
  levels: readonly Level[];
  /** The levels of AI assistants' columns, if fewer: without "None" where read rules hide tools (ADR 0003). */
  connectionLevels?: readonly Level[];
  connectionDefault: Level;
  rows: MatrixRow[];
  columns: MatrixColumn[];
  cells: Record<string, Record<string, MatrixCell>>;
  /** API keys as apps of the read rules (`key:<id>`, #321); absent where the app has none. */
  keys?: readonly { id: string; title: string; account?: { id: string; name: string } }[];
  /** The read rule set of every system (ADR 0003), null where there is none. */
  rules?: Record<string, RuleSet<"R"> | null>;
}

/** Changes not saved yet: column key → row → level (null = inherit). */
export type Changes = Record<string, Record<string, Level | null>>;

/** The row itself, then each group above it, deepest first. */
export function rowPath(name: string): string[] {
  const parts = name.split(".");
  return parts.map((_, i) => parts.slice(0, parts.length - i).join("."));
}

/** The level set right in this cell, with the changes. */
export function setLevel(answer: RightsAnswer, changes: Changes, column: string, row: string) {
  const changed = changes[column];
  if (changed && row in changed) return changed[row] ?? null;
  return answer.cells[column]?.[row]?.set ?? null;
}

function lookUp(answer: RightsAnswer, changes: Changes, column: string, row: string) {
  for (const r of rowPath(row)) {
    const level = setLevel(answer, changes, column, r);
    if (level) return level;
  }
  return null;
}

const RANK: Record<Level, number> = { none: 0, read: 1, confirm: 2, write: 3 };
const lower = (a: Level, b: Level) => (RANK[a] <= RANK[b] ? a : b);

/**
 * The level that holds in a cell: set here, inherited from a group, or from the column's fallback. In the columns
 * of AI assistants, a tool locked for them (#344) caps what is inherited; its own row lifts it, in the column
 * itself or (for an AI assistant that says nothing on it) in the column of new ones.
 */
export function effectiveLevel(
  answer: RightsAnswer,
  changes: Changes,
  column: MatrixColumn,
  row: MatrixRow,
): Level | null {
  const exact = setLevel(answer, changes, column.key, row.name);
  if (exact) return exact;
  const own = lookUp(answer, changes, column.key, row.name);
  const lock = row.assistant;
  const capped = (level: Level) => (lock ? lower(level, lock) : level);
  if (own)
    return column.kind === "connection" || column.kind === "connection-default" ? capped(own) : own;
  switch (column.kind) {
    case "connection":
      return (
        setLevel(answer, changes, "connection-default", row.name) ??
        capped(lookUp(answer, changes, "connection-default", row.name) ?? answer.connectionDefault)
      );
    case "connection-default":
      return capped(answer.connectionDefault);
    case "key": {
      const tools = column.tools;
      const outside =
        tools &&
        (row.kind === "tool"
          ? !tools.includes(row.name)
          : !tools.some((t) => t === row.name || t.startsWith(`${row.name}.`)));
      return outside ? "none" : (column.cap ?? "write");
    }
    case "role":
      return row.default ?? null;
    case "person":
      return (
        (column.role ? lookUp(answer, changes, `role:${column.role}`, row.name) : null) ??
        row.default ??
        null
      );
  }
}

/** The changes as the server takes them; a change back to the saved level is left out. */
export function changeList(answer: RightsAnswer, changes: Changes) {
  const out: { column: string; row: string; level: Level | null }[] = [];
  for (const [column, rows] of Object.entries(changes))
    for (const [row, level] of Object.entries(rows))
      if ((answer.cells[column]?.[row]?.set ?? null) !== level) out.push({ column, row, level });
  return out;
}

/**
 * Rows to show: those whose parents are all open, and with a search only the matches with their groups (all
 * open then).
 */
export function visibleRows(
  rows: readonly MatrixRow[],
  open: ReadonlySet<string>,
  search: string,
  language: string,
): MatrixRow[] {
  const q = search.trim().toLowerCase();
  if (q) {
    const de = language.startsWith("de");
    const hit = new Set<string>();
    for (const r of rows) {
      const title = (de ? r.title.de : r.title.en).toLowerCase();
      if (title.includes(q) || r.name.toLowerCase().includes(q))
        for (const p of rowPath(r.name)) hit.add(p);
    }
    return rows.filter((r) => hit.has(r.name));
  }
  return rows.filter((r) =>
    rowPath(r.name)
      .slice(1)
      .every((p) => open.has(p)),
  );
}

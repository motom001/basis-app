/**
 * The table of rights in the browser (ADR 0006, #481): the answer of `GET /api/rights` of `@basis-app/server`, and
 * what a mark of the table shows and does. A mark stands for one right of one row in one column; on a package,
 * a connection or a group it sums up every tool below.
 */
export type Right = "C" | "R" | "U" | "D" | "X";
/** Create, read, update, delete, execute; in this order in every column. */
export const RIGHTS: readonly Right[] = ["C", "R", "U", "D", "X"];

/** `ask`: allowed, but each call is confirmed first. */
export type Grant = "no" | "ask" | "yes";

export type Level = "none" | "read" | "confirm" | "write";

export interface MatrixRow {
  name: string;
  parent: string | null;
  depth: number;
  kind: "group" | "tool";
  title: { en: string; de: string };
  toolKind?: "read" | "write";
  /** The rights the calls of the tool need. */
  needs?: readonly Right[];
  /** With it, a call needs only what the value of this input needs; without it, all of `needs`. */
  by?: { by: string; values: Readonly<Record<string, readonly Right[]>> };
  /** An update says something else about the tool; until an admin accepts it, a call needs both. */
  reclassified?: true;
  /** With `reclassified`: what counted before, and what the package says now. */
  update?: { before: Needed; now: Needed };
  default?: Level;
  /** Locked for AI assistants until allowed (#344): the most their columns inherit for this tool. */
  assistant?: Level;
  /** With `assistant`: a group above it that is allowed opens it too. */
  opensWithGroup?: true;
}

/** What the calls of a tool need: a list, or a list for each value of an input. */
export type Needed =
  readonly Right[] | { by: string; values: Readonly<Record<string, readonly Right[]>> };

export interface MatrixColumn {
  key: string;
  kind: "role" | "person" | "connection" | "connection-default" | "key" | "key-default";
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
  /** API keys: the most the key allows; with `tools` only those tools. */
  cap?: Level;
  tools?: readonly string[];
}

/** One tool in one column: what holds in the end, for each right it needs. */
export interface TableCell {
  has: Partial<Record<Right, Grant>>;
  /**
   * The rights of which the column allows more than holds: the person, the sign-in or the key itself allow less.
   * `true` comes from an older `@basis-app/server`, which does not say which.
   */
  limited?: true | readonly Right[];
}

/** A change made in the table. */
export interface TableChange {
  id: string;
  at: number;
  by: string | null;
  byName: string | null;
  column: string;
  row: string;
  rights: readonly Right[];
  grant: Grant;
  /** How many tools it changed. */
  tools: number;
  /** `open`: can be taken back. `undone`: was. `changed`: a later change touched the same rows. */
  state: "open" | "undone" | "changed";
}

export interface RightsAnswer {
  rows: MatrixRow[];
  columns: MatrixColumn[];
  table: {
    /** The read rules and levels from before are in the table; what they were is under `{api}/before`. */
    moved: boolean;
    /** By column key, then by tool. */
    cells: Record<string, Record<string, TableCell>>;
    changes: TableChange[];
    /** Rows that may allow less since the move into the table, because their package was not loaded then. */
    closed?: readonly { column: string; row: string }[];
  };
}

/** The row itself, then each group above it, deepest first. */
export function rowPath(name: string): string[] {
  const parts = name.split(".");
  return parts.map((_, i) => parts.slice(0, parts.length - i).join("."));
}

/**
 * Tools without the name of their package in front: an app may name a tool "Docker: List containers" where it stands
 * alone (the question of an AI assistant), but here it stands below its package.
 */
export function shortTitles(rows: readonly MatrixRow[]): MatrixRow[] {
  const packages = new Map(rows.filter((r) => r.depth === 0).map((r) => [r.name, r.title]));
  return rows.map((row) => {
    const of = row.kind === "tool" ? packages.get(row.name.split(".")[0]!) : undefined;
    if (!of) return row;
    const short = (title: string) => {
      const name = [of.de, of.en].find((n) => title.startsWith(`${n}: `));
      return name ? title.slice(name.length + 2) : title;
    };
    return { ...row, title: { en: short(row.title.en), de: short(row.title.de) } };
  });
}

/** What a row is called in front of its name: a package, one of its connections (ADR 0004), a group or a tool. */
export function rowType(row: MatrixRow): "package" | "connection" | "group" | "tool" {
  if (row.kind === "tool") return "tool";
  if (row.depth === 0) return "package";
  return row.name.split(".").pop()!.startsWith("@") ? "connection" : "group";
}

/** The tools of a row: itself, or every tool below. */
export function toolsOf(rows: readonly MatrixRow[], row: MatrixRow): MatrixRow[] {
  return row.kind === "tool"
    ? [row]
    : rows.filter((r) => r.kind === "tool" && r.name.startsWith(`${row.name}.`));
}

const needsOf = (tool: MatrixRow): readonly Right[] =>
  tool.needs ?? (tool.toolKind === "write" ? ["C", "U", "D", "X"] : ["R"]);

/** What an update changes about a tool, for each action it says something else about; `value` is null without actions. */
export function updateOf(
  row: MatrixRow,
): { value: string | null; before: readonly Right[]; now: readonly Right[] }[] {
  if (!row.update) return [];
  const { before, now } = row.update;
  const isList = (n: Needed): n is readonly Right[] => Array.isArray(n);
  // Whoever says nothing about an action needs all four, as on the server.
  const all: readonly Right[] = ["C", "U", "D", "X"];
  const of = (n: Needed, by: string, value: string) =>
    isList(n)
      ? n
      : n.by === by && Object.hasOwn(n.values, value) && n.values[value]!.length
        ? n.values[value]!
        : all;
  const list = isList(now)
    ? [
        {
          value: null,
          before: isList(before)
            ? before
            : RIGHTS.filter((r) => Object.values(before.values).some((v) => v.includes(r))),
          now,
        },
      ]
    : Object.keys(now.values).map((value) => ({
        value,
        before: of(before, now.by, value),
        now: of(now, now.by, value),
      }));
  return list.filter((c) => RIGHTS.some((r) => c.before.includes(r) !== c.now.includes(r)));
}

/** What has to be allowed together so that a right of the tool counts. */
const together = (tool: MatrixRow, right: Right): readonly Right[] =>
  tool.by ? [right] : needsOf(tool);

/** Whether the column allows more of this right than holds. */
const limits = (cell: TableCell | undefined, right: Right): boolean =>
  cell?.limited === true || !!cell?.limited?.includes(right);

/** Whether the package locks this right of the tool for the column until the tool's own row allows it (#344). */
function locks(tool: MatrixRow, column: MatrixColumn, right: Right): boolean {
  if (tool.opensWithGroup) return false;
  if (column.kind !== "connection" && column.kind !== "connection-default") return false;
  return tool.assistant === "none" || (tool.assistant === "read" && right !== "R");
}

export interface Mark {
  /** The tools that need this right. */
  readonly tools: readonly MatrixRow[];
  /** How many of them are allowed. */
  readonly on: number;
  /** One of them may change something without asking first; reading does not count. */
  readonly free: boolean;
  /** Reading (#592): how many of them are asked first. */
  readonly asked: number;
  /** One of them would be allowed here, but the person, the sign-in or the key allows less. */
  readonly limited: boolean;
  /** One of them asks only because nobody said for this column that it may go without. */
  readonly asksByDefault: boolean;
  /** What a click does. */
  readonly click: Click;
}

export type Click =
  | { readonly kind: "take"; readonly rights: readonly Right[] }
  | {
      readonly kind: "give";
      readonly rights: readonly Right[];
      /** The tools it allows. */
      readonly gives: readonly MatrixRow[];
      /** Tools that stay refused: locked by their package, to be allowed on their own row. */
      readonly locked: readonly MatrixRow[];
      /** Tools that stay refused until every right they need is allowed. */
      readonly needMore: readonly MatrixRow[];
    }
  /** Nothing here can be allowed by a click. */
  | {
      readonly kind: "stuck";
      readonly locked: readonly MatrixRow[];
      readonly needMore: readonly MatrixRow[];
      readonly limited: readonly MatrixRow[];
    };

/**
 * The mark of a right in a cell; null when no tool of the row needs it. A click allows it for every tool below, or
 * takes it away once it is allowed wherever a click could allow it. A tool that needs several rights at once
 * (it does not say which of them a call uses) has them together: where all tools of a mark are like that, a click sets all
 * the rights they need.
 */
export function markOf(
  answer: RightsAnswer,
  column: MatrixColumn,
  row: MatrixRow,
  right: Right,
): Mark | null {
  const tools = toolsOf(answer.rows, row).filter((t) => needsOf(t).includes(right));
  if (tools.length === 0) return null;
  const cell = (t: MatrixRow) => answer.table.cells[column.key]?.[t.name];
  const grant = (t: MatrixRow): Grant => cell(t)?.has[right] ?? "no";
  const allowed = tools.filter((t) => grant(t) !== "no");
  const off = tools.filter((t) => grant(t) === "no");

  const rights = tools.every((t) => together(t, right).length > 1)
    ? RIGHTS.filter((r) => tools.some((t) => together(t, right).includes(r)))
    : [right];
  const limited = off.filter((t) => limits(cell(t), right));
  const open = off.filter((t) => !limited.includes(t));
  const locked = row.kind === "tool" ? [] : open.filter((t) => locks(t, column, right));
  const rest = open.filter((t) => !locked.includes(t));
  const gives = rest.filter((t) => together(t, right).every((r) => rights.includes(r)));
  const needMore = rest.filter((t) => !gives.includes(t));
  const click: Click = gives.length
    ? { kind: "give", rights, gives, locked, needMore }
    : allowed.length
      ? { kind: "take", rights }
      : { kind: "stuck", locked, needMore, limited };
  return {
    tools,
    on: allowed.length,
    free: right !== "R" && allowed.some((t) => grant(t) === "yes"),
    asked: right === "R" ? allowed.filter((t) => grant(t) === "ask").length : 0,
    limited: tools.some((t) => limits(cell(t), right)),
    asksByDefault: allowed.some((t) => grant(t) === "ask" && limits(cell(t), right)),
    click,
  };
}

/** What a column may do in one package: how many tools per right, without asking and after asking. */
export interface PackageRights {
  readonly row: MatrixRow;
  readonly free: readonly RightCount[];
  readonly asked: readonly RightCount[];
}

export interface RightCount {
  readonly right: Right;
  /** The tools allowed this way, of all tools that need the right. */
  readonly on: number;
  readonly of: number;
}

/** The rights of one column in short: a line per package in which something is allowed, and how many have nothing. */
export function summaryOf(
  answer: RightsAnswer,
  column: string,
): { readonly packages: readonly PackageRights[]; readonly without: number } {
  const cells = answer.table.cells[column] ?? {};
  const all = answer.rows
    .filter((r) => r.depth === 0)
    .map((row): PackageRights => {
      const tools = toolsOf(answer.rows, row);
      const count = (grant: Grant) =>
        RIGHTS.map((right) => {
          const need = tools.filter((t) => needsOf(t).includes(right));
          const on = need.filter((t) => cells[t.name]?.has[right] === grant).length;
          return { right, on, of: need.length };
        }).filter((c) => c.on > 0);
      return { row, free: count("yes"), asked: count("ask") };
    });
  const packages = all.filter((p) => p.free.length > 0 || p.asked.length > 0);
  return { packages, without: all.length - packages.length };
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

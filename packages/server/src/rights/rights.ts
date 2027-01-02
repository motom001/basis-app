import {
  type Rule,
  type RuleSet,
  type Tests,
  evaluate,
  LIMITS,
  inPath,
  parseRuleSet,
} from "@basis-app/rules";
import { type Actor, isAdmin, requireFresh } from "../accounts/accounts.js";
import type { Clock } from "../clock.js";
import { Forbidden, Refused } from "../errors.js";
import type { AuditLog } from "../log/audit.js";
import { newId } from "../secrets.js";
import type { Account, Store } from "../store/types.js";
import {
  type AllGrants,
  CHANGES,
  type Grant,
  GRANTS,
  type Grants,
  type Level,
  type NeededRights,
  RIGHTS,
  ROOT,
  type Right,
  type RightsByInput,
  type RightsTable,
  type TableRow,
  allNeeded,
  bothNeeded,
  grantFor,
  grantsOfLevel,
  grantsOfRow,
  isByInput,
  levelOfGrants,
  lowerGrant,
  lowerGrants,
  neededFor,
  sameGrants,
  sameNeeds,
  unaskedOfRow,
} from "./grants.js";

/**
 * Rights per person and per tool (#25). An app registers its tools (MCP tools, API routes, actions) with a
 * default level; admins set levels per role and override them per person. `authorize` answers allow, confirm or
 * deny, the same for MCP tools, web routes and API keys.
 *
 * Levels, lowest first: `none`, `read`, `confirm` (write only after confirmation, #26), `write`. The effective
 * level is the lowest of the person's level and the cap of the connection (its scopes). Connections and API keys
 * never carry admin rights (Ablago): an admin acting through them works with their everyday rights, which are
 * the rights of the role `person` plus their own overrides.
 *
 * Groups (#197): a tool name is a path (`docker.containers.list`); a level set on `docker.containers` or `docker`
 * holds for every tool below it unless a deeper row has its own. Levels can also be set per connection (an OAuth
 * grant): own row, else the connection default (a column of its own), else `connectionDefault`. A connection
 * never gets more than its person. Per API key likewise (#321): its own row, else no further cap than its level.
 * A tool may lock itself for AI assistants (`assistant`, #344): what a connection inherits for it is capped by
 * that level; only the tool's own row lifts it, in the connection's column or in the column of new ones.
 *
 * Read rules (ADR 0003): each system (the first part of a tool name, `docker`) may have a rule set that says
 * which connected app may read its tools at all: a standard, then rules from top to bottom (`@basis-app/rules`).
 * Without R a connection does not see the tool and cannot call it. A system without a rule set is not gated.
 * R only takes away: what a connection may change still comes from the levels.
 *
 * Asking: nobody chose that a change of a person is asked, it is the default of the tool. So where an admin allows an app
 * something without asking (`setGrant` with `yes`), that default gives way for this app. A row of the person or of the
 * role that says `ask` stays, and so does everything they may not do at all.
 *
 * One table (ADR 0006, #481): a row may also set the rights C, R, U, D and X one by one (`setGrant`), at once and
 * for everything below it. `moveToTable` turns the read rules and levels of the apps into that table; from then on
 * a new app starts with a copy of the column of new ones, and every change can be taken back (`undo`).
 */
export type { Level } from "./grants.js";
export const LEVELS: readonly Level[] = ["none", "read", "confirm", "write"];

export interface ToolInfo {
  /** Stable name, for example `pantry.list` or `pantry.add`. */
  name: string;
  /** What the tool does, for the rights page. */
  title: { en: string; de: string };
  /** A read tool only needs `read`; a write tool runs with `write` and asks with `confirm`. Either asks where the table says so. */
  kind: "read" | "write";
  /** Level when neither the role nor the person has one. Default: `read` for read tools, `confirm` else. */
  level?: Level;
  /**
   * The rights a call needs, all of them, or by one of its inputs (ADR 0006). Default: `R` for a read tool; for a
   * write tool C, U, D and X, since it does not say which of them it uses.
   */
  rights?: NeededRights;
  /**
   * Default for AI assistants (#344): caps what a connection inherits for this tool (from a group, the column of
   * new AI assistants or `connectionDefault`) until an admin sets the tool's own row in that connection's column
   * (or in the column of new AI assistants).
   * A network scan says `none`: locked for AI assistants until allowed, while people still use it in the browser.
   */
  assistant?: Level;
}

export type Decision = "allow" | "confirm" | "deny";

/** The scopes of the connection a request came through; null for a person in their browser. */
export interface Through {
  scopes: readonly string[];
  /** The highest level, instead of the one from the scopes (API keys, #45). */
  cap?: Level;
  /** The connection (OAuth grant id) whose own levels apply as well (#197). */
  connection?: string;
  /** For read rules where there is no connection: the app it counts as (API keys: `key:<id>`, #321). */
  app?: string;
  /** Only these tools; every other is denied (API keys of the level `tool`, #45). */
  tools?: readonly string[];
  /** The extra rights an API key was given (#349); other callers through something have none. */
  extras?: readonly string[];
}

/**
 * Does the caller carry this extra right of an API key (#349)? The person in the browser (`through: null`)
 * always, an API key only when it was given it, an AI connection never.
 */
export function hasExtra(through: Through | null, extra: string): boolean {
  return through === null || (through.extras ?? []).includes(extra);
}

/** Title of a group of tools (`docker`, `docker.containers`) for the rights matrix. */
export interface GroupInfo {
  name: string;
  title: { en: string; de: string };
}

export interface RightsOptions {
  tools?: readonly ToolInfo[];
  groups?: readonly GroupInfo[];
  /**
   * Level of a connection for rows that neither the connection nor the connection default sets. Default `write`:
   * no cap beyond person and scopes. CustosHome starts new connections read-only with `read`.
   */
  connectionDefault?: Level;
  /**
   * Read rules alone hide tools from connected apps: a connection column (and the default of new ones) refuses
   * the level `none`, so the rules page shows everything an app cannot see (ADR 0006, decision 5). Call
   * `moveNoneToReadRules` at start to carry over what was set before. Default false.
   */
  hideByRules?: boolean;
  /**
   * A tool that locks itself for AI assistants (`assistant`) and changes something is locked for API keys too, until
   * a row of the key's column allows it: its own or that of a group or package above it. Only what a key may do
   * without any row leaves it closed. Default false: a key is not affected.
   */
  lockKeys?: boolean;
  /**
   * Allowing a group or package for an AI assistant opens the tools below it that lock themselves (`assistant`) too, as
   * for every other tool. What no row allows stays locked. Default false: only the tool's own row lifts the lock.
   */
  groupsOpenLocked?: boolean;
  /** The highest level a connection with these scopes may use. Default: `mcp:write` → write, `mcp:read` → read. */
  scopeCap?: (scopes: readonly string[]) => Level;
}

const rank = (level: Level) => LEVELS.indexOf(level);
const lower = (a: Level, b: Level) => (rank(a) <= rank(b) ? a : b);
const higher = (a: Grant, b: Grant) => GRANTS.indexOf(a) > GRANTS.indexOf(b);

/** What a tool needs that says nothing about it. */
const strictNeeds = (kind: ToolInfo["kind"]): NeededRights => (kind === "read" ? ["R"] : CHANGES);

/** What the calls of this tool need, as it says itself. */
export const needsOf = (tool: Pick<ToolInfo, "kind" | "rights">): NeededRights =>
  tool.rights && allNeeded(tool.rights).length ? tool.rights : strictNeeds(tool.kind);

/** What an app may do with a tool at all, for lists: the decision, and with needs by an input its open values. */
export interface Offer {
  decision: Decision;
  /** Only where some values are refused: those that are not. */
  only?: { input: string; values: string[] };
}
const ROLE_KEY = (role: string) => `rights.role.${role}`;
const PERSON_KEY = (id: string) => `rights.person.${id}`;
const CONNECTION_KEY = (id: string) => `rights.connection.${id}`;
const CONNECTION_DEFAULT_KEY = "rights.connection-default";
const KEY_KEY = (id: string) => `rights.key.${id}`;
const KEY_DEFAULT_KEY = "rights.key-default";
/** Set once the apps' rights are in the one table (ADR 0006). */
const TABLE_KEY = "rights.table";
/** The read rules and levels as they were before the move, to look at. */
const BEFORE_TABLE_KEY = "rights.before-table";
/** Rows that may allow less since the move, because their package was not loaded then. */
const CLOSED_KEY = "rights.closed";
const CHANGES_KEY = "rights.changes";
/** What each tool was last taken to need, by {@link withoutInstance}. */
const NEEDS_KEY = "rights.needs";
/** Changes kept to take back. */
export const CHANGES_KEPT = 50;
/** Stands for an app no rule names; never the id of a connection or key. */
const UNKNOWN_APP = "\u0000new";
/** How an API key is named as an app (`Through.app`, read rules): `key:<id>`. */
export const KEY_APP_PREFIX = "key:";
/**
 * A tool or group name: dot-separated parts of a-z, 0-9, `_` and `-`. A part after the first may start with `@`:
 * the instance of a package (ADR 0004), as in `wallbox.@garage.status`.
 */
const NAME = /^(?=.{1,120}$)[a-z][a-z0-9_-]*(\.@?[a-z][a-z0-9_-]*)*$/u;
const RULES_KEY = (system: string) => `rights.rules.${system}`;
/** Set once "none" of connected apps has moved from the matrix into read rules. */
const FROM_MATRIX_KEY = "rights.from-matrix";

/** Names of the rules `moveNoneToReadRules` writes; the page shows each rule's conditions beside it. */
export const MATRIX_RULE_NAMES = {
  en: { none: "From the rights matrix: None", keep: "From the rights matrix: own level" },
  de: { none: "Aus den Berechtigungen: Keins", keep: "Aus den Berechtigungen: eigene Stufe" },
} as const;

/** The rights of read rules; step 1 knows only R (read). */
export type ReadRight = "R";
export const READ_RIGHTS: readonly ReadRight[] = ["R"];

/** What a read rule is checked against: the connection (OAuth grant id) and the full tool name. */
export interface ReadContext {
  app: string;
  tool: string;
}

/** Kinds of condition of read rules: `app` is the connection, `tool` a tool or a group it lies in. */
export const READ_TESTS: Tests<ReadContext> = {
  app: (value, c) => c.app === value,
  tool: (value, c) => inPath(value, c.tool),
};

/** The system a tool or group belongs to: `docker` for `docker.containers.list`. */
export const systemOf = (name: string): string => name.split(".")[0]!;

/**
 * A column of the rights matrix: a role, a person, a connection, the default of new connections or keys, or an API key
 * (#321). A key column may carry what the key itself allows (`cap`, `tools`), so the matrix shows it as inherited.
 */
export type RightsColumn =
  | { kind: "role"; id: string }
  | { kind: "person"; id: string }
  | { kind: "connection"; id: string }
  | { kind: "connection-default" }
  | { kind: "key-default" }
  | { kind: "key"; id: string; cap?: Level; tools?: readonly string[] };

/** A row of a column that may allow less since the move into the table ({@link Rights.closedByMove}). */
export interface ClosedRow {
  column: string;
  row: string;
}

/** One row of the rights matrix: a group or a tool. */
export interface MatrixRow {
  name: string;
  parent: string | null;
  depth: number;
  kind: "group" | "tool";
  title: { en: string; de: string };
  toolKind?: "read" | "write";
  /** The rights the calls of the tool need (ADR 0006). */
  needs?: readonly Right[];
  /** With it, a call needs only what the value of this input needs; without it, all of `needs`. */
  by?: RightsByInput;
  /**
   * An update says the tool needs less, or something else, and someone could do more by that. Until an admin accepts
   * it (`acceptNeeds`), a call needs both; `needs` and `by` say so.
   */
  reclassified?: true;
  /** With `reclassified`: what was taken from the tool before, and what it says now. */
  update?: { before: NeededRights; now: NeededRights };
  /** The tool's own default level. */
  default?: Level;
  /** The tool's default for AI assistants, where it locks itself (#344). */
  assistant?: Level;
  /** With `assistant`: a group above it that is allowed opens it too (`groupsOpenLocked`). */
  opensWithGroup?: true;
}

export interface MatrixCell {
  set: Level | null;
  effective: Level | null;
}

export interface RightsMatrix {
  rows: MatrixRow[];
  /** By `columnKey(column)`, then by row name. */
  cells: Record<string, Record<string, MatrixCell>>;
}

/** Whose rights further narrow a column: the person behind an app, and what was agreed to for it. */
export interface ColumnLimits {
  account?: Account;
  /** The scopes of a connection. */
  scopes?: readonly string[];
  cap?: Level;
  tools?: readonly string[];
}

/** One tool in one column of the table (ADR 0006). */
export interface TableCell {
  /** What holds in the end for each right the tool needs: table, person, scopes, lock and rules together. */
  has: Grants;
  /** The rights of which the column allows more than holds: the person, the scopes or the key itself allow less. */
  limited?: readonly Right[];
}

/** A change of the table that can be taken back. */
export interface TableChange {
  id: string;
  at: number;
  /** Id of the account that made it; null: the app itself. */
  by: string | null;
  column: string;
  row: string;
  rights: readonly Right[];
  grant: Grant;
  /** How many tools it changed. */
  tools: number;
  /** `open`: can be taken back. `undone`: was. `changed`: a later change touched the same rows. */
  state: "open" | "undone" | "changed";
}

interface StoredChange extends Omit<TableChange, "state"> {
  before: Record<string, TableRow | null>;
  after: Record<string, TableRow | null>;
  undone?: true;
}

/** `role:person`, `person:<id>`, `connection:<id>`, `connection-default`, `key:<id>`, `key-default`. */
export function columnKey(column: RightsColumn): string {
  return column.kind === "connection-default" || column.kind === "key-default"
    ? column.kind
    : `${column.kind}:${column.id}`;
}

/** The column of a key; null if it is none. */
export function columnOf(key: unknown): RightsColumn | null {
  if (key === "connection-default" || key === "key-default") return { kind: key };
  if (typeof key !== "string") return null;
  const m = /^(role|person|connection|key):([A-Za-z0-9_.-]{1,100})$/u.exec(key);
  return m ? ({ kind: m[1], id: m[2] } as RightsColumn) : null;
}

/** A tool without the instance in its name: all instances of a package share what its tools need. */
const withoutInstance = (name: string) =>
  name
    .split(".")
    .filter((part) => !part.startsWith("@"))
    .join(".");

/** The row itself, then each group above it, deepest first: `a.b.c`, `a.b`, `a`. */
export function rowPath(name: string): string[] {
  const parts = name.split(".");
  return parts.map((_, i) => parts.slice(0, parts.length - i).join("."));
}

/** The level a table gives a row: its own, else the nearest group's. */
export function lookUp(table: Record<string, Level>, name: string): Level | undefined {
  for (const row of rowPath(name)) if (table[row]) return table[row];
  return undefined;
}

/** The rights a table gives a row: for each right the nearest row that sets it, itself first, {@link ROOT} last. */
function rowGrants(table: RightsTable, name: string): Grants {
  const out: Grants = {};
  for (const row of [...rowPath(name), ROOT]) {
    const here = grantsOfRow(table[row]);
    for (const r of RIGHTS) if (!out[r] && here[r]) out[r] = here[r];
  }
  return out;
}

/** The rights the nearest row that sets them allows without asking, because an admin said so. */
function unaskedIn(table: RightsTable, name: string): readonly Right[] {
  return RIGHTS.filter((r) => {
    const row = rowPath(name).find((n) => grantsOfRow(table[n])[r]);
    return row !== undefined && unaskedOfRow(table[row]).includes(r);
  });
}

/** A row without some of its rights; null when it sets nothing else. */
function rowWithout(row: TableRow | undefined, rights: readonly Right[]): TableRow | null {
  const grants = grantsOfRow(row);
  const left = RIGHTS.filter((r) => grants[r] && !rights.includes(r));
  return left.length ? rowOf(grants, left, unaskedOfRow(row)) : null;
}

const rowOf = (
  grants: Grants,
  rights: readonly Right[],
  unasked: readonly Right[],
): Exclude<TableRow, Level> => {
  const free = rights.filter((r) => unasked.includes(r));
  return {
    ...Object.fromEntries(rights.map((r) => [r, grants[r]])),
    ...(free.length ? { unasked: free } : {}),
  };
};

/** What a caller with these rights may do in a call that needs `needs`. */
function decisionOf(tool: ToolInfo, grants: AllGrants, needs: readonly Right[]): Decision {
  const grant = grantFor(grants, needs);
  if (grant !== "ask") return grant === "no" ? "deny" : "allow";
  // A read tool that needs more than reading (an update says so) has no preview of a change to confirm.
  if (tool.kind === "read" && needs.some((r) => r !== "R")) return "deny";
  return "confirm";
}

/** The column of the app a request came through; null when it has none. */
export const columnOfApp = (through: Through): RightsColumn | null =>
  through.connection
    ? { kind: "connection", id: through.connection }
    : through.app?.startsWith(KEY_APP_PREFIX)
      ? { kind: "key", id: through.app.slice(KEY_APP_PREFIX.length) }
      : null;

/** What the rights of a person go by. */
type Holder = Pick<Account, "id" | "role" | "locked">;
/** Somebody without rows of their own; no account has an empty id. */
const NEWCOMER: Holder = { id: "", role: "person", locked: false };

const isStart = (column: RightsColumn) =>
  column.kind === "connection-default" || column.kind === "key-default";

const isApp = (column: RightsColumn) =>
  column.kind === "connection" ||
  column.kind === "connection-default" ||
  column.kind === "key" ||
  column.kind === "key-default";

const sameRow = (a: TableRow | null, b: TableRow | null) => {
  if (a === null || b === null) return a === b;
  const [x, y] = [grantsOfRow(a), grantsOfRow(b)];
  const [free, freeToo] = [unaskedOfRow(a), unaskedOfRow(b)];
  return RIGHTS.every((r) => x[r] === y[r] && free.includes(r) === freeToo.includes(r));
};

export function defaultScopeCap(scopes: readonly string[]): Level {
  if (scopes.includes("mcp:write")) return "write";
  if (scopes.includes("mcp:read")) return "read";
  return "none";
}

export class Rights {
  private readonly tools = new Map<string, ToolInfo>();
  private readonly groupInfo = new Map<string, GroupInfo>();
  private readonly scopeCap: (scopes: readonly string[]) => Level;
  readonly connectionDefault: Level;
  readonly hideByRules: boolean;
  private readonly lockKeys: boolean;
  private readonly groupsOpenLocked: boolean;
  /** Changes of the stored columns run one after the other, so none is lost. */
  private tail: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly store: Store,
    private readonly log: AuditLog,
    private readonly clock: Clock,
    options: RightsOptions = {},
  ) {
    for (const tool of options.tools ?? []) this.register(tool);
    for (const group of options.groups ?? []) this.registerGroup(group);
    this.scopeCap = options.scopeCap ?? defaultScopeCap;
    this.connectionDefault = options.connectionDefault ?? "write";
    this.hideByRules = options.hideByRules ?? false;
    this.lockKeys = options.lockKeys ?? false;
    this.groupsOpenLocked = options.groupsOpenLocked ?? false;
  }

  /** Adds a tool; registering the same name again replaces it. */
  register(tool: ToolInfo): void {
    if (!NAME.test(tool.name)) throw new Error(`Bad tool name: ${tool.name}`);
    this.tools.set(tool.name, tool);
  }

  /** Removes a tool (a package that brought it was removed). Stored levels stay, in case it comes back. */
  unregister(name: string): void {
    this.tools.delete(name);
  }

  /** Gives a group of tools a title for the rights matrix; without one the matrix shows its name. */
  registerGroup(group: GroupInfo): void {
    if (!NAME.test(group.name)) throw new Error(`Bad group name: ${group.name}`);
    this.groupInfo.set(group.name, group);
  }

  /** Removes the title of a group (an instance that was removed, ADR 0004). */
  unregisterGroup(name: string): void {
    this.groupInfo.delete(name);
  }

  groups(): GroupInfo[] {
    return [...this.groupInfo.values()];
  }

  /** A row is a tool, a registered group, or a group some tool lies in. */
  isRow(name: string): boolean {
    if (this.tools.has(name) || this.groupInfo.has(name)) return true;
    for (const t of this.tools.keys()) if (t.startsWith(`${name}.`)) return true;
    return false;
  }

  list(): ToolInfo[] {
    return [...this.tools.values()];
  }

  private tool(name: string): ToolInfo {
    const tool = this.tools.get(name);
    if (!tool) throw new Refused("not-found", `No such tool: ${name}`);
    return tool;
  }

  private async table(key: string): Promise<RightsTable> {
    return { ...(await this.store.settings.get<RightsTable>(key)) };
  }

  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = this.tail.then(work, work);
    this.tail = next.catch(() => undefined);
    return next;
  }

  /**
   * The rows of a column. Once the apps' rights are in the one table, an app without rows of its own starts with
   * a copy of the column of new ones and what holds without any row.
   */
  private async rowsOf(column: RightsColumn): Promise<RightsTable> {
    const own = await this.table(this.keyOf(column));
    if ((column.kind !== "connection" && column.kind !== "key") || ROOT in own) return own;
    if (!(await this.moved())) return own;
    const start: RightsColumn = {
      kind: column.kind === "key" ? "key-default" : "connection-default",
    };
    return { [ROOT]: this.baseOf(column), ...(await this.table(this.keyOf(start))), ...own };
  }

  /** What an app's column gives without any row. */
  private baseOf(column: RightsColumn): Level {
    return column.kind === "key" || column.kind === "key-default"
      ? "write"
      : this.connectionDefault;
  }

  /** Keeps the start of an app that is used for the first time, so later changes for new apps pass it by. */
  private async settle(column: RightsColumn): Promise<void> {
    if (ROOT in (await this.table(this.keyOf(column)))) return;
    if (!(await this.moved())) return;
    await this.inTurn(async () =>
      this.store.settings.set(this.keyOf(column), await this.rowsOf(column)),
    );
  }

  /** What a person may do with a tool. With `everyday`, an admin counts as the role `person`. */
  private async personGrants(
    account: Holder,
    tool: ToolInfo,
    everyday: boolean,
  ): Promise<AllGrants> {
    if (account.locked) return grantsOfLevel("none");
    const role = everyday && account.role === "admin" ? "person" : account.role;
    return {
      ...grantsOfLevel(tool.level ?? (tool.kind === "read" ? "read" : "confirm")),
      ...rowGrants(await this.table(ROLE_KEY(role)), tool.name),
      ...rowGrants(await this.table(PERSON_KEY(account.id)), tool.name),
    };
  }

  /**
   * What the person gives an app: where only the default of the tool asks, the app's column decides whether it does.
   */
  private async personFor(
    account: Holder,
    tool: ToolInfo,
    column: RightsColumn | null,
  ): Promise<AllGrants> {
    const grants = { ...(await this.personGrants(account, tool, true)) };
    if (!column) return grants;
    const unasked = unaskedIn(await this.rowsOf(column), tool.name);
    if (unasked.length === 0) return grants;
    const chosen = await this.chosenFor(account, tool.name);
    for (const r of unasked) if (grants[r] === "ask" && !chosen[r]) grants[r] = "yes";
    return grants;
  }

  /** What a row of the person or of their role says, for apps. */
  private async chosenFor(account: Holder, name: string): Promise<Grants> {
    const role = account.role === "admin" ? "person" : account.role;
    return {
      ...rowGrants(await this.table(ROLE_KEY(role)), name),
      ...rowGrants(await this.table(PERSON_KEY(account.id)), name),
    };
  }

  /**
   * The rights that `setGrant` with `yes` in the column of this app has to allow so that such a call runs without asking;
   * null when that would not end the questions: a row of the person or the role asks, or the sign-in or the key allows
   * less.
   */
  async neededUnasked(input: {
    account: Account;
    tool: string;
    through: Through;
    args?: unknown;
  }): Promise<readonly Right[] | null> {
    const tool = this.tool(input.tool);
    const { account, through } = input;
    if (!columnOfApp(through) || (await this.authorize(input)) === "deny") return null;
    const most = grantsOfLevel(through.cap ?? this.scopeCap(through.scopes));
    const person = await this.personGrants(account, tool, true);
    const chosen = await this.chosenFor(account, tool.name);
    // What counts once the change is made: `setGrant` first takes over what the tools say.
    const needs = neededFor((await this.needsShown()).of(tool), input.args);
    return needs.every(
      (r) => most[r] === "yes" && (person[r] === "yes" || (person[r] === "ask" && !chosen[r])),
    )
      ? needs
      : null;
  }

  /**
   * The most a column allows of a tool while no row says anything, where any row lifts the lock (`lockKeys`,
   * `groupsOpenLocked`); undefined: no such lock.
   */
  private openLock(column: RightsColumn, name: string): Level | undefined {
    const tool = this.tools.get(name);
    if (column.kind === "connection" || column.kind === "connection-default")
      return this.groupsOpenLocked ? tool?.assistant : undefined;
    if (!this.lockKeys || (column.kind !== "key" && column.kind !== "key-default"))
      return undefined;
    return tool?.kind === "write" ? tool.assistant : undefined;
  }

  /**
   * What an app's column gives a row, before person, scopes and rules. A tool locked for AI assistants (#344) caps
   * what it inherits; only its own row lifts that, here or (for an app that follows it) in the column of new ones.
   * With `lockKeys` and `groupsOpenLocked` a row above it lifts the lock as well.
   */
  private grantsIn(
    column: RightsColumn,
    own: RightsTable,
    defaults: RightsTable,
    name: string,
    locked = true,
  ): AllGrants {
    const openLock = locked ? this.openLock(column, name) : undefined;
    if (openLock) {
      const { [ROOT]: start, ...rows } = own;
      const { [ROOT]: _start, ...rowsOfNew } = defaults;
      const without = { ...grantsOfLevel(this.baseOf(column)), ...grantsOfRow(start) };
      return {
        ...lowerGrants(without, grantsOfLevel(openLock)),
        ...rowGrants(rowsOfNew, name),
        ...rowGrants(rows, name),
      };
    }
    const base = grantsOfLevel(this.baseOf(column));
    const assistant = column.kind === "connection" || column.kind === "connection-default";
    const lock = locked && assistant ? this.tools.get(name)?.assistant : undefined;
    const cap = lock ? grantsOfLevel(lock) : null;
    const exact = grantsOfRow(own[name]);
    const near = rowGrants(own, name);
    const exactDefault = grantsOfRow(defaults[name]);
    const nearDefault = rowGrants(defaults, name);
    const of = (r: Right): Grant => {
      if (exact[r]) return exact[r];
      const inherited = near[r] ?? (exactDefault[r] ? null : (nearDefault[r] ?? base[r]));
      if (inherited === null) return exactDefault[r]!;
      return cap ? lowerGrant(inherited, cap[r]) : inherited;
    };
    return { C: of("C"), R: of("R"), U: of("U"), D: of("D"), X: of("X") };
  }

  /** The column an app follows while it has no {@link ROOT} of its own; API keys followed none before the table. */
  private async defaultsOf(column: RightsColumn): Promise<RightsTable> {
    return column.kind === "connection" ? this.table(CONNECTION_DEFAULT_KEY) : {};
  }

  private async appGrants(column: RightsColumn, name: string): Promise<AllGrants> {
    return this.grantsIn(column, await this.rowsOf(column), await this.defaultsOf(column), name);
  }

  /**
   * The person's own level for a tool: their override, else their role's, else the tool's default. With
   * `everyday`, an admin counts as the role `person` (connections and API keys).
   */
  async levelOf(account: Account, toolName: string, everyday = false): Promise<Level> {
    return levelOfGrants(await this.personGrants(account, this.tool(toolName), everyday));
  }

  /**
   * Allow, confirm or deny one use of a tool by a person, in the browser (`through` null) or a connection. `args` are
   * the checked arguments of the call, for a tool that needs different rights by one of them; without them, the
   * answer holds for every call.
   */
  async authorize(input: {
    account: Account;
    tool: string;
    through: Through | null;
    args?: unknown;
  }): Promise<Decision> {
    const tool = this.tool(input.tool);
    const grants = await this.heldBy(input, tool);
    if (!grants) return "deny";
    const needs = (await this.needsNow())(tool);
    return decisionOf(tool, grants, neededFor(needs, input.args));
  }

  /** What a tool says about itself, for a page that names it; null when there is no such tool. */
  info(name: string): ToolInfo | null {
    return this.tools.get(name) ?? null;
  }

  /** The rights one call of a tool needs. */
  async neededBy(name: string, args: unknown): Promise<readonly Right[]> {
    return neededFor((await this.needsNow())(this.tool(name)), args ?? {});
  }

  /** What a list of tools offers: a tool is open when some call of it is. */
  async offer(input: { account: Account; tool: string; through: Through | null }): Promise<Offer> {
    const tool = this.tool(input.tool);
    const grants = await this.heldBy(input, tool);
    if (!grants) return { decision: "deny" };
    const needs = (await this.needsNow())(tool);
    if (!isByInput(needs)) return { decision: decisionOf(tool, grants, needs) };
    const all = Object.keys(needs.values);
    const decided = all.map((v) => decisionOf(tool, grants, neededFor(needs, { [needs.by]: v })));
    const values = all.filter((_, i) => decided[i] !== "deny");
    return {
      decision: decided.includes("confirm")
        ? "confirm"
        : decided.includes("allow")
          ? "allow"
          : "deny",
      ...(values.length < all.length ? { only: { input: needs.by, values } } : {}),
    };
  }

  /** What holds for a caller and a tool, right by right; null when nothing does. */
  private async heldBy(
    input: { account: Account; through: Through | null },
    tool: ToolInfo,
  ): Promise<AllGrants | null> {
    const { through } = input;
    if (!through) return this.personGrants(input.account, tool, false);
    const column = columnOfApp(through);
    if (column) await this.settle(column);
    let grants = await this.personFor(input.account, tool, column);
    grants = lowerGrants(grants, grantsOfLevel(through.cap ?? this.scopeCap(through.scopes)));
    if (column) grants = lowerGrants(grants, await this.appGrants(column, tool.name));
    if (through.tools && !through.tools.includes(tool.name)) return null;
    const app = through.connection ?? through.app;
    if (app && !(await this.mayRead(app, tool.name))) return null;
    return grants;
  }

  /**
   * What the calls of each tool need now. A tool that says something else than what was taken from it before (an
   * update of its package) needs both, so an update never widens what anyone may do. A tool nothing was taken from
   * yet counts as one that said nothing.
   */
  private async needsNow(): Promise<(tool: ToolInfo) => NeededRights> {
    const taken = await this.store.settings.get<Record<string, NeededRights>>(NEEDS_KEY);
    return (tool) => {
      const before = takenOf(taken, tool);
      const now = needsOf(tool);
      return sameNeeds(now, before) ? now : bothNeeded(now, before);
    };
  }

  /**
   * The tools (by {@link withoutInstance}) that say something new by which someone could do more than before: a role, a
   * person, an app, a key, or a new one of these.
   */
  private async widened(): Promise<Set<string>> {
    const needs = await this.needsNow();
    const changed = this.list().filter((t) => !sameNeeds(needs(t), needsOf(t)));
    const out = new Set<string>();
    if (changed.length === 0) return out;
    const columns: RightsColumn[] = [
      { kind: "connection-default" },
      { kind: "key-default" },
      ...(await this.store.oauth.listGrants()).map(
        (g) => ({ kind: "connection", id: g.id }) as const,
      ),
      ...(await this.store.apiKeys.list()).map((k) => ({ kind: "key", id: k.id }) as const),
    ];
    const tables = await Promise.all(
      columns.map(async (column) => ({
        column,
        own: await this.rowsOf(column),
        defaults: await this.defaultsOf(column),
      })),
    );
    const accounts = await this.store.accounts.list();
    for (const tool of changed) {
      const [now, both] = [needsOf(tool), needs(tool)];
      const calls = isByInput(now) ? Object.keys(now.values).map((v) => ({ [now.by]: v })) : [{}];
      const more = (grants: AllGrants) =>
        calls.some((args) =>
          higher(grantFor(grants, neededFor(now, args)), grantFor(grants, neededFor(both, args))),
        );
      let wider = tables.some(({ column, own, defaults }) => {
        const grants = this.grantsIn(column, own, defaults, tool.name);
        // Where the person is asked by default, only what was allowed without asking by name runs unasked.
        const unasked = unaskedIn(own, tool.name);
        const asked = { ...grants };
        for (const r of RIGHTS) if (!unasked.includes(r)) asked[r] = lowerGrant(asked[r], "ask");
        return more(grants) || more(asked);
      });
      for (const account of accounts)
        wider ||=
          more(await this.personGrants(account, tool, false)) ||
          more(await this.personGrants(account, tool, true));
      if (wider) out.add(withoutInstance(tool.name));
    }
    return out;
  }

  /**
   * Takes over what the tools say they need wherever nobody can do more by it. Runs before every change of rights,
   * so that a change is made on what the table showed.
   */
  private async takeNeeds(accepted?: { name: string; needs: NeededRights }): Promise<void> {
    const wider = await this.widened();
    if (accepted) wider.delete(accepted.name);
    await this.inTurn(async () => {
      if (accepted)
        for (const tool of this.tools.values())
          if (
            withoutInstance(tool.name) === accepted.name &&
            !sameNeeds(needsOf(tool), accepted.needs)
          )
            throw new Refused("conflict", `${accepted.name} says something else by now`);
      const taken = {
        ...(await this.store.settings.get<Record<string, NeededRights>>(NEEDS_KEY)),
      };
      let changed = false;
      for (const tool of this.tools.values()) {
        const name = withoutInstance(tool.name);
        const now = needsOf(tool);
        if (wider.has(name)) continue;
        if (Object.hasOwn(taken, name) && sameNeeds(taken[name]!, now)) continue;
        taken[name] = now;
        changed = true;
      }
      if (changed) await this.store.settings.set(NEEDS_KEY, taken);
    });
  }

  /**
   * An admin accepts what an update says a tool needs ({@link MatrixRow.reclassified}). It may let someone do more, so
   * it needs a fresh sign-in. `needs` is what the admin was shown ({@link MatrixRow.update}); refused with `conflict` when
   * the package says something else by now. Holds for every instance of the package.
   */
  async acceptNeeds(actor: Actor, toolName: string, needs: NeededRights): Promise<void> {
    if (!isAdmin(actor)) throw new Forbidden();
    const tool = this.tool(toolName);
    requireFresh(actor);
    await this.takeNeeds({ name: withoutInstance(tool.name), needs });
    await this.log.record({
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action: "rights.needs",
      target: withoutInstance(tool.name),
      result: "ok",
      details: { needs: allNeeded(needs).join(""), at: this.clock() },
    });
  }

  /** What the table shows a tool to need: what it says itself, or both while someone could do more by it. */
  private async needsShown(): Promise<{
    of: (tool: ToolInfo) => NeededRights;
    wider: ReadonlySet<string>;
    taken: (tool: ToolInfo) => NeededRights;
  }> {
    const [now, wider] = [await this.needsNow(), await this.widened()];
    const taken = await this.store.settings.get<Record<string, NeededRights>>(NEEDS_KEY);
    return {
      of: (tool) => (wider.has(withoutInstance(tool.name)) ? now(tool) : needsOf(tool)),
      wider,
      taken: (tool) => takenOf(taken, tool),
    };
  }

  /** The read rule set of a system; null if it has none (then nothing is gated). */
  async readRules(system: string): Promise<RuleSet<ReadRight> | null> {
    return parseRuleSet(await this.store.settings.get<unknown>(RULES_KEY(system)), READ_RIGHTS);
  }

  /** Whether the read rules of the tool's system let a connection read it. */
  async mayRead(connection: string, toolName: string): Promise<boolean> {
    const set = await this.readRules(systemOf(toolName));
    if (!set) return true;
    return evaluate(set, { app: connection, tool: toolName }, READ_TESTS).result.R;
  }

  /** The systems: the first part of every tool and registered group, sorted. */
  systems(): string[] {
    const out = new Set<string>();
    for (const name of [...this.tools.keys(), ...this.groupInfo.keys()]) out.add(systemOf(name));
    return [...out].sort();
  }

  /** The read rule set of every system (null where there is none). Admins only. */
  async allReadRules(actor: Actor): Promise<Record<string, RuleSet<ReadRight> | null>> {
    if (!isAdmin(actor)) throw new Forbidden();
    const out: Record<string, RuleSet<ReadRight> | null> = {};
    for (const system of this.systems()) out[system] = await this.readRules(system);
    return out;
  }

  /**
   * Saves the read rule set of a system; null removes it (the system is no longer gated). A set that lets any
   * of `apps` (the open connections; a new one counts too) read a tool it could not read before needs a fresh
   * sign-in. Logged. Admins only.
   */
  async setReadRules(
    actor: Actor,
    system: string,
    value: unknown,
    apps: readonly string[],
  ): Promise<void> {
    if (!isAdmin(actor)) throw new Forbidden();
    if (!NAME.test(system) || system.includes(".") || !this.isRow(system))
      throw new Refused("not-found", `No such system: ${system}`);
    const set = value === null ? null : parseRuleSet(value, READ_RIGHTS);
    if (value !== null && !set) throw new Refused("invalid");
    const before = await this.readRules(system);
    const tools = [...this.tools.keys()].filter((t) => systemOf(t) === system);
    const reads = (s: RuleSet<ReadRight> | null, app: string, tool: string) =>
      !s || evaluate(s, { app, tool }, READ_TESTS).result.R;
    // A made-up id stands for a connection no rule names yet.
    const everyone = [...apps, "\u0000new"];
    if (everyone.some((app) => tools.some((t) => reads(set, app, t) && !reads(before, app, t))))
      requireFresh(actor);
    await this.store.settings.set(RULES_KEY(system), set);
    await this.log.record({
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action: "rights.rules",
      target: system,
      result: "ok",
      details: {
        standard: set ? (set.standard.R ? "R" : "-R") : null,
        rules: set?.rules.length ?? 0,
        at: this.clock(),
      },
    });
  }

  /**
   * Moves "none" of connected apps out of the matrix into read rules, once (ADR 0003, "From the matrix"). Before
   * read rules, a level `none` in a connection's column or in the default of new connections was the only way to
   * hide a tool from an app; now the rules say it, so the overview and the test run show it.
   *
   * Per system with such a row, a block of rules goes to the end of its rule set (a system without one gets the
   * standard +R). Each rule names one row and ends with "stop", so the first that matches decides, as `lookUp`
   * does: first the rows of each connection, deepest first, then those of the default, deepest first. A row with
   * `none` takes R away; another row that stands in front of a `none` keeps R as it is. Being at the end, the
   * block can only take away, so every app reads exactly what it read before. Then the `none` rows leave the
   * matrix; other levels stay there, since they still decide what an app may change.
   *
   * `connections` are the ids of every connection (OAuth grant). Runs once (`rights.from-matrix`); logged
   * per system. Returns the systems whose rules changed.
   */
  async moveNoneToReadRules(
    connections: readonly string[],
    names: { none: string; keep: string } = MATRIX_RULE_NAMES.en,
  ): Promise<string[]> {
    if (await this.store.settings.get<boolean>(FROM_MATRIX_KEY)) return [];
    const tables: { app: string | null; key: string; table: RightsTable }[] = [];
    for (const app of [...new Set(connections)].sort()) {
      const key = CONNECTION_KEY(app);
      tables.push({ app, key, table: await this.table(key) });
    }
    const defaults = await this.table(CONNECTION_DEFAULT_KEY);
    tables.push({ app: null, key: CONNECTION_DEFAULT_KEY, table: defaults });

    const hidden = new Set<string>();
    for (const { table } of tables)
      for (const [row, level] of Object.entries(table))
        if (level === "none") hidden.add(systemOf(row));

    const changed: string[] = [];
    for (const system of [...hidden].sort()) {
      const block: Rule<ReadRight>[] = [];
      for (const { app, table } of tables) {
        const rows = Object.keys(table)
          .filter((row) => systemOf(row) === system)
          .sort((a, b) => b.split(".").length - a.split(".").length || a.localeCompare(b));
        for (const row of rows) {
          const none = table[row] === "none";
          block.push({
            id: "",
            name: none ? names.none : names.keep,
            when: [
              ...(app === null ? [] : [{ kind: "app", value: app }]),
              { kind: "tool", value: row },
            ],
            does: none ? { R: "deny" } : {},
            stop: true,
          });
        }
      }
      // A row that keeps R matters only in front of a `none` it could shadow: same app or the default, and one
      // path inside the other. Drop the others, so the block stays short.
      const appOf = (r: Rule<ReadRight>) => r.when.find((c) => c.kind === "app")?.value ?? null;
      const pathOf = (r: Rule<ReadRight>) => r.when.find((c) => c.kind === "tool")!.value;
      const needed = block.filter(
        (rule, i) =>
          rule.does.R === "deny" ||
          block
            .slice(i + 1)
            .some(
              (later) =>
                later.does.R === "deny" &&
                (appOf(later) === null || appOf(later) === appOf(rule)) &&
                (inPath(pathOf(rule), pathOf(later)) || inPath(pathOf(later), pathOf(rule))),
            ),
      );
      const before = await this.readRules(system);
      const ids = new Set(before?.rules.map((r) => r.id));
      const rules = needed.map((r, i) => {
        let id = `matrix-${i + 1}`;
        for (let n = 2; ids.has(id); n++) id = `matrix-${i + 1}-${n}`;
        return { ...r, id };
      });
      const set: RuleSet<ReadRight> = {
        standard: before?.standard ?? { R: true },
        rules: [...(before?.rules ?? []), ...rules],
      };
      // Too many for one rule set: leave this system's "none" in the matrix, where it still holds.
      if (set.rules.length > LIMITS.rules) continue;
      await this.store.settings.set(RULES_KEY(system), set);
      changed.push(system);
      await this.log.record({
        actor: null,
        via: "system",
        viaId: null,
        action: "rights.rules",
        target: system,
        result: "ok",
        details: { from: "matrix", rules: set.rules.length, added: rules.length, at: this.clock() },
      });
    }
    for (const { key, table } of tables) {
      const kept = Object.fromEntries(
        Object.entries(table).filter(
          ([row, l]) => l !== "none" || !changed.includes(systemOf(row)),
        ),
      );
      if (Object.keys(kept).length !== Object.keys(table).length)
        await this.store.settings.set(key, kept);
    }
    await this.store.settings.set(FROM_MATRIX_KEY, true);
    return changed;
  }

  /**
   * The level of a connection for a row: its own, else the connection default, else `connectionDefault`. A tool
   * locked for AI assistants (#344) caps what is inherited from a group or `connectionDefault`; only the tool's own
   * row lifts it, in this connection's column or, where that column says nothing, in the column of new ones.
   */
  async connectionLevel(connection: string, name: string): Promise<Level> {
    return levelOfGrants(await this.appGrants({ kind: "connection", id: connection }, name));
  }

  /** The level of an API key for a row: its own, else `write` (no cap beyond the key's level and person). */
  async keyLevel(key: string, name: string): Promise<Level> {
    return levelOfGrants(await this.appGrants({ kind: "key", id: key }, name));
  }

  /** The stored levels of a column (row → level), for the matrix. Admins only. */
  async column(actor: Actor, column: RightsColumn): Promise<Record<string, Level>> {
    if (!isAdmin(actor)) throw new Forbidden();
    return this.levels(column);
  }

  /** A column as levels; rows that set single rights show the closest level that is not above them. */
  private async levels(column: RightsColumn): Promise<Record<string, Level>> {
    const table = await this.rowsOf(column);
    return Object.fromEntries(
      Object.entries(table)
        .filter(([row]) => row !== ROOT)
        .map(([row, value]) => [
          row,
          typeof value === "string"
            ? value
            : levelOfGrants({ ...grantsOfLevel("none"), ...rowGrants(table, row) }),
        ]),
    );
  }

  private keyOf(column: RightsColumn): string {
    switch (column.kind) {
      case "role":
        return ROLE_KEY(column.id);
      case "person":
        return PERSON_KEY(column.id);
      case "connection":
        return CONNECTION_KEY(column.id);
      case "connection-default":
        return CONNECTION_DEFAULT_KEY;
      case "key-default":
        return KEY_DEFAULT_KEY;
      case "key":
        return KEY_KEY(column.id);
    }
  }

  /**
   * Sets cells of the matrix at once: all are checked first, then written, each change logged. The same comparison as
   * for {@link setGrant} decides about a fresh sign-in. Admins only, never their own person.
   */
  async setMany(
    actor: Actor,
    changes: readonly { column: RightsColumn; row: string; level: Level | null }[],
  ): Promise<void> {
    if (!isAdmin(actor)) throw new Forbidden();
    for (const c of changes) {
      if (!this.isRow(c.row)) throw new Refused("not-found", `No such tool or group: ${c.row}`);
      if (c.level !== null && !LEVELS.includes(c.level)) throw new Refused("invalid");
      if (c.column.kind === "person") {
        if (actor.account?.id === c.column.id) throw new Refused("self");
        if (!(await this.store.accounts.get(c.column.id))) throw new Refused("not-found");
      }
      if (isApp(c.column) && this.hideByRules && c.level === "none")
        throw new Refused("invalid", "Read rules hide tools from connected apps");
    }
    await this.takeNeeds();
    await this.inTurn(async () => {
      const tables = new Map<
        string,
        { column: RightsColumn; old: RightsTable; next: RightsTable }
      >();
      for (const c of changes) {
        const key = this.keyOf(c.column);
        let table = tables.get(key);
        if (!table) {
          const old = await this.rowsOf(c.column);
          tables.set(key, (table = { column: c.column, old, next: { ...old } }));
        }
        if (c.level === null) delete table.next[c.row];
        else table.next[c.row] = c.level;
      }
      for (const { column, old, next } of tables.values())
        await this.compare(actor, column, ROOT, old, next);
      for (const [key, { next }] of tables) await this.store.settings.set(key, next);
    });
    for (const c of changes) {
      const about: Record<string, string> =
        c.column.kind === "connection-default" || c.column.kind === "key-default"
          ? { column: c.column.kind }
          : { [c.column.kind]: c.column.id };
      await this.logLevel(actor, c.row, c.level, about);
    }
  }

  /**
   * The rights matrix (#197): rows are the groups and tools as a tree (parents first), columns the given ones.
   * Each cell has the level set right there (`set`) and the one that holds in that column (`effective`):
   * inherited from a group, the connection default, the person's role, or the tool's default; null on a group row
   * where only the tools' own defaults apply. Admins only.
   */
  async matrix(actor: Actor, columns: readonly RightsColumn[]): Promise<RightsMatrix> {
    if (!isAdmin(actor)) throw new Forbidden();
    const names = new Set<string>();
    for (const t of this.tools.keys()) for (const r of rowPath(t)) names.add(r);
    for (const g of this.groupInfo.keys()) names.add(g);
    const shown = await this.needsShown();
    const rows: MatrixRow[] = [...names].sort().map((name) => {
      const tool = this.tools.get(name);
      const path = rowPath(name);
      const needs = tool && shown.of(tool);
      const title = tool?.title ??
        this.groupInfo.get(name)?.title ?? {
          en: path[0]!.split(".").pop()!,
          de: path[0]!.split(".").pop()!,
        };
      return {
        name,
        parent: path[1] ?? null,
        depth: path.length - 1,
        kind: tool ? "tool" : "group",
        title,
        ...(tool
          ? {
              toolKind: tool.kind,
              needs: allNeeded(needs!),
              ...(isByInput(needs!) ? { by: needs } : {}),
              ...(shown.wider.has(withoutInstance(name))
                ? {
                    reclassified: true as const,
                    update: { before: shown.taken(tool), now: needsOf(tool) },
                  }
                : {}),
              default: tool.level ?? (tool.kind === "read" ? "read" : "confirm"),
              ...(tool.assistant ? { assistant: tool.assistant } : {}),
              ...(tool.assistant && this.groupsOpenLocked ? { opensWithGroup: true as const } : {}),
            }
          : {}),
      };
    });
    const defaults = await this.levels({ kind: "connection-default" });
    const moved = await this.moved();
    const cells: Record<string, Record<string, MatrixCell>> = {};
    for (const column of columns) {
      const own = await this.levels(column);
      let fallback: (row: MatrixRow) => Level | null;
      if (column.kind === "connection")
        fallback = (row) =>
          (moved ? undefined : lookUp(defaults, row.name)) ?? this.connectionDefault;
      else if (column.kind === "connection-default") fallback = () => this.connectionDefault;
      else if (column.kind === "key-default") fallback = () => "write";
      else if (column.kind === "key") {
        const { cap = "write", tools } = column;
        fallback = (row) =>
          tools && row.kind === "tool" && !tools.includes(row.name)
            ? "none"
            : tools && row.kind === "group" && !tools.some((t) => inPath(row.name, t))
              ? "none"
              : cap;
      } else {
        let roleTable: Record<string, Level> = {};
        if (column.kind === "person") {
          const account = await this.store.accounts.get(column.id);
          if (!account) throw new Refused("not-found");
          roleTable = await this.levels({ kind: "role", id: account.role });
        }
        fallback = (row) => lookUp(roleTable, row.name) ?? row.default ?? null;
      }
      const app = column.kind === "connection" || column.kind === "connection-default";
      const out: Record<string, MatrixCell> = {};
      for (const row of rows) {
        const set = own[row.name] ?? null;
        const inherited = lookUp(own, row.name) ?? fallback(row);
        // A tool locked for AI assistants (#344) caps what their columns inherit; its own row lifts it, here or
        // (for a connection that says nothing on it) in the column of new ones.
        const lifted =
          column.kind === "connection" && !moved && !lookUp(own, row.name) && !!defaults[row.name];
        const held = this.openLock(column, row.name)
          ? levelOfGrants(await this.appGrants(column, row.name))
          : app && !set && !lifted
            ? row.assistant
            : undefined;
        out[row.name] = {
          set,
          effective: held && inherited ? lower(inherited, held) : inherited,
        };
      }
      cells[columnKey(column)] = out;
    }
    return { rows, cells };
  }

  /**
   * The table (ADR 0006): for every tool in every column what holds in the end. `limits` names, by column key, whose
   * rights narrow an app further. Admins only.
   */
  async cells(
    actor: Actor,
    columns: readonly RightsColumn[],
    limits: Readonly<Record<string, ColumnLimits>> = {},
  ): Promise<Record<string, Record<string, TableCell>>> {
    if (!isAdmin(actor)) throw new Forbidden();
    const out: Record<string, Record<string, TableCell>> = {};
    const rules = await this.allReadRules(actor);
    const shown = await this.needsShown();
    for (const column of columns) {
      const key = columnKey(column);
      const app = isApp(column);
      const own = app ? await this.rowsOf(column) : {};
      const defaults = app ? await this.defaultsOf(column) : {};
      const { account, scopes, cap, tools } = limits[key] ?? {};
      const most = cap ?? (scopes ? this.scopeCap(scopes) : undefined);
      const cells: Record<string, TableCell> = {};
      for (const tool of this.tools.values()) {
        const spec = shown.of(tool);
        const needs = allNeeded(spec);
        let allowed: AllGrants;
        let held: AllGrants;
        if (app) {
          allowed = this.grantsIn(column, own, defaults, tool.name);
          const set = rules[systemOf(tool.name)];
          if (set && !evaluate(set, { app: appIdOf(column), tool: tool.name }, READ_TESTS).result.R)
            allowed = grantsOfLevel("none");
          held = allowed;
          // The columns of new ones have no person yet: what an ordinary one gives stands for them.
          const person = account ?? (isStart(column) ? NEWCOMER : null);
          if (person) held = lowerGrants(held, await this.personFor(person, tool, column));
          if (most) held = lowerGrants(held, grantsOfLevel(most));
          if (tools && !tools.includes(tool.name)) held = grantsOfLevel("none");
        } else {
          allowed = held = await this.ownGrants(column, tool);
        }
        // By an input each right counts for itself; else a call needs all, so the lowest holds for each.
        const of = (grants: AllGrants, r: Right) =>
          isByInput(spec) ? grants[r] : grantFor(grants, needs);
        const limited = needs.filter((r) => higher(of(allowed, r), of(held, r)));
        cells[tool.name] = {
          has: Object.fromEntries(needs.map((r) => [r, of(held, r)])),
          ...(limited.length ? { limited } : {}),
        };
      }
      out[key] = cells;
    }
    return out;
  }

  /** What a role or person column gives a tool. */
  private async ownGrants(column: RightsColumn, tool: ToolInfo): Promise<AllGrants> {
    if (column.kind === "person") {
      const account = await this.store.accounts.get(column.id);
      if (!account) throw new Refused("not-found");
      return this.personGrants(account, tool, false);
    }
    return {
      ...grantsOfLevel(tool.level ?? (tool.kind === "read" ? "read" : "confirm")),
      ...rowGrants(await this.table(this.keyOf(column)), tool.name),
    };
  }

  /**
   * Sets some rights of a row at once (ADR 0006). It holds for everything below: rows there lose what they set for
   * these rights. In the column of an AI assistant a locked tool (#344) keeps its own row when a group is allowed
   * (not with `groupsOpenLocked`). Allowing more
   * needs a fresh sign-in, taking away does not. Where a group is allowed several rights at once, reading that is asked
   * there or below stays asked (#592): the change is about the other rights. Returns the change, or null when nothing changed. Admins only,
   * never their own person.
   */
  async setGrant(
    actor: Actor,
    change: { column: RightsColumn; row: string; rights: readonly Right[]; grant: Grant },
  ): Promise<TableChange | null> {
    const { column, row, grant } = change;
    const rights = RIGHTS.filter((r) => change.rights.includes(r));
    if (!isAdmin(actor)) throw new Forbidden();
    if (!this.isRow(row)) throw new Refused("not-found", `No such tool or group: ${row}`);
    if (rights.length === 0 || !GRANTS.includes(grant)) throw new Refused("invalid");
    if (column.kind === "person") {
      if (actor.account?.id === column.id) throw new Refused("self");
      if (!(await this.store.accounts.get(column.id))) throw new Refused("not-found");
    }
    await this.takeNeeds();
    const ownRowOnly =
      !this.groupsOpenLocked &&
      (column.kind === "connection" || column.kind === "connection-default");
    return this.inTurn(async () => {
      const old = await this.rowsOf(column);
      const next: RightsTable = { ...old };
      const own: Grants = { ...grantsOfRow(old[row]) };
      for (const r of rights) own[r] = grant;
      const beside = grant !== "no" && rights.length > 1 && !this.tools.has(row);
      if (beside && rights.includes("R")) own.R = rowGrants(old, row).R === "ask" ? "ask" : "yes";
      const unasked = [
        ...unaskedOfRow(old[row]).filter((r) => !rights.includes(r)),
        ...(grant === "yes" ? rights : []),
      ];
      next[row] = rowOf(
        own,
        RIGHTS.filter((r) => own[r]),
        unasked.filter((r) => own[r] === "yes"),
      );
      for (const below of Object.keys(old)) {
        if (!below.startsWith(`${row}.`)) continue;
        if (grant !== "no" && ownRowOnly && this.tools.get(below)?.assistant) continue;
        const asksToRead = beside && grantsOfRow(old[below]).R === "ask";
        const rest = rowWithout(old[below], asksToRead ? rights.filter((r) => r !== "R") : rights);
        if (rest) next[below] = rest;
        else delete next[below];
      }
      const touched = [...new Set([...Object.keys(old), ...Object.keys(next)])].filter(
        (name) => !sameRow(old[name] ?? null, next[name] ?? null),
      );
      if (touched.length === 0) return null;
      const tools = await this.compare(actor, column, row, old, next);
      const stored: StoredChange = {
        id: newId(),
        at: this.clock(),
        by: actor.account?.id ?? null,
        column: columnKey(column),
        row,
        rights,
        grant,
        tools,
        before: Object.fromEntries(touched.map((name) => [name, old[name] ?? null])),
        after: Object.fromEntries(touched.map((name) => [name, next[name] ?? null])),
      };
      await this.store.settings.set(this.keyOf(column), next);
      const closed = (await this.store.settings.get<ClosedRow[]>(CLOSED_KEY)) ?? [];
      const left = closed.filter((c) => c.column !== columnKey(column) || !inPath(row, c.row));
      if (left.length < closed.length) await this.store.settings.set(CLOSED_KEY, left);
      await this.keepChanges([stored, ...(await this.storedChanges())]);
      await this.logGrant(actor, stored, "rights.set");
      return changeOf(stored, "open");
    });
  }

  /**
   * How many tools below `row` ({@link ROOT}: all) get something else with other rows of a column; more of it needs a
   * fresh sign-in. The rows themselves count too: a package may be missing right now.
   */
  private async compare(
    actor: Actor,
    column: RightsColumn,
    row: string,
    old: RightsTable,
    next: RightsTable,
  ): Promise<number> {
    const defaults = await this.defaultsOf(column);
    const person =
      column.kind === "person" ? await this.store.accounts.get(column.id).catch(() => null) : null;
    const role = person ? await this.table(ROLE_KEY(person.role)) : {};
    const of = (table: RightsTable, tool: ToolInfo): AllGrants =>
      isApp(column)
        ? this.grantsIn(column, table, defaults, tool.name)
        : {
            ...grantsOfLevel(tool.level ?? (tool.kind === "read" ? "read" : "confirm")),
            ...rowGrants(role, tool.name),
            ...rowGrants(table, tool.name),
          };
    const now = await this.needsNow();
    const needs = (tool: ToolInfo) => allNeeded(now(tool));
    let tools = 0;
    let more = false;
    for (const tool of this.tools.values()) {
      if (row !== ROOT && !inPath(row, tool.name)) continue;
      const [before, after] = [of(old, tool), of(next, tool)];
      const [free, freeThen] = isApp(column)
        ? [unaskedIn(old, tool.name), unaskedIn(next, tool.name)]
        : [[], []];
      if (
        needs(tool).some((r) => before[r] !== after[r] || free.includes(r) !== freeThen.includes(r))
      )
        tools++;
      // Each right counts, not only what the tool can use today: a later version may need less.
      if (RIGHTS.some((r) => higher(after[r], before[r]))) more = true;
      if (freeThen.some((r) => !free.includes(r))) more = true;
    }
    for (const name of new Set([...Object.keys(old), ...Object.keys(next)])) {
      if (name === ROOT || this.tools.has(name) || sameRow(old[name] ?? null, next[name] ?? null))
        continue;
      const at = (table: RightsTable): AllGrants =>
        isApp(column)
          ? this.grantsIn(column, table, defaults, name)
          : { ...grantsOfLevel("none"), ...rowGrants(role, name), ...rowGrants(table, name) };
      // For a person, a group with tools is told by its tools: each has a default of its own.
      if (!isApp(column) && [...this.tools.keys()].some((t) => inPath(name, t))) continue;
      const [before, after] = [at(old), at(next)];
      if (RIGHTS.some((r) => higher(after[r], before[r]))) more = true;
      if (unaskedIn(next, name).some((r) => !unaskedIn(old, name).includes(r))) more = true;
    }
    if (more) requireFresh(actor);
    return tools;
  }

  private async storedChanges(): Promise<StoredChange[]> {
    return (await this.store.settings.get<StoredChange[]>(CHANGES_KEY)) ?? [];
  }

  private keepChanges(changes: readonly StoredChange[]): Promise<void> {
    return this.store.settings.set(CHANGES_KEY, changes.slice(0, CHANGES_KEPT));
  }

  private logGrant(
    actor: Actor,
    change: StoredChange,
    action: "rights.set" | "rights.undo",
  ): Promise<unknown> {
    return this.log.record({
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action,
      target: change.row,
      result: "ok",
      details: {
        column: change.column,
        rights: change.rights.join(""),
        grant: change.grant,
        tools: change.tools,
        at: this.clock(),
      },
    });
  }

  private stillAsLeft(change: StoredChange, table: RightsTable): boolean {
    return Object.entries(change.after).every(([name, value]) =>
      sameRow(table[name] ?? null, value),
    );
  }

  /** The last changes of the table, newest first, with whether they can be taken back. Admins only. */
  async changes(actor: Actor): Promise<TableChange[]> {
    if (!isAdmin(actor)) throw new Forbidden();
    const out: TableChange[] = [];
    for (const change of await this.storedChanges()) {
      const column = columnOf(change.column);
      const open = column && this.stillAsLeft(change, await this.rowsOf(column));
      out.push(changeOf(change, change.undone ? "undone" : open ? "open" : "changed"));
    }
    return out;
  }

  /**
   * Takes a change back: every row it touched stands as before. Refused with `conflict` once a later change touched
   * them. Giving rights back counts as allowing, so it needs a fresh sign-in. Admins only.
   */
  async undo(actor: Actor, id: string): Promise<void> {
    if (!isAdmin(actor)) throw new Forbidden();
    await this.takeNeeds();
    await this.inTurn(async () => {
      const all = await this.storedChanges();
      const change = all.find((c) => c.id === id);
      const column = change && columnOf(change.column);
      if (!change || !column) throw new Refused("not-found");
      if (column.kind === "person" && actor.account?.id === column.id) throw new Refused("self");
      const now = await this.rowsOf(column);
      if (change.undone || !this.stillAsLeft(change, now)) throw new Refused("conflict");
      const next: RightsTable = { ...now };
      for (const [name, value] of Object.entries(change.before)) {
        if (value === null) delete next[name];
        else next[name] = value;
      }
      await this.compare(actor, column, change.row, now, next);
      await this.store.settings.set(this.keyOf(column), next);
      await this.keepChanges(all.map((c) => (c.id === id ? { ...c, undone: true as const } : c)));
      await this.logGrant(actor, change, "rights.undo");
    });
  }

  /**
   * Moves what decides about apps into the one table (ADR 0006): the read rules of every system and the levels of
   * each connection, each API key and of new ones. Afterwards the rules are gone and every app has a column that
   * stands on its own. Nothing an app may do changes: old and new are compared for every tool and app, and a
   * difference stops the move before anything is written. What was there stays readable (`beforeTable`).
   *
   * `connections` and `keys` are the ids of all of them. May run at every start: once moved, only rules set since
   * are taken in. Returns the systems whose rules moved.
   */
  async moveToTable(apps: {
    connections: readonly string[];
    keys?: readonly string[];
  }): Promise<string[]> {
    return this.inTurn(async () => {
      const moved = await this.moved();
      const rules = new Map<string, RuleSet<ReadRight>>();
      for (const system of this.systems()) {
        const set = await this.readRules(system);
        if (set) rules.set(system, set);
      }
      if (moved && rules.size === 0) return [];
      const columns: RightsColumn[] = [
        ...[...new Set(apps.connections)].map((id) => ({ kind: "connection" as const, id })),
        ...[...new Set(apps.keys)].map((id) => ({ kind: "key" as const, id })),
        { kind: "connection-default" },
        { kind: "key-default" },
      ];
      const named = [...rules.values()].flatMap((set) =>
        set.rules.flatMap((r) => r.when.filter((c) => c.kind === "tool").map((c) => c.value)),
      );
      const known = [...this.tools.keys(), ...this.groupInfo.keys(), ...named.filter(isName)];
      const mayRead = (column: RightsColumn, name: string) => {
        const set = rules.get(systemOf(name));
        return !set || evaluate(set, { app: appIdOf(column), tool: name }, READ_TESTS).result.R;
      };
      const before: Record<string, RightsTable> = {};
      const written: { key: string; table: RightsTable }[] = [];
      const closed = (await this.store.settings.get<ClosedRow[]>(CLOSED_KEY)) ?? [];
      const same = (c: ClosedRow, column: RightsColumn, row: string) =>
        c.column === columnKey(column) && c.row === row;
      const here = new Set([...this.tools.keys()].flatMap(rowPath));
      for (const column of columns) {
        const key = this.keyOf(column);
        const own = await this.rowsOf(column);
        const defaults = await this.defaultsOf(column);
        before[columnKey(column)] = await this.table(key);
        const next: RightsTable = { [ROOT]: own[ROOT] ?? this.baseOf(column) };
        const rows = new Set(
          [...known, ...Object.keys(own), ...Object.keys(defaults)]
            .filter((name) => name !== ROOT)
            .flatMap(rowPath),
        );
        // Groups first, so each row is compared with what the new table already gives it.
        for (const name of [...rows].sort((a, b) => a.split(".").length - b.split(".").length)) {
          const wanted = mayRead(column, name)
            ? this.grantsIn(column, own, defaults, name)
            : grantsOfLevel("none");
          const given = this.grantsIn(column, next, {}, name);
          if (here.has(name) || this.groupInfo.has(name)) {
            if (!sameGrants(given, wanted)) next[name] = { ...wanted };
            continue;
          }
          // Not loaded right now: maybe a tool its package locks. A row it had is kept, even where it says the same as
          // its group, since only a row of its own opens it. What only a rule opened stays closed and is reported.
          const exact = { ...grantsOfRow(defaults[name]), ...grantsOfRow(own[name]) };
          const near = rowGrants(own, name);
          const row: Grants = {};
          for (const r of RIGHTS) {
            const said = grantsOfRow(own[name])[r] ?? (near[r] ? undefined : exact[r]);
            if (said || higher(given[r], wanted[r])) row[r] = wanted[r];
            else if (higher(wanted[r], given[r]) && !closed.some((c) => same(c, column, name)))
              closed.push({ column: columnKey(column), row: name });
          }
          if (Object.keys(row).length) next[name] = row;
        }
        for (const tool of this.tools.keys()) {
          const old = mayRead(column, tool)
            ? this.grantsIn(column, own, defaults, tool)
            : grantsOfLevel("none");
          if (!sameGrants(old, this.grantsIn(column, next, {}, tool)))
            throw new Error(`Rights not moved: ${tool} differs for ${columnKey(column)}`);
        }
        written.push({ key, table: next });
      }
      const archive = (await this.store.settings.get<unknown[]>(BEFORE_TABLE_KEY)) ?? [];
      await this.store.settings.set(BEFORE_TABLE_KEY, [
        ...archive,
        { at: this.clock(), rules: Object.fromEntries(rules), columns: before },
      ]);
      // The rules go last: until then both hold, and rules only take away. A move cut short simply runs again.
      for (const { key, table } of written) await this.store.settings.set(key, table);
      await this.store.settings.set(CLOSED_KEY, closed);
      await this.store.settings.set(TABLE_KEY, true);
      for (const system of rules.keys()) await this.store.settings.set(RULES_KEY(system), null);
      await this.log.record({
        actor: null,
        via: "system",
        viaId: null,
        action: "rights.table",
        target: "rights",
        result: "ok",
        details: {
          rules: [...rules.keys()].join(", "),
          columns: columns.length,
          closed: closed.length,
          at: this.clock(),
        },
      });
      return [...rules.keys()];
    });
  }

  /** Whether the apps' rights are in the one table. */
  async moved(): Promise<boolean> {
    return !!(await this.store.settings.get(TABLE_KEY));
  }

  /**
   * Rows that may allow less since the move into the table, because their package was not loaded then. Only those that
   * are there again and were not set since. Admins only.
   */
  async closedByMove(actor: Actor): Promise<readonly ClosedRow[]> {
    if (!isAdmin(actor)) throw new Forbidden();
    const closed = (await this.store.settings.get<ClosedRow[]>(CLOSED_KEY)) ?? [];
    return closed.filter((c) => this.isRow(c.row));
  }

  /** The rules and levels as they were before each move into the table; empty if nothing moved. Admins only. */
  async beforeTable(actor: Actor): Promise<readonly unknown[]> {
    if (!isAdmin(actor)) throw new Forbidden();
    return (await this.store.settings.get<unknown[]>(BEFORE_TABLE_KEY)) ?? [];
  }

  /** Forgets the levels of an ended connection. */
  async endConnection(connection: string): Promise<void> {
    await this.store.settings.set(CONNECTION_KEY(connection), {});
  }

  /** Forgets the levels of a revoked API key (#321). */
  async endKey(key: string): Promise<void> {
    await this.store.settings.set(KEY_KEY(key), {});
  }

  /** Sets the level of a role for a tool; null removes it (the tool's default applies). Admins only. */
  async setForRole(
    actor: Actor,
    role: string,
    toolName: string,
    level: Level | null,
  ): Promise<void> {
    await this.set(actor, ROLE_KEY(role), toolName, level, { role });
  }

  /** Overrides the level of one person; null removes the override. Admins only, never for themselves. */
  async setForPerson(
    actor: Actor,
    accountId: string,
    toolName: string,
    level: Level | null,
  ): Promise<void> {
    if (actor.account?.id === accountId) throw new Refused("self");
    if (!(await this.store.accounts.get(accountId))) throw new Refused("not-found");
    await this.set(actor, PERSON_KEY(accountId), toolName, level, { account: accountId });
  }

  private async set(
    actor: Actor,
    key: string,
    toolName: string,
    level: Level | null,
    about: Record<string, string>,
  ): Promise<void> {
    if (!isAdmin(actor)) throw new Forbidden();
    if (!this.isRow(toolName)) throw new Refused("not-found", `No such tool or group: ${toolName}`);
    if (level !== null && !LEVELS.includes(level)) throw new Refused("invalid");
    await this.takeNeeds();
    await this.write(actor, key, toolName, level, about);
  }

  private async write(
    actor: Actor,
    key: string,
    row: string,
    level: Level | null,
    about: Record<string, string>,
  ): Promise<void> {
    await this.inTurn(async () => {
      const table = await this.table(key);
      if (level === null) delete table[row];
      else table[row] = level;
      await this.store.settings.set(key, table);
    });
    await this.logLevel(actor, row, level, about);
  }

  private async logLevel(
    actor: Actor,
    row: string,
    level: Level | null,
    about: Record<string, string>,
  ): Promise<void> {
    await this.log.record({
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action: "rights.set",
      target: row,
      result: "ok",
      details: { ...about, level, at: this.clock() },
    });
  }
}

/** What was taken from a tool before; nothing yet counts as a tool that said nothing. */
const takenOf = (
  taken: Record<string, NeededRights> | null | undefined,
  tool: ToolInfo,
): NeededRights => {
  const name = withoutInstance(tool.name);
  return taken && Object.hasOwn(taken, name) ? taken[name]! : strictNeeds(tool.kind);
};

const isName = (name: string) => NAME.test(name);

/** How read rules name the app of a column; new ones count as an app no rule names. */
const appIdOf = (column: RightsColumn): string =>
  column.kind === "connection"
    ? column.id
    : column.kind === "key"
      ? `${KEY_APP_PREFIX}${column.id}`
      : column.kind === "key-default"
        ? `${KEY_APP_PREFIX}${UNKNOWN_APP}`
        : UNKNOWN_APP;

const changeOf = (c: StoredChange, state: TableChange["state"]): TableChange => ({
  id: c.id,
  at: c.at,
  by: c.by,
  column: c.column,
  row: c.row,
  rights: c.rights,
  grant: c.grant,
  tools: c.tools,
  state,
});

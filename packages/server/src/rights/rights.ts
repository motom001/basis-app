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
import type { Account, Store } from "../store/types.js";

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
 */
export type Level = "none" | "read" | "confirm" | "write";
export const LEVELS: readonly Level[] = ["none", "read", "confirm", "write"];

export interface ToolInfo {
  /** Stable name, for example `pantry.list` or `pantry.add`. */
  name: string;
  /** What the tool does, for the rights page. */
  title: { en: string; de: string };
  /** A read tool only needs `read`; a write tool runs with `write` and asks with `confirm`. */
  kind: "read" | "write";
  /** Level when neither the role nor the person has one. Default: `read` for read tools, `confirm` else. */
  level?: Level;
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
   * the level `none`, so the rules page shows everything an app cannot see (ADR 0003, section 6). Call
   * `moveNoneToReadRules` at start to carry over what was set before. Default false.
   */
  hideByRules?: boolean;
  /** The highest level a connection with these scopes may use. Default: `mcp:write` → write, `mcp:read` → read. */
  scopeCap?: (scopes: readonly string[]) => Level;
}

const rank = (level: Level) => LEVELS.indexOf(level);
const lower = (a: Level, b: Level) => (rank(a) <= rank(b) ? a : b);
const ROLE_KEY = (role: string) => `rights.role.${role}`;
const PERSON_KEY = (id: string) => `rights.person.${id}`;
const CONNECTION_KEY = (id: string) => `rights.connection.${id}`;
const CONNECTION_DEFAULT_KEY = "rights.connection-default";
const KEY_KEY = (id: string) => `rights.key.${id}`;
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
 * A column of the rights matrix: a role, a person, a connection, the default of new connections, or an API key
 * (#321). A key column may carry what the key itself allows (`cap`, `tools`), so the matrix shows it as inherited.
 */
export type RightsColumn =
  | { kind: "role"; id: string }
  | { kind: "person"; id: string }
  | { kind: "connection"; id: string }
  | { kind: "connection-default" }
  | { kind: "key"; id: string; cap?: Level; tools?: readonly string[] };

/** One row of the rights matrix: a group or a tool. */
export interface MatrixRow {
  name: string;
  parent: string | null;
  depth: number;
  kind: "group" | "tool";
  title: { en: string; de: string };
  toolKind?: "read" | "write";
  /** The tool's own default level. */
  default?: Level;
  /** The tool's default for AI assistants, where it locks itself (#344). */
  assistant?: Level;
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

/** `role:person`, `person:<id>`, `connection:<id>`, `connection-default`, `key:<id>`. */
export function columnKey(column: RightsColumn): string {
  return column.kind === "connection-default" ? column.kind : `${column.kind}:${column.id}`;
}

/** The column of a key; null if it is none. */
export function columnOf(key: unknown): RightsColumn | null {
  if (key === "connection-default") return { kind: "connection-default" };
  if (typeof key !== "string") return null;
  const m = /^(role|person|connection|key):([A-Za-z0-9_.-]{1,100})$/u.exec(key);
  return m ? ({ kind: m[1], id: m[2] } as RightsColumn) : null;
}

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

  private async table(key: string): Promise<Record<string, Level>> {
    return (await this.store.settings.get<Record<string, Level>>(key)) ?? {};
  }

  /**
   * The person's own level for a tool: their override, else their role's, else the tool's default. With
   * `everyday`, an admin counts as the role `person` (connections and API keys).
   */
  async levelOf(account: Account, toolName: string, everyday = false): Promise<Level> {
    const tool = this.tool(toolName);
    if (account.locked) return "none";
    const own = lookUp(await this.table(PERSON_KEY(account.id)), tool.name);
    if (own) return own;
    const role = everyday && account.role === "admin" ? "person" : account.role;
    const byRole = lookUp(await this.table(ROLE_KEY(role)), tool.name);
    return byRole ?? tool.level ?? (tool.kind === "read" ? "read" : "confirm");
  }

  /** Allow, confirm or deny one use of a tool by a person, in the browser (`through` null) or a connection. */
  async authorize(input: {
    account: Account;
    tool: string;
    through: Through | null;
  }): Promise<Decision> {
    const tool = this.tool(input.tool);
    let level = await this.levelOf(input.account, tool.name, input.through !== null);
    if (input.through)
      level = lower(level, input.through.cap ?? this.scopeCap(input.through.scopes));
    if (input.through?.connection)
      level = lower(level, await this.connectionLevel(input.through.connection, tool.name));
    else if (input.through?.app?.startsWith(KEY_APP_PREFIX))
      level = lower(
        level,
        await this.keyLevel(input.through.app.slice(KEY_APP_PREFIX.length), tool.name),
      );
    if (input.through?.tools && !input.through.tools.includes(tool.name)) return "deny";
    const app = input.through?.connection ?? input.through?.app;
    if (app && !(await this.mayRead(app, tool.name))) return "deny";
    if (tool.kind === "read") return rank(level) >= rank("read") ? "allow" : "deny";
    if (level === "write") return "allow";
    if (level === "confirm") return "confirm";
    return "deny";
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
    const tables: { app: string | null; key: string; table: Record<string, Level> }[] = [];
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
    const lock = this.tools.get(name)?.assistant;
    const capped = (level: Level) => (lock ? lower(level, lock) : level);
    const own = await this.table(CONNECTION_KEY(connection));
    if (own[name]) return own[name];
    const fromGroup = lookUp(own, name);
    if (fromGroup) return capped(fromGroup);
    const defaults = await this.table(CONNECTION_DEFAULT_KEY);
    if (defaults[name]) return defaults[name];
    return capped(lookUp(defaults, name) ?? this.connectionDefault);
  }

  /** The level of an API key for a row: its own, else `write` (no cap beyond the key's level and person). */
  async keyLevel(key: string, name: string): Promise<Level> {
    return lookUp(await this.table(KEY_KEY(key)), name) ?? "write";
  }

  /** The stored levels of a column (row → level), for the matrix. Admins only. */
  async column(actor: Actor, column: RightsColumn): Promise<Record<string, Level>> {
    if (!isAdmin(actor)) throw new Forbidden();
    return this.table(this.keyOf(column));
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
      case "key":
        return KEY_KEY(column.id);
    }
  }

  /**
   * Sets cells of the matrix at once: all are checked first, then written, each change logged. Giving a
   * connection (or new connections) a writing level needs a fresh sign-in. Admins only, never their own person.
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
      const app =
        c.column.kind === "connection" ||
        c.column.kind === "connection-default" ||
        c.column.kind === "key";
      if (app && this.hideByRules && c.level === "none")
        throw new Refused("invalid", "Read rules hide tools from connected apps");
      if (app && (c.level === "write" || c.level === "confirm")) requireFresh(actor);
    }
    for (const c of changes) {
      const about: Record<string, string> =
        c.column.kind === "connection-default"
          ? { column: c.column.kind }
          : { [c.column.kind]: c.column.id };
      await this.write(actor, this.keyOf(c.column), c.row, c.level, about);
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
    const rows: MatrixRow[] = [...names].sort().map((name) => {
      const tool = this.tools.get(name);
      const path = rowPath(name);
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
              default: tool.level ?? (tool.kind === "read" ? "read" : "confirm"),
              ...(tool.assistant ? { assistant: tool.assistant } : {}),
            }
          : {}),
      };
    });
    const defaults = await this.table(CONNECTION_DEFAULT_KEY);
    const cells: Record<string, Record<string, MatrixCell>> = {};
    for (const column of columns) {
      const own = await this.table(this.keyOf(column));
      let fallback: (row: MatrixRow) => Level | null;
      if (column.kind === "connection")
        fallback = (row) => lookUp(defaults, row.name) ?? this.connectionDefault;
      else if (column.kind === "connection-default") fallback = () => this.connectionDefault;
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
          roleTable = await this.table(ROLE_KEY(account.role));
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
          column.kind === "connection" && !lookUp(own, row.name) && !!defaults[row.name];
        out[row.name] = {
          set,
          effective:
            app && !set && !lifted && row.assistant && inherited
              ? lower(inherited, row.assistant)
              : inherited,
        };
      }
      cells[columnKey(column)] = out;
    }
    return { rows, cells };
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
    await this.write(actor, key, toolName, level, about);
  }

  private async write(
    actor: Actor,
    key: string,
    row: string,
    level: Level | null,
    about: Record<string, string>,
  ): Promise<void> {
    const table = await this.table(key);
    if (level === null) delete table[row];
    else table[row] = level;
    await this.store.settings.set(key, table);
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

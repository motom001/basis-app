import { type Actor, isAdmin } from "../accounts/accounts.js";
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
}

export type Decision = "allow" | "confirm" | "deny";

/** The scopes of the connection a request came through; null for a person in their browser. */
export interface Through {
  scopes: readonly string[];
  /** The highest level, instead of the one from the scopes (API keys, #45). */
  cap?: Level;
  /** Only these tools; every other is denied (API keys of the level `tool`, #45). */
  tools?: readonly string[];
}

export interface RightsOptions {
  tools?: readonly ToolInfo[];
  /** The highest level a connection with these scopes may use. Default: `mcp:write` → write, `mcp:read` → read. */
  scopeCap?: (scopes: readonly string[]) => Level;
}

const rank = (level: Level) => LEVELS.indexOf(level);
const lower = (a: Level, b: Level) => (rank(a) <= rank(b) ? a : b);
const ROLE_KEY = (role: string) => `rights.role.${role}`;
const PERSON_KEY = (id: string) => `rights.person.${id}`;

export function defaultScopeCap(scopes: readonly string[]): Level {
  if (scopes.includes("mcp:write")) return "write";
  if (scopes.includes("mcp:read")) return "read";
  return "none";
}

export class Rights {
  private readonly tools = new Map<string, ToolInfo>();
  private readonly scopeCap: (scopes: readonly string[]) => Level;

  constructor(
    private readonly store: Store,
    private readonly log: AuditLog,
    private readonly clock: Clock,
    options: RightsOptions = {},
  ) {
    for (const tool of options.tools ?? []) this.register(tool);
    this.scopeCap = options.scopeCap ?? defaultScopeCap;
  }

  /** Adds a tool; registering the same name again replaces it. */
  register(tool: ToolInfo): void {
    if (!/^[a-z][a-z0-9_.-]{0,63}$/u.test(tool.name))
      throw new Error(`Bad tool name: ${tool.name}`);
    this.tools.set(tool.name, tool);
  }

  /** Removes a tool (a package that brought it was removed). Stored levels stay, in case it comes back. */
  unregister(name: string): void {
    this.tools.delete(name);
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
    const own = (await this.table(PERSON_KEY(account.id)))[tool.name];
    if (own) return own;
    const role = everyday && account.role === "admin" ? "person" : account.role;
    const byRole = (await this.table(ROLE_KEY(role)))[tool.name];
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
    if (input.through?.tools && !input.through.tools.includes(tool.name)) return "deny";
    if (tool.kind === "read") return rank(level) >= rank("read") ? "allow" : "deny";
    if (level === "write") return "allow";
    if (level === "confirm") return "confirm";
    return "deny";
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
    const tool = this.tool(toolName);
    if (level !== null && !LEVELS.includes(level)) throw new Refused("invalid");
    const table = await this.table(key);
    if (level === null) delete table[tool.name];
    else table[tool.name] = level;
    await this.store.settings.set(key, table);
    await this.log.record({
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action: "rights.set",
      target: tool.name,
      result: "ok",
      details: { ...about, level, at: this.clock() },
    });
  }
}

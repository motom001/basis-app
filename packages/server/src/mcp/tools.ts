import type { Actor } from "../accounts/accounts.js";
import { hideSecrets, hideSecretsInText } from "../log/hide.js";
import { PreviewRefused, type ToolStep, previewRefused } from "../rights/confirm.js";
import type { NeededRights } from "../rights/grants.js";
import type { Decision, Level, Offer, Rights } from "../rights/rights.js";

/**
 * MCP tools with rights, confirmation and log (#191). An app describes each tool once; `McpTools` registers it in
 * `Rights`, and `mcpRoutes` serves it over MCP. Tools can be added and removed while the server runs, for example
 * when a package that brings tools is installed or removed (#192).
 */

/** A JSON Schema of an object, as MCP expects for the input of a tool. */
export interface ObjectSchema {
  type: "object";
  properties?: Record<string, object>;
  required?: string[];
  additionalProperties?: boolean;
  [key: string]: unknown;
}

/** What a tool returns: a text for the assistant, optionally with structured data. */
export type McpToolResult =
  | string
  | {
      text: string;
      data?: Record<string, unknown>;
      /** The tool could not do its job and `text` says why: marked as an error, `failed` in the log. */
      failed?: true;
    };

/** Whether an answer says that the tool could not do its job. */
export const saysFailed = (value: McpToolResult): boolean =>
  typeof value !== "string" && value.failed === true;

/** Who calls a tool, through which connection. */
export interface McpToolContext {
  actor: Actor;
  scopes: readonly string[];
  /** Takes the steps of the run for the log of requests (#322): calls to the connection, time, memory. */
  trace?: (step: ToolStep) => void;
  /**
   * Whether the same caller, through the same connection, may use another tool, by its rights path
   * (`hue.@living_room.rooms.list`): for a tool that asks other tools on the caller's behalf (CustosHome ADR 0003).
   * Missing: the tool may ask none.
   */
  may?: (tool: string) => Promise<Decision>;
  /**
   * Does the caller carry an extra right the app defines for API keys (#349), for example `passwords`? The person
   * in the browser always, an API key only when it was given it, an AI connection never. Missing: never.
   */
  has?: (extra: string) => boolean;
}

export interface McpTool<I extends Record<string, unknown> = Record<string, unknown>> {
  /** Stable name for rights and the log, for example `pantry.add` or `docker.containers`. */
  name: string;
  /** Name in MCP. Default: the name with `.` replaced by `_` (Claude allows only letters, digits, `_` and `-`). */
  mcpName?: string;
  /** For the rights page and the MCP title. */
  title: { en: string; de: string };
  /** For the assistant: what the tool does and when to use it. */
  description: string;
  /** The same in German, for people: the REST API describes the tool with it (`?lang=de`). Assistants read English. */
  descriptionDe?: string;
  /** A read tool only needs `read`; a write tool runs with `write` and asks with `confirm`. */
  kind: "read" | "write";
  /** Level when neither role nor person has one. Default: `read` for read tools, `confirm` for write tools. */
  level?: Level;
  /**
   * The rights a call needs (ADR 0006): a list, or by an input, `{ by: "action", values: { remove: ["D"] } }`. The
   * input is a required text with an `enum`. Default: R for a read tool, C, U, D and X for a write tool.
   */
  rights?: NeededRights;
  /**
   * Level when an AI assistant calls it and its column sets nothing on this tool's own row (#344): a tool that
   * reaches far starts locked for AI assistants. Never above `confirm`.
   */
  assistant?: "none" | "read" | "confirm";
  /** JSON Schema of the input. Default: no input. A write tool must not use the property `confirmation`. */
  inputSchema?: ObjectSchema;
  /** For a write tool: what would happen, shown to the person before they confirm. */
  preview?: (input: I, context: McpToolContext) => Promise<string>;
  run: (input: I, context: McpToolContext) => Promise<McpToolResult>;
  /** What of the input goes into the log. Default: nothing. Never secrets. */
  summary?: (input: I) => Record<string, unknown>;
  /**
   * The instances of a package with several (ADR 0004). The tool then takes the input `instance`; rights, rules
   * and the log see each call as `<system>.@<instance>.<rest>` (`wallbox.@garage.status`), and `tools/list`
   * names only the instances the connection may use.
   */
  instances?: ReadonlyArray<{ id: string; name: string }>;
}

/** The rights path of a tool for one instance: `wallbox.status` → `wallbox.@garage.status` (ADR 0004). */
export const instancePath = (name: string, instance: string): string => {
  const dot = name.indexOf(".");
  return dot < 0 ? `${name}.@${instance}` : `${name.slice(0, dot)}.@${instance}${name.slice(dot)}`;
};

/** The names a tool has in `Rights`: its own, or one per instance. */
export const rightsNamesOf = (tool: Pick<McpTool, "name" | "instances">): string[] =>
  tool.instances?.length ? tool.instances.map((i) => instancePath(tool.name, i.id)) : [tool.name];

/**
 * The input schema as a caller sees it: where the needed rights go by an input (ADR 0006), it names only the values
 * that are open in one of the `offers`.
 */
export function withOpenValues(
  schema: ObjectSchema,
  offers: readonly Pick<Offer, "only">[],
): ObjectSchema {
  const input = offers.find((o) => o.only)?.only?.input;
  const property = input && (schema.properties?.[input] as { enum?: unknown } | undefined);
  if (!input || !property || !Array.isArray(property.enum) || offers.some((o) => !o.only))
    return schema;
  const open = new Set(offers.flatMap((o) => o.only!.values));
  return {
    ...schema,
    properties: {
      ...schema.properties,
      [input]: { ...property, enum: property.enum.filter((v) => open.has(String(v))) },
    },
  };
}

const MCP_NAME = /^[a-zA-Z0-9_-]{1,64}$/u;

export const mcpNameOf = (tool: Pick<McpTool, "name" | "mcpName">) =>
  tool.mcpName ?? tool.name.replace(/\./gu, "_");

export interface McpToolsOptions {
  /**
   * Hides secrets in every answer and every preview of every tool ({@link hideSecrets}), before the caller, the person
   * who is asked or the log gets them. For an app that passes on what other systems answer.
   */
  hideSecrets?: boolean;
}

/** The tool with secrets hidden in what it answers and previews. */
function withoutSecrets(tool: McpTool): McpTool {
  const { preview } = tool;
  return {
    ...tool,
    run: async (input, context) => {
      const answer = await tool.run(input, context);
      if (typeof answer === "string") return hideSecretsInText(answer);
      return {
        ...answer,
        text: hideSecretsInText(answer.text),
        ...(answer.data ? { data: hideSecrets(answer.data) } : {}),
      };
    },
    ...(preview && {
      preview: async (input, context) => {
        try {
          return hideSecretsInText(await preview.call(tool, input, context));
        } catch (error) {
          const refused = previewRefused(error);
          throw refused === null ? error : new PreviewRefused(hideSecretsInText(refused));
        }
      },
    }),
  };
}

export class McpTools {
  private readonly byName = new Map<string, McpTool>();
  private readonly byMcpName = new Map<string, McpTool>();
  private instanceGroups = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private changeQueued = false;

  constructor(
    private readonly rights: Rights,
    tools: readonly McpTool[] = [],
    private readonly options: McpToolsOptions = {},
  ) {
    for (const tool of tools) this.add(tool);
  }

  /** Adds a tool and registers it in `Rights`; adding the same name again replaces it. */
  add<I extends Record<string, unknown>>(tool: McpTool<I>): void {
    const mcpName = mcpNameOf(tool);
    if (!MCP_NAME.test(mcpName)) throw new Error(`Bad MCP tool name: ${mcpName}`);
    const other = this.byMcpName.get(mcpName);
    if (other && other.name !== tool.name)
      throw new Error(`MCP tool name ${mcpName} is taken by ${other.name}`);
    if (tool.kind === "write" && !tool.preview)
      throw new Error(`Write tool ${tool.name} needs a preview`);
    if (tool.kind === "write" && tool.inputSchema?.properties?.confirmation)
      throw new Error(`Write tool ${tool.name} must not have an input named confirmation`);
    const previous = this.byName.get(tool.name);
    if (previous) {
      this.byMcpName.delete(mcpNameOf(previous));
      for (const name of rightsNamesOf(previous)) this.rights.unregister(name);
    }
    for (const name of rightsNamesOf(tool))
      this.rights.register({
        name,
        title: tool.title,
        kind: tool.kind,
        ...(tool.level ? { level: tool.level } : {}),
        ...(tool.rights ? { rights: tool.rights } : {}),
        ...(tool.assistant ? { assistant: tool.assistant } : {}),
      });
    const own = tool as unknown as McpTool;
    const kept = this.options.hideSecrets ? withoutSecrets(own) : own;
    this.byName.set(tool.name, kept);
    this.byMcpName.set(mcpName, kept);
    this.syncInstanceGroups();
    this.changed();
  }

  /**
   * Calls `listener` once after tools were added, replaced or removed (#283): many changes in one turn of the
   * event loop, such as a package loading its tools, give one call. Returns the function that stops it.
   */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private changed(): void {
    if (this.changeQueued || this.listeners.size === 0) return;
    this.changeQueued = true;
    setTimeout(() => {
      this.changeQueued = false;
      for (const listener of Array.from(this.listeners)) {
        try {
          listener();
        } catch {
          // A failing listener does not stop the others.
        }
      }
    }, 0);
  }

  /**
   * An instance is a group of the matrix between the system and its tools, titled with its name (ADR 0004).
   * Groups of instances no tool names any more are dropped.
   */
  private syncInstanceGroups(): void {
    const now = new Map<string, string>();
    for (const tool of this.byName.values())
      for (const i of tool.instances ?? [])
        now.set(instancePath(tool.name.split(".")[0]!, i.id), i.name);
    for (const group of this.instanceGroups)
      if (!now.has(group)) this.rights.unregisterGroup(group);
    for (const [group, name] of now)
      this.rights.registerGroup({ name: group, title: { en: name, de: name } });
    this.instanceGroups = new Set(now.keys());
  }

  /** Removes a tool from MCP and from `Rights`. Levels set for it stay stored, in case it comes back. */
  remove(name: string): void {
    const tool = this.byName.get(name);
    if (!tool) return;
    this.byName.delete(name);
    this.byMcpName.delete(mcpNameOf(tool));
    for (const n of rightsNamesOf(tool)) this.rights.unregister(n);
    this.syncInstanceGroups();
    this.changed();
  }

  list(): McpTool[] {
    return [...this.byName.values()];
  }

  get(name: string): McpTool | undefined {
    return this.byName.get(name);
  }

  byMcp(mcpName: string): McpTool | undefined {
    return this.byMcpName.get(mcpName);
  }
}

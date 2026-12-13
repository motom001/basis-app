import type { Actor } from "../accounts/accounts.js";
import type { Level, Rights } from "../rights/rights.js";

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
export type McpToolResult = string | { text: string; data?: Record<string, unknown> };

/** Who calls a tool, through which connection. */
export interface McpToolContext {
  actor: Actor;
  scopes: readonly string[];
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
  /** A read tool only needs `read`; a write tool runs with `write` and asks with `confirm`. */
  kind: "read" | "write";
  /** Level when neither role nor person has one. Default: `read` for read tools, `confirm` for write tools. */
  level?: Level;
  /** JSON Schema of the input. Default: no input. A write tool must not use the property `confirmation`. */
  inputSchema?: ObjectSchema;
  /** For a write tool: what would happen, shown to the person before they confirm. */
  preview?: (input: I, context: McpToolContext) => Promise<string>;
  run: (input: I, context: McpToolContext) => Promise<McpToolResult>;
  /** What of the input goes into the log. Default: nothing. Never secrets. */
  summary?: (input: I) => Record<string, unknown>;
}

const MCP_NAME = /^[a-zA-Z0-9_-]{1,64}$/u;

export const mcpNameOf = (tool: Pick<McpTool, "name" | "mcpName">) =>
  tool.mcpName ?? tool.name.replace(/\./gu, "_");

export class McpTools {
  private readonly byName = new Map<string, McpTool>();
  private readonly byMcpName = new Map<string, McpTool>();

  constructor(
    private readonly rights: Rights,
    tools: readonly McpTool[] = [],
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
    this.rights.register({
      name: tool.name,
      title: tool.title,
      kind: tool.kind,
      ...(tool.level ? { level: tool.level } : {}),
    });
    const previous = this.byName.get(tool.name);
    if (previous) this.byMcpName.delete(mcpNameOf(previous));
    this.byName.set(tool.name, tool as unknown as McpTool);
    this.byMcpName.set(mcpName, tool as unknown as McpTool);
  }

  /** Removes a tool from MCP and from `Rights`. Levels set for it stay stored, in case it comes back. */
  remove(name: string): void {
    const tool = this.byName.get(name);
    if (!tool) return;
    this.byName.delete(name);
    this.byMcpName.delete(mcpNameOf(tool));
    this.rights.unregister(name);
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

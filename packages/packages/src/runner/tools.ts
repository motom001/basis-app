/**
 * MCP tools of a package (#192): the manifest lists them under `code.tools`, the package's code answers them as the
 * action `tool`, and the app offers them over MCP with rights, confirmation and log (`McpTools` of
 * `@basis-app/server`, #191). A tool's full name is `<package id>.<name>`, so a package cannot name tools of
 * another one, and its groups (`containers` in `docker.containers.list`) are rows of the rights matrix (#197).
 *
 * The call the module gets: `{ "action": "tool", "tool": "<name>", "input": {…}, "preview": true|false,
 * "settings": {…} }`. With `preview: true` (a write tool before the person confirmed) the module describes what it
 * would do and changes nothing; the host then answers the app's API with GET only and keeps store writes in the
 * call. The module answers with `result()`: plain text, or JSON `{ "text": "…", "data": {…} }`.
 */
import type { CodeProblem } from "./code.js";

/** At most this many tools per package. */
export const TOOLS_MAX = 100;
/** Largest JSON Schema of a tool's input, in characters. */
export const TOOL_SCHEMA_MAX = 16_000;
const NAME = /^[a-z][a-z0-9_]{0,39}(\.[a-z][a-z0-9_]{0,39}){0,2}$/;

export type ToolLevel = "none" | "read" | "confirm" | "write";
const LEVELS: readonly ToolLevel[] = ["none", "read", "confirm", "write"];
/** The default levels a tool may set for AI assistants (#344): never more than "after confirmation". */
export type AssistantLevel = "none" | "read" | "confirm";
const ASSISTANT_LEVELS: readonly AssistantLevel[] = ["none", "read", "confirm"];

/** JSON Schema of an object, the input of a tool. */
export interface ToolInputSchema {
  type: "object";
  properties?: Record<string, object>;
  required?: string[];
  [key: string]: unknown;
}

export interface PackageTool {
  /** Name inside the package: `list`, `containers.list`, at most three parts. */
  name: string;
  /** For people (rights page, install preview), in English and German. */
  title: string;
  titleDe: string;
  /** For the assistant: what the tool does and when to use it (English). */
  description: string;
  kind: "read" | "write";
  /** Default level when no role or person sets one. */
  level?: ToolLevel;
  /**
   * Default level when an AI assistant calls the tool (#344), for tools that reach far (a network scan): it holds
   * until an admin sets the tool's own row in the assistant's column. Without it, the default of people holds.
   */
  assistant?: AssistantLevel;
  input?: ToolInputSchema;
}

const text = (v: unknown, max: number) =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : "";

/** Reads `code.tools`; problems name the tool. */
export function readTools(x: unknown, problems: CodeProblem[]): PackageTool[] {
  if (!Array.isArray(x)) {
    problems.push({ key: "code.listExpected", values: { where: "code.tools" } });
    return [];
  }
  if (x.length > TOOLS_MAX)
    problems.push({ key: "code.toolsTooMany", values: { max: String(TOOLS_MAX) } });
  const out: PackageTool[] = [];
  const seen = new Set<string>();
  for (const raw of x.slice(0, TOOLS_MAX)) {
    const o =
      raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const name = typeof o.name === "string" ? o.name : "";
    const fail = (key: string, values: Record<string, string> = {}) =>
      problems.push({ key, values: { tool: name || "?", ...values } });
    if (!NAME.test(name)) {
      fail("code.toolName");
      continue;
    }
    if (seen.has(name)) {
      fail("code.toolTwice");
      continue;
    }
    seen.add(name);
    const de = o.de && typeof o.de === "object" ? (o.de as Record<string, unknown>) : {};
    const title = text(o.title, 80);
    const titleDe = text(de.title, 80);
    const description = text(o.description, 2000);
    if (!title || !titleDe || !description) {
      fail("code.toolTexts");
      continue;
    }
    const kind = o.kind;
    if (kind !== "read" && kind !== "write") {
      fail("code.toolKind");
      continue;
    }
    const level = o.level;
    if (level !== undefined && !LEVELS.includes(level as ToolLevel)) {
      fail("code.toolLevel");
      continue;
    }
    const assistant = o.assistant;
    if (assistant !== undefined && !ASSISTANT_LEVELS.includes(assistant as AssistantLevel)) {
      fail("code.toolAssistant");
      continue;
    }
    let input: ToolInputSchema | undefined;
    if (o.input !== undefined) {
      const i = o.input as Record<string, unknown> | null;
      const props = i && typeof i === "object" ? i.properties : undefined;
      if (
        !i ||
        typeof i !== "object" ||
        Array.isArray(i) ||
        i.type !== "object" ||
        (props !== undefined &&
          (typeof props !== "object" || props === null || Array.isArray(props))) ||
        JSON.stringify(i).length > TOOL_SCHEMA_MAX
      ) {
        fail("code.toolInput", { max: String(TOOL_SCHEMA_MAX) });
        continue;
      }
      if (kind === "write" && props && "confirmation" in (props as object)) {
        fail("code.toolConfirmation");
        continue;
      }
      input = i as ToolInputSchema;
    }
    out.push({
      name,
      title,
      titleDe,
      description,
      kind,
      ...(level !== undefined ? { level: level as ToolLevel } : {}),
      ...(assistant !== undefined ? { assistant: assistant as AssistantLevel } : {}),
      ...(input ? { input } : {}),
    });
  }
  return out;
}

/** What a tool returns to the assistant. */
export interface ToolAnswer {
  text: string;
  data?: Record<string, unknown>;
  /** The package says the tool could not do its job; the text says why (ABI, "failed"). */
  failed?: true;
}

/** Reads the result of a tool call: JSON `{ text, data, failed }`, else the whole result as text. */
export function toolAnswer(result: string): ToolAnswer {
  const s = result.trim();
  if (s.startsWith("{")) {
    try {
      const x = JSON.parse(s) as { text?: unknown; data?: unknown; failed?: unknown };
      if (typeof x.text === "string")
        return {
          text: x.text,
          ...(x.data && typeof x.data === "object" && !Array.isArray(x.data)
            ? { data: x.data as Record<string, unknown> }
            : {}),
          ...(x.failed === true ? { failed: true as const } : {}),
        };
    } catch {
      /* plain text */
    }
  }
  return { text: result };
}

/** A tool failed in the package: the message is for the log, never for the assistant. */
export class ToolFailed extends Error {
  constructor(
    readonly tool: string,
    readonly reason: string,
  ) {
    super(`tool ${tool} failed: ${reason}`);
    this.name = "ToolFailed";
  }
}

/** The part of `McpTools` of `@basis-app/server` that `toolSync` needs. */
export interface ToolTarget<T> {
  add(tool: T): void;
  remove(name: string): void;
}

/**
 * Keeps a tool list (for example `McpTools`) in step with the packages: give the result to `runner.onTools`.
 * Only tools this sync added are ever removed, so the app's own tools stay.
 *
 * ```ts
 * runner.onTools(toolSync(mcpTools));
 * ```
 */
export function toolSync<T extends { name: string }>(target: ToolTarget<T>): (tools: T[]) => void {
  let mine = new Set<string>();
  return (tools) => {
    const next = new Set(tools.map((t) => t.name));
    for (const name of mine) if (!next.has(name)) target.remove(name);
    for (const tool of tools) target.add(tool);
    mine = next;
  };
}

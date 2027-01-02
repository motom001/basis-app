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

/** Create, read, update, delete, execute: the rights a call of a tool needs (#481). */
export type ToolRight = "C" | "R" | "U" | "D" | "X";
const RIGHTS: readonly ToolRight[] = ["C", "R", "U", "D", "X"];
/** What a tool that changes something needs when it does not say it, or not clearly. */
const CHANGES: readonly ToolRight[] = ["C", "U", "D", "X"];
/** One list for every call, or one for each value of an input (`by`). */
export type ToolRights =
  readonly ToolRight[] | { by: string; values: Record<string, readonly ToolRight[]> };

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
  /** The same in German, for people who look through the tools or try one out. */
  descriptionDe?: string;
  kind: "read" | "write";
  /** Default level when no role or person sets one. */
  level?: ToolLevel;
  /**
   * Default level when an AI assistant calls the tool (#344), for tools that reach far (a network scan): it holds
   * until an admin sets the tool's own row in the assistant's column. Without it, the default of people holds.
   */
  assistant?: AssistantLevel;
  /**
   * The rights a call needs (#481), all of a list. Missing: `R` for a read tool, all four of C, U, D and X for a
   * write tool, since nobody knows what it does.
   */
  rights?: ToolRights;
  input?: ToolInputSchema;
}

const text = (v: unknown, max: number) =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : "";

const rightList = (x: unknown): readonly ToolRight[] | null =>
  Array.isArray(x) && x.length > 0 && x.every((r) => RIGHTS.includes(r as ToolRight))
    ? RIGHTS.filter((r) => x.includes(r))
    : null;

/**
 * Reads `rights` of a tool. In doubt it is strict: what is not clear needs C, U, D and X, so a package never gets more
 * by a mistake, and one made for a newer app still loads. `problems` takes what is not clear, for the check of the
 * registry (`toolRightsProblems`).
 */
function readRights(
  o: Record<string, unknown>,
  kind: "read" | "write",
  input: ToolInputSchema | undefined,
  problem: (key: string, values?: Record<string, string>) => void = () => undefined,
): ToolRights | undefined {
  const x = o.rights;
  if (x === undefined) return undefined;
  const list = rightList(x);
  if (kind === "read") {
    if (list?.length !== 1 || list[0] !== "R") problem("code.toolRightsRead");
    return undefined;
  }
  if (Array.isArray(x)) {
    // A tool that changes something needs more than reading.
    if (list?.some((r) => r !== "R")) return list;
    problem(list ? "code.toolRightsOnlyRead" : "code.toolRights");
    return undefined;
  }
  const { by, values } = (x && typeof x === "object" ? x : {}) as {
    by?: unknown;
    values?: unknown;
  };
  if (typeof by !== "string" || !values || typeof values !== "object" || Array.isArray(values)) {
    problem("code.toolRights");
    return undefined;
  }
  const property =
    input?.properties && Object.hasOwn(input.properties, by)
      ? (input.properties[by] as { enum?: unknown })
      : undefined;
  const known = property?.enum;
  if (
    !Array.isArray(known) ||
    !known.length ||
    known.some((v) => typeof v !== "string") ||
    !Array.isArray(input?.required) ||
    !input.required.includes(by)
  ) {
    problem("code.toolRightsBy", { input: by.slice(0, 80) });
    return undefined;
  }
  const given = values as Record<string, unknown>;
  for (const value of Object.keys(given))
    if (!known.includes(value)) problem("code.toolRightsUnknown", { value: value.slice(0, 80) });
  return {
    by,
    values: Object.fromEntries(
      (known as string[]).map((value) => {
        const own = Object.hasOwn(given, value) ? rightList(given[value]) : null;
        if (!own) problem("code.toolRightsValue", { value: value.slice(0, 80) });
        return [value, own ?? CHANGES];
      }),
    ),
  };
}

/**
 * What is not clear in the `rights` of `code.tools`, for the check of the registry. An app does not refuse such a
 * package; it asks for C, U, D and X.
 */
export function toolRightsProblems(tools: unknown): CodeProblem[] {
  const problems: CodeProblem[] = [];
  for (const raw of Array.isArray(tools) ? tools.slice(0, TOOLS_MAX) : []) {
    const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    if (o.kind !== "read" && o.kind !== "write") continue;
    const input = o.input && typeof o.input === "object" ? (o.input as ToolInputSchema) : undefined;
    readRights(o, o.kind, input, (key, values = {}) =>
      problems.push({ key, values: { tool: String(o.name ?? "?").slice(0, 80), ...values } }),
    );
  }
  return problems;
}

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
    const descriptionDe = text(de.description, 2000);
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
    const rights = readRights(o, kind, input);
    out.push({
      name,
      title,
      titleDe,
      description,
      ...(descriptionDe ? { descriptionDe } : {}),
      kind,
      ...(level !== undefined ? { level: level as ToolLevel } : {}),
      ...(assistant !== undefined ? { assistant: assistant as AssistantLevel } : {}),
      ...(rights ? { rights } : {}),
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

/**
 * The preview of a tool says that it cannot do this: nobody has to be asked. `Confirmations` of `@basis-app/server`
 * knows the error by its name and gives `text` to the caller.
 */
export class PreviewRefused extends Error {
  constructor(readonly text: string) {
    super("The preview refused the change");
    this.name = "PreviewRefused";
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

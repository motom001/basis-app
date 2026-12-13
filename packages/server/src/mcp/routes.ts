import {
  type CallToolResult,
  type JsonSchemaValidator,
  Server,
  type Tool,
  WebStandardStreamableHTTPServerTransport,
} from "@modelcontextprotocol/server";
import { AjvJsonSchemaValidator } from "@modelcontextprotocol/server/validators/ajv";
import type { Handler } from "../http/node.js";
import type { AuditLog } from "../log/audit.js";
import { bearerOf, insufficientScope, unauthorized } from "../oauth/http.js";
import type { OAuthAccess, OAuthServer } from "../oauth/server.js";
import { CONFIRM_MS, type Confirmations } from "../rights/confirm.js";
import type { Rights } from "../rights/rights.js";
import {
  instancePath,
  type McpTool,
  type McpToolContext,
  type McpToolResult,
  mcpNameOf,
  type McpTools,
  type ObjectSchema,
} from "./tools.js";

/**
 * Serves `McpTools` over MCP Streamable HTTP (#191): sign-in through the OAuth server, a tool list filtered by the
 * rights of the person and the connection, input checked against the tool's schema, write tools through
 * `Confirmations` (preview, one-time token, then the change), and every call in the log.
 */
export interface McpRoutesOptions {
  oauth: OAuthServer;
  rights: Rights;
  confirmations: Confirmations;
  log: AuditLog;
  tools: McpTools;
  /** Name and version the MCP server reports. */
  server: { name: string; version: string };
  /** Default `/mcp`. */
  path?: string;
  /** Who is calling. Default: the OAuth access token in `Authorization: Bearer`. */
  authenticate?: (req: Request) => Promise<OAuthAccess | null>;
}

type Lang = "en" | "de";

const SAY = {
  en: {
    unknown: "There is no such tool.",
    input: (problem: string) => `The input does not fit: ${problem}`,
    denied: "Not allowed. An admin can give you this right.",
    token: "This confirmation does not fit or was used already. Ask for a new preview.",
    failed: "The tool failed. The error is in the log of the app.",
    confirm: (preview: string, tool: string, token: string, minutes: number) =>
      `${preview}\n\nNothing has changed yet. Ask the person. If they agree, call ${tool} again with the same arguments and confirmation "${token}". The confirmation works once, for ${minutes} minutes.`,
    confirmation: "Only after the person agreed to the preview: the confirmation from the preview.",
  },
  de: {
    unknown: "Dieses Werkzeug gibt es nicht.",
    input: (problem: string) => `Die Eingabe passt nicht: ${problem}`,
    denied: "Nicht erlaubt. Ein Admin kann dir diese Berechtigung geben.",
    token: "Diese Bestätigung passt nicht oder wurde schon benutzt. Hol eine neue Vorschau.",
    failed: "Das Werkzeug ist fehlgeschlagen. Der Fehler steht im Protokoll der App.",
    confirm: (preview: string, tool: string, token: string, minutes: number) =>
      `${preview}\n\nNoch ist nichts geändert. Frag die Person. Wenn sie zustimmt, rufe ${tool} noch einmal mit denselben Argumenten und confirmation "${token}" auf. Die Bestätigung gilt einmal, ${minutes} Minuten lang.`,
    confirmation:
      "Erst wenn die Person der Vorschau zugestimmt hat: die Bestätigung aus der Vorschau.",
  },
} as const;

const langOf = (access: OAuthAccess): Lang =>
  access.account.locale?.startsWith("de") ? "de" : "en";

const textResult = (text: string, isError = false): CallToolResult => ({
  content: [{ type: "text", text }],
  ...(isError ? { isError: true } : {}),
});

const NO_INPUT = { type: "object", properties: {} } as const;

/**
 * The input schema as one connection sees it: for a tool with instances (ADR 0004), `instance` names only the
 * usable ones and is required only when there is a choice.
 */
function withUsableInstances(
  tool: McpTool,
  open: ReadonlyArray<{ id: string; name: string }>,
): ObjectSchema {
  const schema: ObjectSchema = tool.inputSchema ?? { ...NO_INPUT };
  if (!tool.instances?.length) return schema;
  const required = (schema.required ?? []).filter((r) => r !== "instance");
  return {
    ...schema,
    properties: {
      ...schema.properties,
      instance: {
        type: "string",
        enum: open.map((i) => i.id),
        description: `Which one: ${open.map((i) => `${i.id} (${i.name})`).join(", ")}.`,
      },
    },
    ...(open.length > 1 || required.length
      ? { required: open.length > 1 ? [...required, "instance"] : required }
      : {}),
  };
}

export function mcpRoutes(options: McpRoutesOptions): Handler {
  const { oauth, rights, confirmations, log, tools } = options;
  const path = options.path ?? "/mcp";
  const authenticate =
    options.authenticate ?? ((req: Request) => oauth.authenticate(bearerOf(req)));
  const ajv = new AjvJsonSchemaValidator();
  const validators = new WeakMap<McpTool, JsonSchemaValidator<unknown>>();
  const validatorOf = (tool: McpTool) => {
    let v = validators.get(tool);
    if (!v) {
      v = ajv.getValidator(tool.inputSchema ?? NO_INPUT);
      validators.set(tool, v);
    }
    return v;
  };

  function serverFor(access: OAuthAccess): Server {
    const server = new Server(options.server, { capabilities: { tools: { listChanged: false } } });
    const lang = langOf(access);
    const say = SAY[lang];
    // The connection's own levels count too (#197): the rights matrix per connected app.
    const through = { scopes: access.scopes, connection: access.grant.id };
    const context: McpToolContext = { actor: access.actor, scopes: access.scopes };

    /** The instances of a tool this connection may use, with the decision for each; `[]`: none. */
    const usable = async (tool: McpTool) => {
      const out: Array<{ id: string; name: string; decision: "allow" | "confirm" }> = [];
      for (const i of tool.instances?.length ? tool.instances : [{ id: "", name: "" }]) {
        const decision = await rights.authorize({
          account: access.account,
          tool: i.id ? instancePath(tool.name, i.id) : tool.name,
          through,
        });
        if (decision !== "deny") out.push({ ...i, decision });
      }
      return out;
    };

    server.setRequestHandler("tools/list", async () => {
      const listed: Tool[] = [];
      for (const tool of tools.list()) {
        // A tool of a package with several instances (ADR 0004) is listed with the instances it may use.
        const open = await usable(tool);
        if (!open.length) continue;
        const decision = open.some((o) => o.decision === "confirm") ? "confirm" : "allow";
        const schema = withUsableInstances(tool, open);
        const inputSchema =
          decision === "confirm"
            ? {
                ...schema,
                properties: {
                  ...schema.properties,
                  confirmation: { type: "string", description: say.confirmation },
                },
              }
            : schema;
        listed.push({
          name: mcpNameOf(tool),
          title: tool.title[lang],
          description: tool.description,
          inputSchema: inputSchema as Tool["inputSchema"],
          annotations:
            tool.kind === "read"
              ? { title: tool.title[lang], readOnlyHint: true }
              : { title: tool.title[lang], readOnlyHint: false },
        });
      }
      return { tools: listed };
    });

    server.setRequestHandler("tools/call", async (request) => {
      const tool = tools.byMcp(request.params.name);
      if (!tool) return textResult(say.unknown, true);
      const given = { ...request.params.arguments } as Record<string, unknown>;
      // The rights path of the call: per instance for a package with several (ADR 0004). Without a named
      // instance, the only one the connection may use is taken.
      let rightsName = tool.name;
      if (tool.instances?.length) {
        if (typeof given.instance !== "string") {
          const open = await usable(tool);
          if (open.length === 1) given.instance = open[0]!.id;
        }
        const named = tool.instances.find((i) => i.id === given.instance);
        if (!named) return textResult(say.input("instance"), true);
        rightsName = instancePath(tool.name, named.id);
      }
      let token: string | null = null;
      if (tool.kind === "write" && "confirmation" in given) {
        token = typeof given.confirmation === "string" ? given.confirmation : null;
        delete given.confirmation;
      }
      const checked = validatorOf(tool)(given);
      if (!checked.valid) return textResult(say.input(checked.errorMessage ?? "?"), true);
      const summary = tool.summary?.(given) ?? {};
      try {
        const result = await confirmations.run<string, McpToolResult>({
          actor: access.actor,
          tool: rightsName,
          through,
          args: given,
          token,
          summary,
          preview: () => tool.preview!(given, context),
          run: () => tool.run(given, context),
        });
        if (result.status === "denied")
          return textResult(result.reason === "token" ? say.token : say.denied, true);
        if (result.status === "preview")
          return textResult(
            say.confirm(result.preview, mcpNameOf(tool), result.token, CONFIRM_MS / 60_000),
          );
        const value = result.result;
        if (typeof value === "string") return textResult(value);
        return {
          content: [{ type: "text", text: value.text }],
          ...(value.data ? { structuredContent: value.data } : {}),
        };
      } catch (error) {
        await log.record({
          actor: access.account.id,
          via: access.actor.via,
          viaId: access.actor.viaId,
          action: "tool.call",
          target: rightsName,
          result: "failed",
          details: { ...summary, error: error instanceof Error ? error.name : "error" },
        });
        return textResult(say.failed, true);
      }
    });
    return server;
  }

  return async (req) => {
    if (new URL(req.url).pathname !== path) return null;
    const access = await authenticate(req);
    if (!access) return unauthorized(oauth, bearerOf(req) !== null);
    // Writing includes reading (see `defaultScopeCap`).
    if (!access.scopes.some((s) => s === "mcp:read" || s === "mcp:write"))
      return insufficientScope(oauth, ["mcp:read"]);
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
    await serverFor(access).connect(transport);
    return transport.handleRequest(req);
  };
}

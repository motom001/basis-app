import { createHash, randomUUID } from "node:crypto";
import {
  type CallToolResult,
  type JsonSchemaValidator,
  Server,
  type Tool,
  WebStandardStreamableHTTPServerTransport,
  createMcpHandler,
  isInitializeRequest,
  isLegacyRequest,
} from "@modelcontextprotocol/server";
import { AjvJsonSchemaValidator } from "@modelcontextprotocol/server/validators/ajv";
import { Refused } from "../errors.js";
import type { Handler } from "../http/node.js";
import type { AuditLog } from "../log/audit.js";
import { bearerOf, insufficientScope, unauthorized } from "../oauth/http.js";
import type { OAuthAccess, OAuthServer } from "../oauth/server.js";
import { CONFIRM_MS, type Confirmations, ToolRunFailed } from "../rights/confirm.js";
import type { Offer, Rights } from "../rights/rights.js";
import {
  instancePath,
  type McpTool,
  type McpToolContext,
  type McpToolResult,
  saysFailed,
  mcpNameOf,
  type McpTools,
  type ObjectSchema,
  withOpenValues,
} from "./tools.js";

/**
 * Serves `McpTools` over MCP Streamable HTTP (#191): sign-in through the OAuth server, a tool list filtered by the
 * rights of the person and the connection, input checked against the tool's schema, write tools through
 * `Confirmations` (preview, one-time token, then the change), and every call in the log.
 *
 * When tools come or go (a package is installed, updated or removed), connected AI assistants are told with
 * `notifications/tools/list_changed` (#283):
 *
 * - 2026 protocol: on the `subscriptions/listen` streams of `createMcpHandler`.
 * - 2025 protocol: a client that starts with `initialize` gets a session (`Mcp-Session-Id`, bound to its OAuth
 *   connection) and may keep a GET stream open for the notice. Sessions end after `SESSION_IDLE_MS` without a
 *   request, when the client ends them, or when too many are open. A request without a session is answered on
 *   its own, as before.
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
    reads: "Only reads, changes nothing.",
    confirmRead: (preview: string, tool: string, token: string, minutes: number) =>
      `${preview}\n\nNothing has been read yet. Ask the person. If they agree, call ${tool} again with the same arguments and confirmation "${token}". The confirmation works once, for ${minutes} minutes.`,
    confirmation: "Only after the person agreed to the preview: the confirmation from the preview.",
    waiting: (preview: string, tool: string, url: string, minutes: number) =>
      `${preview}\n\nNothing has changed yet. The app has asked the person itself and waits for the answer; you cannot answer for them. Tell them to allow or deny it in the notification on their phone or at ${url} (${minutes} minutes left). Then call ${tool} again with exactly the same arguments: the call waits for the answer and carries out the change once they allowed it.`,
    waitingRead: (preview: string, tool: string, url: string, minutes: number) =>
      `${preview}\n\nNothing has been read yet. The app has asked the person itself and waits for the answer; you cannot answer for them. Tell them to allow or deny it in the notification on their phone or at ${url} (${minutes} minutes left). Then call ${tool} again with exactly the same arguments: the call waits for the answer and reads once they allowed it.`,
    person: "The person said no. Nothing has changed. Do not try again unless they ask you to.",
    busy: "Too many requests already wait for the person. Ask them to answer those first.",
  },
  de: {
    unknown: "Dieses Werkzeug gibt es nicht.",
    input: (problem: string) => `Die Eingabe passt nicht: ${problem}`,
    denied: "Nicht erlaubt. Ein Admin kann dir diese Berechtigung geben.",
    token: "Diese Bestätigung passt nicht oder wurde schon benutzt. Hol eine neue Vorschau.",
    failed: "Das Werkzeug ist fehlgeschlagen. Der Fehler steht im Protokoll der App.",
    confirm: (preview: string, tool: string, token: string, minutes: number) =>
      `${preview}\n\nNoch ist nichts geändert. Frag die Person. Wenn sie zustimmt, rufe ${tool} noch einmal mit denselben Argumenten und confirmation "${token}" auf. Die Bestätigung gilt einmal, ${minutes} Minuten lang.`,
    reads: "Liest nur, ändert nichts.",
    confirmRead: (preview: string, tool: string, token: string, minutes: number) =>
      `${preview}\n\nNoch ist nichts gelesen. Frag die Person. Wenn sie zustimmt, rufe ${tool} noch einmal mit denselben Argumenten und confirmation "${token}" auf. Die Bestätigung gilt einmal, ${minutes} Minuten lang.`,
    confirmation:
      "Erst wenn die Person der Vorschau zugestimmt hat: die Bestätigung aus der Vorschau.",
    waiting: (preview: string, tool: string, url: string, minutes: number) =>
      `${preview}\n\nNoch ist nichts geändert. Die App hat die Person selbst gefragt und wartet auf die Antwort; du kannst nicht für sie antworten. Sag ihr, dass sie in der Mitteilung auf dem Handy oder unter ${url} zulassen oder ablehnen kann (noch ${minutes} Minuten). Rufe danach ${tool} noch einmal mit genau denselben Argumenten auf: Der Aufruf wartet auf die Antwort und führt die Änderung aus, sobald sie zugelassen ist.`,
    waitingRead: (preview: string, tool: string, url: string, minutes: number) =>
      `${preview}\n\nNoch ist nichts gelesen. Die App hat die Person selbst gefragt und wartet auf die Antwort; du kannst nicht für sie antworten. Sag ihr, dass sie in der Mitteilung auf dem Handy oder unter ${url} zulassen oder ablehnen kann (noch ${minutes} Minuten). Rufe danach ${tool} noch einmal mit genau denselben Argumenten auf: Der Aufruf wartet auf die Antwort und liest, sobald es zugelassen ist.`,
    person:
      "Die Person hat abgelehnt. Nichts ist geändert. Versuch es nicht noch einmal, außer sie bittet dich darum.",
    busy: "Es warten schon zu viele Anfragen auf die Person. Bitte sie, zuerst diese zu beantworten.",
  },
} as const;

const langOf = (access: OAuthAccess): Lang =>
  access.account.locale?.startsWith("de") ? "de" : "en";

const textResult = (text: string, isError = false): CallToolResult => ({
  content: [{ type: "text", text }],
  ...(isError ? { isError: true } : {}),
});

/**
 * The structured answer of a tool, whole on its own. Some assistants (Claude among them) read only
 * `structuredContent` when it is there and skip the text, so the text goes in as `text` too, unless the
 * data carries its own.
 */
const structuredOf = (text: string, data: Record<string, unknown>): Record<string, unknown> =>
  data.text === undefined || data.text === null ? { ...data, text } : data;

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

  function serverFor(access: OAuthAccess, session: McpSession = { protocol: "2026" }): Server {
    const server = new Server(options.server, { capabilities: { tools: { listChanged: true } } });
    const lang = langOf(access);
    const say = SAY[lang];
    // The connection's own levels count too (#197): the rights matrix per connected app.
    const through = { scopes: access.scopes, connection: access.grant.id };
    const context: McpToolContext = {
      actor: access.actor,
      scopes: access.scopes,
      may: (tool) => rights.authorize({ account: access.account, tool, through }),
      // AI connections never carry the extra rights of API keys (#349).
      has: () => false,
    };

    /** The instances of a tool this connection may use, with the decision for each; `[]`: none. */
    const usable = async (tool: McpTool) => {
      const out: Array<{ id: string; name: string; offer: Offer }> = [];
      for (const i of tool.instances?.length ? tool.instances : [{ id: "", name: "" }]) {
        const offer = await rights.offer({
          account: access.account,
          tool: i.id ? instancePath(tool.name, i.id) : tool.name,
          through,
        });
        if (offer.decision !== "deny") out.push({ ...i, offer });
      }
      return out;
    };

    server.setRequestHandler("tools/list", async () => {
      const listed: Tool[] = [];
      for (const tool of tools.list()) {
        // A tool of a package with several instances (ADR 0004) is listed with the instances it may use.
        const open = await usable(tool);
        if (!open.length) continue;
        const decision = open.some((o) => o.offer.decision === "confirm") ? "confirm" : "allow";
        const schema = withOpenValues(
          withUsableInstances(tool, open),
          open.map((o) => o.offer),
        );
        const inputSchema =
          // Where the app asks the person itself (#561), there is no confirmation to send back.
          decision === "confirm" && !confirmations.approvals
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
      // A read tool may have an input of this name itself; where reading is asked, that one is not a confirmation.
      if (!tool.inputSchema?.properties?.confirmation && "confirmation" in given) {
        token = typeof given.confirmation === "string" ? given.confirmation : null;
        delete given.confirmation;
      }
      const checked = validatorOf(tool)(given);
      if (!checked.valid) return textResult(say.input(checked.errorMessage ?? "?"), true);
      // The log names the connected app with every call (#293),
      // and the protocol and session it came through (#429), to learn how assistants use sessions.
      const summary = {
        ...tool.summary?.(given),
        app: access.client.name,
        mcp: sessionLabel(session),
      };
      try {
        const result = await confirmations.run<string, McpToolResult>({
          actor: access.actor,
          tool: rightsName,
          through,
          args: given,
          token,
          app: access.client.name,
          summary,
          preview: async () => tool.preview?.(given, context) ?? say.reads,
          run: (trace) => tool.run(given, { ...context, trace }),
          // A change keeps its preview and result in the log (#293); a read keeps neither.
          kind: tool.kind,
          failed: saysFailed,
          ...(tool.kind === "write" && {
            logged: {
              preview: (p: string) => p,
              result: (r: McpToolResult) => (typeof r === "string" ? r : r.text),
            },
          }),
        });
        if (result.status === "denied")
          return textResult(
            result.reason === "token"
              ? say.token
              : result.reason === "person"
                ? say.person
                : say.denied,
            true,
          );
        if (result.status === "waiting")
          return textResult(
            (tool.kind === "read" ? say.waitingRead : say.waiting)(
              result.preview,
              mcpNameOf(tool),
              result.url,
              Math.max(1, Math.round((result.until - Date.now()) / 60_000)),
            ),
          );
        if (result.status === "preview")
          return textResult(
            (tool.kind === "read" ? say.confirmRead : say.confirm)(
              result.preview,
              mcpNameOf(tool),
              result.token,
              CONFIRM_MS / 60_000,
            ),
          );
        const value = result.result;
        if (typeof value === "string") return textResult(value);
        return {
          content: [{ type: "text", text: value.text }],
          ...(value.data ? { structuredContent: structuredOf(value.text, value.data) } : {}),
          // The package says the tool could not do its job: the assistant reads why, marked as an error.
          ...(value.failed ? { isError: true } : {}),
        };
      } catch (error) {
        if (error instanceof Refused && error.code === "blocked") return textResult(say.busy, true);
        // A failure while running is logged already, with its time and steps (#322).
        if (!(error instanceof ToolRunFailed))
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

  // 2026 protocol: one server per request, notices on the listen streams.
  const modern = createMcpHandler((ctx) => serverFor(ctx.authInfo?.extra?.access as OAuthAccess), {
    legacy: "reject",
    onerror: () => undefined,
  });

  // 2025 protocol: sessions of the clients that started with `initialize`, to send them the notice.
  const sessions = new Map<string, LegacySession>();
  const endSession = (id: string) => {
    const session = sessions.get(id);
    if (!session) return;
    sessions.delete(id);
    void session.server.close().catch(() => undefined);
  };
  const sweep = () => {
    const now = Date.now();
    for (const [id, session] of sessions) if (now - session.seen > SESSION_IDLE_MS) endSession(id);
  };
  setInterval(sweep, 60_000).unref();

  tools.onChange(() => {
    modern.notify.toolsChanged();
    for (const session of sessions.values())
      void session.server.sendToolListChanged().catch(() => undefined);
  });

  async function legacy(req: Request, access: OAuthAccess): Promise<Response> {
    const id = req.headers.get("mcp-session-id");
    if (id !== null) {
      const session = sessions.get(id);
      // Unknown, ended, or the session of another connection: the client starts anew (spec: 404).
      if (!session || session.grant !== access.grant.id)
        return Response.json(
          { jsonrpc: "2.0", error: { code: -32001, message: "Session not found" }, id: null },
          { status: 404 },
        );
      session.seen = Date.now();
      const response = await session.transport.handleRequest(req);
      if (req.method === "DELETE") endSession(id);
      return response;
    }
    const body: unknown =
      req.method === "POST"
        ? await req
            .clone()
            .json()
            .catch(() => undefined)
        : undefined;
    if (body !== undefined && isInitializeRequest(body)) {
      sweep();
      if (sessions.size >= MAX_SESSIONS) {
        const oldest = [...sessions.entries()].sort((a, b) => a[1].seen - b[1].seen)[0];
        if (oldest) endSession(oldest[0]);
      }
      const ofGrant = [...sessions.entries()].filter(([, s]) => s.grant === access.grant.id);
      if (ofGrant.length >= MAX_SESSIONS_PER_CONNECTION) {
        const oldest = ofGrant.sort((a, b) => a[1].seen - b[1].seen)[0];
        if (oldest) endSession(oldest[0]);
      }
      const session: McpSession = { protocol: "2025" };
      const server = serverFor(access, session);
      const transport: WebStandardStreamableHTTPServerTransport =
        new WebStandardStreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          enableJsonResponse: true,
          onsessioninitialized: (sessionId) => {
            session.id = sessionId;
            sessions.set(sessionId, {
              server,
              transport,
              grant: access.grant.id,
              seen: Date.now(),
            });
          },
          onsessionclosed: (sessionId) => {
            sessions.delete(sessionId);
          },
        });
      await server.connect(transport);
      return transport.handleRequest(req, { parsedBody: body });
    }
    // Without a session: answered on its own, as before (#191).
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
    await serverFor(access, { protocol: "2025" }).connect(transport);
    return transport.handleRequest(req, body === undefined ? {} : { parsedBody: body });
  }

  return async (req) => {
    if (new URL(req.url).pathname !== path) return null;
    const access = await authenticate(req);
    if (!access) return unauthorized(oauth, bearerOf(req) !== null);
    // Writing includes reading (see `defaultScopeCap`).
    if (!access.scopes.some((s) => s === "mcp:read" || s === "mcp:write"))
      return insufficientScope(oauth, ["mcp:read"]);
    if (await isLegacyRequest(req)) return legacy(req, access);
    return modern.fetch(req, {
      authInfo: {
        token: bearerOf(req) ?? "",
        clientId: access.grant.clientId ?? "",
        scopes: access.scopes,
        extra: { access },
      },
    });
  };
}

/** The protocol revision a call came through and, for a 2025 session, its id once it is known (#429). */
interface McpSession {
  readonly protocol: "2025" | "2026";
  id?: string;
}

/**
 * How the log names the session of a call (#429): `2026` (no sessions), `2025` (a 2025 call without a session), or
 * `2025 a1b2c3d4`: the first 8 hex digits of the SHA-256 of the session id, so the line tells sessions apart
 * without keeping the id, which a client could send again.
 */
export const sessionLabel = (session: McpSession): string =>
  session.id
    ? `${session.protocol} ${createHash("sha256").update(session.id).digest("hex").slice(0, 8)}`
    : session.protocol;

/** A 2025-protocol session: its server, its transport, the OAuth connection it belongs to, its last request. */
interface LegacySession {
  readonly server: Server;
  readonly transport: WebStandardStreamableHTTPServerTransport;
  readonly grant: string;
  seen: number;
}

/** A session without a request for this long ends; the client starts a new one (#283). */
export const SESSION_IDLE_MS = 30 * 60_000;
const MAX_SESSIONS = 500;
const MAX_SESSIONS_PER_CONNECTION = 8;

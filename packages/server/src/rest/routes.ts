import { type JsonSchemaValidator } from "@modelcontextprotocol/server";
import { AjvJsonSchemaValidator } from "@modelcontextprotocol/server/validators/ajv";
import { type Actor, isAdmin } from "../accounts/accounts.js";
import type { Handler, RequestInfo } from "../http/node.js";
import { type ApiKeys, apiKeyRefusal } from "../api-keys/api-keys.js";
import { bearerOf } from "../oauth/http.js";
import type { OAuthServer } from "../oauth/server.js";
import { sessionOf } from "../pages/routes.js";
import type { Sessions } from "../signin/sessions.js";
import type { AuditLog } from "../log/audit.js";
import {
  type McpTool,
  type McpToolResult,
  type McpTools,
  type ObjectSchema,
  saysFailed,
} from "../mcp/tools.js";
import {
  type Confirmations,
  type ToolStep,
  TOOL_STEPS_MAX,
  ToolRunFailed,
} from "../rights/confirm.js";
import { type Rights, type Through, hasExtra } from "../rights/rights.js";
import type { Account } from "../store/types.js";
import {
  type Lang,
  inputOf,
  openApiDocument,
  restOperations,
  restText,
  type RestOperation,
  type RestViewer,
} from "./openapi.js";

/**
 * Serves `McpTools` as a REST API (ADR 0005), next to MCP and with the same rights, confirmation and log:
 *
 * - `GET  {prefix}/openapi.json` the OpenAPI description, only with what the caller may use. An admin in the
 *   browser may add `?as=<account id>` or `?as=connection:<id>` to see it as that person (with an API key) or that
 *   approved AI assistant sees it; `GET {prefix}/viewers` lists whom.
 * - With the header `View-As` (same values) an admin in the browser calls a read tool as the other would: their
 *   rights decide, the call runs for the admin and the log names the view. Changes run only as oneself (403).
 * - `GET  {prefix}/<tool path>` a read tool, its input as query parameters. Where reading is asked (#592), it answers
 *   202 with a confirmation first, as a write tool does.
 * - `POST {prefix}/<tool path>` a write tool, its input as JSON. At the level `confirm` the first call answers 202
 *   with a preview and a confirmation, the same call with the header `Confirmation` carries it out. With `Approvals`
 *   (#561) an API key or a connection gets no confirmation: the app asks the person, the call waits for the answer.
 *
 * A tool the caller may not use answers 404, as one that does not exist: it is not in their description either.
 * Who calls is up to the app (`authenticate`): an API key, an OAuth access token, or the session of the browser.
 * For the browser, a call that changes something must come from the page of this server (header `Origin`).
 */
export interface RestCaller {
  account: Account;
  actor: Actor;
  /** null: the person in the browser; else the cap of the API key or the connection. */
  through: Through | null;
  /** For the log: which app or key called (the name of the AI assistant, "API key …"). */
  app?: string;
}

export interface RestRoutesOptions {
  tools: McpTools;
  rights: Rights;
  confirmations: Confirmations;
  log: AuditLog;
  /** Who calls; a `Response` is sent as it is (a refused API key). */
  authenticate: (request: Request, info: RequestInfo) => Promise<RestCaller | Response | null>;
  /** For "view as": the account of another person. */
  account: (id: string) => Promise<Account | null>;
  /** For "view as": every approved AI assistant (OAuth connection) and every person, for an admin. */
  viewers?: (actor: Actor) => Promise<{
    people: ReadonlyArray<{ id: string; name: string }>;
    assistants: ReadonlyArray<{
      id: string;
      app: string;
      accountId: string;
      scopes: readonly string[];
    }>;
  }>;
  info: { title: string; version: string; description?: string };
  /** Default `/rest/v1`. */
  prefix?: string;
  /**
   * Offer write tools too (`POST`, with preview and confirmation). Default false: the REST API only reads, write
   * tools are neither described nor callable.
   */
  writes?: boolean;
  /** The public address of the server (`https://home.example.org`), for the description and the origin check. */
  publicUrl?: string;
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...headers,
    },
  });

/** The answer of a tool as the REST API gives it. */
const bodyOf = (value: McpToolResult) =>
  typeof value === "string"
    ? { text: value }
    : {
        text: value.text,
        ...(value.data ? { data: value.data } : {}),
        ...(value.failed ? { failed: true } : {}),
      };

const langOf = (request: Request, account: Account | null): Lang => {
  const asked = new URL(request.url).searchParams.get("lang");
  if (asked === "de" || asked === "en") return asked;
  const header = request.headers.get("accept-language");
  if (header) return header.trim().toLowerCase().startsWith("de") ? "de" : "en";
  return account?.locale?.startsWith("de") ? "de" : "en";
};

/** A query value as the schema wants it: numbers, booleans, lists, JSON for objects. */
function fromQuery(params: URLSearchParams, schema: ObjectSchema): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const props = schema.properties ?? {};
  for (const name of new Set(params.keys())) {
    if (name === "lang") continue;
    const values = params.getAll(name);
    const s = props[name] as Record<string, unknown> | undefined;
    const one = (value: string, type: unknown): unknown => {
      if (type === "integer" || type === "number") {
        const n = Number(value);
        return value.trim() !== "" && Number.isFinite(n) ? n : value;
      }
      if (type === "boolean") return value === "true" ? true : value === "false" ? false : value;
      if (type === "object" || type === "array") {
        try {
          return JSON.parse(value) as unknown;
        } catch {
          return value;
        }
      }
      return value;
    };
    if (s?.type === "array") {
      const items = (s.items as Record<string, unknown> | undefined)?.type;
      out[name] =
        values.length === 1 && values[0]!.trim().startsWith("[")
          ? one(values[0]!, "array")
          : values.map((v) => one(v, items));
    } else out[name] = one(values.at(-1)!, s?.type);
  }
  return out;
}

export function restRoutes(options: RestRoutesOptions): Handler {
  const { tools, rights, confirmations, log } = options;
  let prefix = options.prefix ?? "/rest/v1";
  while (prefix.endsWith("/")) prefix = prefix.slice(0, -1);
  const writes = options.writes === true;
  const ajv = new AjvJsonSchemaValidator();
  const validators = new WeakMap<McpTool, JsonSchemaValidator<unknown>>();
  const validatorOf = (tool: McpTool) => {
    let v = validators.get(tool);
    if (!v) {
      v = ajv.getValidator(inputOf(tool));
      validators.set(tool, v);
    }
    return v;
  };

  /**
   * Whose view: `<account id>` (a person with an API key that may write) or `connection:<id>` (an approved AI
   * assistant, its scopes and own levels as over MCP). Only an admin in the browser may look through other eyes.
   */
  const viewerOf = async (
    caller: RestCaller,
    as: string | null,
  ): Promise<{ viewer: RestViewer; label: string | null } | null> => {
    const own = { viewer: { account: caller.account, through: caller.through }, label: null };
    if (as === null || as === "") return own;
    if (caller.through !== null || !isAdmin(caller.actor)) return null;
    if (as.startsWith("connection:")) {
      const id = as.slice("connection:".length);
      const found = (await options.viewers?.(caller.actor))?.assistants.find((a) => a.id === id);
      const account = found ? await options.account(found.accountId) : null;
      if (!found || !account) return null;
      return {
        viewer: { account, through: { scopes: found.scopes, connection: found.id } },
        label: `${found.app} (${account.name})`,
      };
    }
    const other = await options.account(as);
    if (!other) return null;
    return { viewer: { account: other, through: { scopes: [], cap: "write" } }, label: other.name };
  };

  const describe = async (request: Request, caller: RestCaller, lang: Lang) => {
    const url = new URL(request.url);
    const seen = await viewerOf(caller, url.searchParams.get("as"));
    if (!seen) return json({ error: restText(lang).notFound, code: "not-found" }, 404);
    const operations = await restOperations(tools, rights, seen.viewer, undefined, writes);
    const base = options.publicUrl ? new URL(options.publicUrl).origin : url.origin;
    return json(
      openApiDocument({
        operations,
        lang,
        info: options.info,
        serverUrl: `${base}${prefix}`,
        groups: rights.groups(),
        asks: confirmations.approvals !== undefined && seen.viewer.through !== null,
      }),
    );
  };

  /** A read tool as another sees it: their rights decide, it runs for the admin and is logged as theirs. */
  const callAs = async (
    request: Request,
    caller: RestCaller,
    viewer: RestViewer,
    op: RestOperation,
    label: string,
    lang: Lang,
  ): Promise<Response> => {
    const say = restText(lang);
    const given = fromQuery(new URL(request.url).searchParams, inputOf(op.tool));
    const checked = validatorOf(op.tool)(given);
    if (!checked.valid)
      return json({ error: say.input, code: "input", problem: checked.errorMessage ?? "?" }, 400);
    const args = op.instance ? { ...given, instance: op.instance.id } : given;
    const summary = { ...op.tool.summary?.(args), api: "rest", viewedAs: label };
    // Time and steps of the run (#322), as for every other call; the request log keeps what it is set to (#338).
    const steps: ToolStep[] = [];
    const started = Date.now();
    const trace = (step: ToolStep) => {
      if (steps.length < TOOL_STEPS_MAX) steps.push(step);
    };
    const entry = (result: "ok" | "failed", extra: Record<string, unknown>, answer?: unknown) =>
      confirmations.note(
        caller.actor,
        op.rightsName,
        result,
        { ...summary, ms: Date.now() - started, ...extra },
        { kind: "read", steps, input: args, ...(answer !== undefined ? { answer } : {}) },
      );
    try {
      // Tools that ask other tools (CustosHome ADR 0003) ask them with the rights of the one looked through.
      const may = (tool: string) => rights.authorize({ ...viewer, tool });
      const value = await op.tool.run(args, { actor: caller.actor, scopes: [], trace, may });
      await entry(saysFailed(value) ? "failed" : "ok", {}, value);
      return json(bodyOf(value));
    } catch (error) {
      await entry("failed", { error: error instanceof Error ? error.name : "error" });
      return json({ error: say.failed, code: "failed" }, 500);
    }
  };

  const call = async (
    request: Request,
    caller: RestCaller,
    op: RestOperation,
    lang: Lang,
  ): Promise<Response> => {
    const say = restText(lang);
    let given: Record<string, unknown>;
    if (op.method === "get") given = fromQuery(new URL(request.url).searchParams, inputOf(op.tool));
    else {
      const text = await request.text();
      let body: unknown = {};
      if (text.trim() !== "") {
        try {
          body = JSON.parse(text) as unknown;
        } catch {
          return json({ error: say.input, code: "input", problem: "JSON" }, 400);
        }
      }
      if (!body || typeof body !== "object" || Array.isArray(body))
        return json({ error: say.input, code: "input", problem: "object" }, 400);
      given = { ...(body as Record<string, unknown>) };
    }
    const checked = validatorOf(op.tool)(given);
    if (!checked.valid)
      return json({ error: say.input, code: "input", problem: checked.errorMessage ?? "?" }, 400);
    const args = op.instance ? { ...given, instance: op.instance.id } : given;
    const token = request.headers.get("confirmation");
    const summary = {
      ...op.tool.summary?.(args),
      ...(caller.app ? { app: caller.app } : {}),
      api: "rest",
    };
    const context = {
      actor: caller.actor,
      scopes: caller.through?.scopes ?? [],
      may: (tool: string) =>
        rights.authorize({ account: caller.account, tool, through: caller.through }),
      has: (extra: string) => hasExtra(caller.through, extra),
    };
    try {
      const result = await confirmations.run<string, McpToolResult>({
        actor: caller.actor,
        tool: op.rightsName,
        through: caller.through,
        args,
        token,
        ...(caller.app ? { app: caller.app } : {}),
        summary,
        preview: async () => op.tool.preview?.(args, context) ?? say.reads,
        run: (trace) => op.tool.run(args, { ...context, trace }),
        kind: op.tool.kind,
        failed: saysFailed,
        ...(op.tool.kind === "write" && {
          logged: {
            preview: (p: string) => p,
            result: (r: McpToolResult) => (typeof r === "string" ? r : r.text),
          },
        }),
      });
      if (result.status === "denied")
        return result.reason === "token"
          ? json({ error: say.token, code: "confirmation" }, 409)
          : result.reason === "person"
            ? json({ error: say.person, code: "person" }, 403)
            : op.only
              ? json({ error: say.notAllowed, code: "not-allowed" }, 403)
              : json({ error: say.notFound, code: "not-found" }, 404);
      if (result.status === "preview")
        return json(
          {
            status: "preview",
            preview: result.preview,
            confirmation: result.token,
            expiresAt: result.expiresAt,
          },
          202,
        );
      // The app asks the person itself (#561): the same call again goes on waiting.
      if (result.status === "waiting")
        return json(
          { status: "waiting", preview: result.preview, url: result.url, expiresAt: result.until },
          202,
        );
      return json(bodyOf(result.result));
    } catch (error) {
      // A failure while running is logged already, with its time and steps (#322).
      if (!(error instanceof ToolRunFailed))
        await log.record({
          actor: caller.account.id,
          via: caller.actor.via,
          viaId: caller.actor.viaId,
          action: "tool.call",
          target: op.rightsName,
          result: "failed",
          details: { ...summary, error: error instanceof Error ? error.name : "error" },
        });
      return json({ error: say.failed, code: "failed" }, 500);
    }
  };

  return async (request, info) => {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path !== prefix && !path.startsWith(`${prefix}/`)) return null;
    const method = request.method.toUpperCase();
    const known = await options.authenticate(request, info);
    if (known instanceof Response) return known;
    const lang = langOf(request, known?.account ?? null);
    if (!known)
      return json({ error: restText(lang).signIn, code: "signed-out" }, 401, {
        "www-authenticate": "Bearer",
      });
    // The browser's session: what changes something must come from this server's page.
    if (known.through === null && method !== "GET" && method !== "HEAD") {
      const sent = request.headers.get("origin");
      const own = [url.origin, ...(options.publicUrl ? [new URL(options.publicUrl).origin] : [])];
      if (sent !== null && !own.includes(sent))
        return json({ error: "other-origin", code: "other-origin" }, 403);
    }
    const rest = path.slice(prefix.length) || "/";
    if (rest === "/viewers") {
      if (known.through !== null || !isAdmin(known.actor) || !options.viewers)
        return json({ error: restText(lang).notFound, code: "not-found" }, 404);
      const { people, assistants } = await options.viewers(known.actor);
      const names = new Map(people.map((p) => [p.id, p.name]));
      return json({
        people: people.map((p) => ({ id: p.id, name: p.name })),
        assistants: assistants.map((a) => ({
          id: `connection:${a.id}`,
          app: a.app,
          person: names.get(a.accountId) ?? null,
        })),
      });
    }
    if (rest === "/openapi.json") {
      if (method !== "GET") return json({ error: "method", code: "method" }, 405, { allow: "GET" });
      return describe(request, known, lang);
    }
    let wanted: string;
    try {
      wanted = decodeURIComponent(rest);
    } catch {
      return json({ error: restText(lang).notFound, code: "not-found" }, 404);
    }
    const seen = await viewerOf(known, request.headers.get("view-as"));
    if (!seen) return json({ error: restText(lang).notFound, code: "not-found" }, 404);
    const [op] = await restOperations(tools, rights, seen.viewer, wanted, writes);
    if (!op) return json({ error: restText(lang).notFound, code: "not-found" }, 404);
    if (method !== op.method.toUpperCase())
      return json({ error: "method", code: "method" }, 405, { allow: op.method.toUpperCase() });
    if (seen.label !== null) {
      // Through other eyes only reading; a change runs only as oneself.
      if (op.method !== "get")
        return json({ error: restText(lang).viewOnly, code: "view-only" }, 403);
      return callAs(request, known, seen.viewer, op, seen.label, lang);
    }
    return call(request, known, op, lang);
  };
}

/**
 * The usual callers of the REST API, tried in this order: an API key (`Bearer bas_key_…`, a refused one answers
 * 401 with the reason), the access token of an approved AI assistant (its scopes and the connection's own levels
 * apply, as over MCP), the session of the browser.
 */
export function restCallers(sources: {
  apiKeys?: ApiKeys;
  oauth?: OAuthServer;
  sessions?: Sessions;
}): RestRoutesOptions["authenticate"] {
  return async (request, info) => {
    if (sources.apiKeys) {
      const access = await sources.apiKeys.access(request);
      if (access?.ok)
        return {
          account: access.account,
          actor: access.actor,
          through: access.through,
          app: `API key ${access.key.name}`,
        };
      if (access) {
        const de = (request.headers.get("accept-language") ?? "").toLowerCase().startsWith("de");
        return apiKeyRefusal(access, de ? "de" : "en");
      }
    }
    const bearer = bearerOf(request);
    if (bearer !== null) {
      const access = sources.oauth ? await sources.oauth.authenticate(bearer) : null;
      return access
        ? {
            account: access.account,
            actor: access.actor,
            through: { scopes: access.scopes, connection: access.grant.id },
            app: access.client.name,
          }
        : null;
    }
    if (sources.sessions) {
      const me = await sessionOf(sources.sessions, request, info);
      if (me) return { account: me.account, actor: me.actor, through: null };
    }
    return null;
  };
}

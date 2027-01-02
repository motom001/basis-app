import type { Account } from "../store/types.js";
import type { Decision, GroupInfo, Offer, Rights, Through } from "../rights/rights.js";
import {
  instancePath,
  type McpTool,
  mcpNameOf,
  type McpTools,
  type ObjectSchema,
  withOpenValues,
} from "../mcp/tools.js";

/**
 * The tools of `McpTools` as a REST API with an OpenAPI 3.1 description (ADR 0005). Each tool is one operation, each
 * instance of a package (ADR 0004) one path of its own: `docker.containers.list` → `GET /docker/containers/list`,
 * `wallbox.@garage.charge` → `POST /wallbox/@garage/charge`. Read tools are `GET` with their input as query
 * parameters, write tools `POST` with a JSON body.
 *
 * The description is made for one caller: it holds only the operations `Rights.authorize` does not deny them, the
 * same check MCP uses for its tool list. What someone may not read is not in it at all.
 */

export type Lang = "en" | "de";

/** One operation a caller may use. */
export interface RestOperation {
  tool: McpTool;
  /** The instance of the path; null for a tool without instances. */
  instance: { id: string; name: string } | null;
  /** The name in `Rights` and the log: `docker.containers.list`, `wallbox.@garage.charge`. */
  rightsName: string;
  /** Below the prefix: `/docker/containers/list`. */
  path: string;
  method: "get" | "post";
  /** `confirm`: the first call answers with a preview, the change needs the confirmation. */
  decision: Exclude<Decision, "deny">;
  /** Set where the caller may use the tool only with some values of an input (ADR 0006). */
  only?: NonNullable<Offer["only"]>;
}

/** Who the operations are for: a person in the browser (`through` null), with an API key or a connection. */
export interface RestViewer {
  account: Account;
  through: Through | null;
}

export const restPathOf = (rightsName: string): string => `/${rightsName.split(".").join("/")}`;

/** The input of an operation: the tool's schema, without `instance` (the path names it). */
export function inputOf(tool: McpTool): ObjectSchema {
  const schema: ObjectSchema = tool.inputSchema ?? { type: "object", properties: {} };
  if (!tool.instances?.length) return schema;
  const { instance: _left, ...properties } = schema.properties ?? {};
  const required = (schema.required ?? []).filter((r) => r !== "instance");
  const { required: _all, ...rest } = schema;
  return { ...rest, properties, ...(required.length ? { required } : {}) };
}

/** Every operation the viewer may use, in the order of the tools, instances in their order. */
export async function restOperations(
  tools: McpTools,
  rights: Rights,
  viewer: RestViewer,
  /** Only the operation of this path (one call), instead of all. */
  only?: string,
  /** Write tools too; without it only read tools are offered. */
  writes = false,
): Promise<RestOperation[]> {
  const out: RestOperation[] = [];
  for (const tool of tools.list()) {
    if (tool.kind === "write" && !writes) continue;
    const instances = tool.instances?.length ? tool.instances : [null];
    for (const instance of instances) {
      const rightsName = instance ? instancePath(tool.name, instance.id) : tool.name;
      if (only !== undefined && restPathOf(rightsName) !== only) continue;
      let offer: Offer;
      try {
        offer = await rights.offer({
          account: viewer.account,
          tool: rightsName,
          through: viewer.through,
        });
      } catch {
        continue;
      }
      if (offer.decision === "deny") continue;
      out.push({
        tool,
        instance,
        rightsName,
        path: restPathOf(rightsName),
        method: tool.kind === "read" ? "get" : "post",
        decision: offer.decision,
        ...(offer.only ? { only: offer.only } : {}),
      });
    }
  }
  return out;
}

const SAY = {
  en: {
    description:
      "Every tool you may use, as a REST API. Read tools answer GET, tools that change something POST. What you may not read is not listed.",
    security:
      "An API key from My account (`bas_key_…`) or the access token of an approved AI assistant.",
    result:
      "Done. `text` says what happened; `data` holds the same as structured values, where the tool gives them.",
    preview:
      "Nothing has changed yet: the preview of the change. Send the same request again with the header `Confirmation` to carry it out.",
    confirmNote:
      "Changes something only after confirmation: the first call answers 202 with a preview and a confirmation; the same call with the header `Confirmation` carries it out. The confirmation works once, for 5 minutes.",
    reads: "Only reads, changes nothing.",
    confirmReadNote:
      "Reads only after confirmation: the first call answers 202 with a confirmation; the same call with the header `Confirmation` reads. The confirmation works once, for 5 minutes.",
    waiting:
      "Nothing has happened yet: the app asks the person, who has not answered. `preview` is what they see, `url` where they answer. Send the same request again to go on waiting, until `expiresAt`.",
    askNote:
      "Changes something only after the person agreed: the app asks them itself and holds the call for up to 40 seconds. 200 once they agreed, 403 when they said no, 202 while they have not answered; then send the same request again.",
    askReadNote:
      "Reads only after the person agreed: the app asks them itself and holds the call for up to 40 seconds. 200 once they agreed, 403 when they said no, 202 while they have not answered; then send the same request again.",
    confirmHeader: "The confirmation from the preview (202), once the person agreed to it.",
    input: "The input does not fit the schema.",
    signIn: "Not signed in, or the key is not valid.",
    notFound: "No such tool, or you may not use it.",
    notAllowed: "You may use this tool, but not for this.",
    token: "The confirmation does not fit, ran out or was used already.",
    person: "The person said no. Nothing has changed.",
    failed: "The tool failed; the error is in the log of the app.",
    saysFailed: "Only there when the tool could not do its job; the text says why.",
    instance: (name: string) => `Connection: ${name}.`,
    viewOnly: "Through someone else's eyes you can only read; a change runs only as yourself.",
  },
  de: {
    description:
      "Jedes Werkzeug, das du verwenden darfst, als REST-API. Lesende Werkzeuge antworten auf GET, ändernde auf POST. Was du nicht lesen darfst, steht nicht darin.",
    security:
      "Ein API-Schlüssel aus „Mein Konto“ (`bas_key_…`) oder das Zugangstoken eines zugelassenen KI-Assistenten.",
    result:
      "Erledigt. `text` sagt, was geschehen ist; `data` enthält dasselbe als strukturierte Werte, wo das Werkzeug sie liefert.",
    preview:
      "Noch ist nichts geändert: die Vorschau der Änderung. Schick dieselbe Anfrage noch einmal mit dem Header `Confirmation`, um sie auszuführen.",
    confirmNote:
      "Ändert erst nach Bestätigung: Der erste Aufruf antwortet mit 202, einer Vorschau und einer Bestätigung; derselbe Aufruf mit dem Header `Confirmation` führt ihn aus. Die Bestätigung gilt einmal, 5 Minuten lang.",
    reads: "Liest nur, ändert nichts.",
    confirmReadNote:
      "Liest erst nach Bestätigung: Der erste Aufruf antwortet 202 mit einer Bestätigung; derselbe Aufruf mit dem Header `Confirmation` liest. Die Bestätigung gilt einmal, 5 Minuten lang.",
    waiting:
      "Noch ist nichts geschehen: Die App fragt die Person, und sie hat noch nicht geantwortet. `preview` ist, was sie sieht, `url`, wo sie antwortet. Schick dieselbe Anfrage noch einmal, um weiter zu warten, bis `expiresAt`.",
    askNote:
      "Ändert erst, wenn die Person zugestimmt hat: Die App fragt sie selbst und hält den Aufruf bis zu 40 Sekunden an. 200, sobald sie zugestimmt hat, 403 nach einem Nein, 202, solange sie nicht geantwortet hat; dann dieselbe Anfrage noch einmal schicken.",
    askReadNote:
      "Liest erst, wenn die Person zugestimmt hat: Die App fragt sie selbst und hält den Aufruf bis zu 40 Sekunden an. 200, sobald sie zugestimmt hat, 403 nach einem Nein, 202, solange sie nicht geantwortet hat; dann dieselbe Anfrage noch einmal schicken.",
    confirmHeader: "Die Bestätigung aus der Vorschau (202), wenn die Person ihr zugestimmt hat.",
    input: "Die Eingabe passt nicht zum Schema.",
    signIn: "Nicht angemeldet, oder der Schlüssel gilt nicht.",
    notFound: "Dieses Werkzeug gibt es nicht, oder du darfst es nicht verwenden.",
    notAllowed: "Du darfst dieses Werkzeug verwenden, aber nicht hierfür.",
    token: "Die Bestätigung passt nicht, ist abgelaufen oder wurde schon benutzt.",
    person: "Die Person hat abgelehnt. Nichts ist geändert.",
    failed: "Das Werkzeug ist fehlgeschlagen; der Fehler steht im Protokoll der App.",
    saysFailed:
      "Nur da, wenn das Werkzeug seine Aufgabe nicht erledigen konnte; der Text sagt, warum.",
    instance: (name: string) => `Verbindung: ${name}.`,
    viewOnly:
      "In der Sicht eines anderen kannst du nur lesen; Änderungen laufen nur als du selbst.",
  },
} as const;

export const restText = (lang: Lang) => SAY[lang];

/** A query parameter carries a scalar or a list of scalars; anything else is sent as JSON text. */
const scalar = (schema: Record<string, unknown>) =>
  ["string", "number", "integer", "boolean"].includes(String(schema.type));

function parametersOf(input: ObjectSchema): object[] {
  const required = new Set(input.required ?? []);
  return Object.entries(input.properties ?? {}).map(([name, raw]) => {
    const schema = raw as Record<string, unknown>;
    const items = schema.items as Record<string, unknown> | undefined;
    const base = {
      name,
      in: "query",
      required: required.has(name),
      ...(typeof schema.description === "string" ? { description: schema.description } : {}),
    };
    if (scalar(schema)) return { ...base, schema };
    if (schema.type === "array" && items && scalar(items))
      return { ...base, schema, style: "form", explode: true };
    return { ...base, content: { "application/json": { schema } } };
  });
}

/** Group titles of the systems (`docker` → "Docker"), for the tags. */
function tagsOf(operations: readonly RestOperation[], groups: readonly GroupInfo[], lang: Lang) {
  const titles = new Map(groups.map((g) => [g.name, g.title[lang]]));
  const seen = new Set<string>();
  const tags: { name: string; description?: string }[] = [];
  for (const op of operations) {
    const system = op.rightsName.split(".")[0]!;
    if (seen.has(system)) continue;
    seen.add(system);
    const title = titles.get(system);
    tags.push({ name: system, ...(title && title !== system ? { description: title } : {}) });
  }
  return tags;
}

/** The OpenAPI 3.1 document of these operations. */
export function openApiDocument(input: {
  operations: readonly RestOperation[];
  lang: Lang;
  /** Title and version of the app. */
  info: { title: string; version: string; description?: string };
  /** The absolute address of the prefix: `https://home.example.org/rest/v1`. */
  serverUrl: string;
  groups?: readonly GroupInfo[];
  /** The app asks the person itself (`Approvals`): the caller gets no confirmation to send back. */
  asks?: boolean;
}): Record<string, unknown> {
  const { operations, lang } = input;
  const say = SAY[lang];
  const paths: Record<string, Record<string, unknown>> = {};
  for (const op of operations) {
    const schema = withOpenValues(inputOf(op.tool), [op]);
    const asked = op.decision === "confirm" && input.asks === true;
    const confirm = op.decision === "confirm" && !asked;
    const reads = op.tool.kind === "read";
    const description = [
      (lang === "de" ? op.tool.descriptionDe : undefined) ?? op.tool.description,
      ...(op.instance ? [say.instance(op.instance.name)] : []),
      ...(confirm ? [reads ? say.confirmReadNote : say.confirmNote] : []),
      ...(asked ? [reads ? say.askReadNote : say.askNote] : []),
    ].join("\n\n");
    const responses: Record<string, unknown> = {
      "200": {
        description: say.result,
        content: { "application/json": { schema: { $ref: "#/components/schemas/Result" } } },
      },
      ...(confirm
        ? {
            "202": {
              description: say.preview,
              content: { "application/json": { schema: { $ref: "#/components/schemas/Preview" } } },
            },
            "409": { $ref: "#/components/responses/Confirmation" },
          }
        : {}),
      ...(asked
        ? {
            "202": {
              description: say.waiting,
              content: { "application/json": { schema: { $ref: "#/components/schemas/Waiting" } } },
            },
          }
        : {}),
      "400": { $ref: "#/components/responses/Input" },
      "401": { $ref: "#/components/responses/SignIn" },
      ...(asked
        ? { "403": { $ref: "#/components/responses/Person" } }
        : op.only
          ? { "403": { $ref: "#/components/responses/NotAllowed" } }
          : {}),
      "404": { $ref: "#/components/responses/NotFound" },
      "500": { $ref: "#/components/responses/Failed" },
    };
    const parameters = [
      ...(op.method === "get" ? parametersOf(schema) : []),
      ...(confirm
        ? [
            {
              name: "Confirmation",
              in: "header",
              required: false,
              description: say.confirmHeader,
              schema: { type: "string" },
            },
          ]
        : []),
    ];
    const hasBody = op.method === "post" && Object.keys(schema.properties ?? {}).length > 0;
    paths[op.path] = {
      [op.method]: {
        operationId: op.instance ? `${mcpNameOf(op.tool)}__${op.instance.id}` : mcpNameOf(op.tool),
        summary: op.tool.title[lang],
        description,
        tags: [op.rightsName.split(".")[0]],
        ...(parameters.length ? { parameters } : {}),
        ...(hasBody
          ? { requestBody: { required: true, content: { "application/json": { schema } } } }
          : {}),
        responses,
        "x-tool": op.tool.name,
        "x-rights": op.rightsName,
        "x-decision": op.decision,
        ...(op.instance ? { "x-instance": op.instance } : {}),
      },
    };
  }
  const error = (description: string) => ({
    description,
    content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
  });
  return {
    openapi: "3.1.0",
    info: {
      title: input.info.title,
      version: input.info.version,
      description: input.info.description ?? say.description,
    },
    servers: [{ url: input.serverUrl }],
    security: [{ bearer: [] }],
    tags: tagsOf(operations, input.groups ?? [], lang),
    paths,
    components: {
      securitySchemes: { bearer: { type: "http", scheme: "bearer", description: say.security } },
      schemas: {
        Result: {
          type: "object",
          properties: {
            text: { type: "string" },
            data: { type: "object" },
            failed: { const: true, description: say.saysFailed },
          },
          required: ["text"],
        },
        Preview: {
          type: "object",
          properties: {
            status: { const: "preview" },
            preview: { type: "string" },
            confirmation: { type: "string" },
            expiresAt: { type: "integer", description: "Milliseconds since 1970." },
          },
          required: ["status", "preview", "confirmation", "expiresAt"],
        },
        Waiting: {
          type: "object",
          properties: {
            status: { const: "waiting" },
            preview: { type: "string" },
            url: { type: "string" },
            expiresAt: { type: "integer", description: "Milliseconds since 1970." },
          },
          required: ["status", "preview", "url", "expiresAt"],
        },
        Error: {
          type: "object",
          properties: { error: { type: "string" }, code: { type: "string" } },
          required: ["error", "code"],
        },
      },
      responses: {
        Input: error(say.input),
        SignIn: error(say.signIn),
        NotAllowed: error(say.notAllowed),
        Person: error(say.person),
        NotFound: error(say.notFound),
        Confirmation: error(say.token),
        Failed: error(say.failed),
      },
    },
  };
}

import { useCallback, useEffect, useMemo, useState } from "react";
import { browserFetch } from "../web/fetch.js";

/**
 * The tools of the app as the area "Tools" shows them (ADR 0005 of basis-app): read from the OpenAPI description
 * `restRoutes` of `@basis-app/server` serves, so the Workbench shows exactly what the REST API offers the person.
 * No React components here, only the description turned into a list, and the hook that loads it.
 */

/** One field of the input: a query parameter of a read tool or a property of the body of a write tool. */
export interface ToolField {
  readonly name: string;
  readonly schema: JsonSchema;
  readonly required: boolean;
  readonly description?: string;
}

export type JsonSchema = Record<string, unknown> & {
  type?: string;
  enum?: readonly unknown[];
  description?: string;
};

/** One operation of the description: a tool, for one connection if its package has several. */
export interface ToolOperation {
  /** The name in the rights and the log, and the entry of the area: `docker.containers.list`, `wallbox.@garage.charge`. */
  readonly id: string;
  /** The tool's own name, without the connection. */
  readonly tool: string;
  readonly system: string;
  readonly systemTitle: string;
  readonly path: string;
  readonly method: "get" | "post";
  readonly title: string;
  readonly description: string;
  /** `allow` runs at once; `confirm` only after a preview was confirmed, reading too where that is asked. */
  readonly decision: "allow" | "confirm";
  readonly instance: { readonly id: string; readonly name: string } | null;
  readonly fields: readonly ToolField[];
}

export interface OpenApiDocument {
  readonly info?: { readonly title?: string; readonly version?: string };
  readonly servers?: readonly { readonly url: string }[];
  readonly tags?: readonly { readonly name: string; readonly description?: string }[];
  readonly paths?: Record<string, Record<string, Record<string, unknown>>>;
}

const fieldsOf = (op: Record<string, unknown>, method: string): ToolField[] => {
  if (method === "get") {
    const params = (op.parameters ?? []) as Array<Record<string, unknown>>;
    return params
      .filter((p) => p.in === "query")
      .map((p) => {
        const content = p.content as Record<string, { schema?: JsonSchema }> | undefined;
        const schema = (p.schema as JsonSchema | undefined) ??
          content?.["application/json"]?.schema ?? { type: "object" };
        return {
          name: String(p.name),
          schema,
          required: p.required === true,
          ...(typeof p.description === "string" ? { description: p.description } : {}),
        };
      });
  }
  const body = (op.requestBody as Record<string, unknown> | undefined)?.content as
    Record<string, { schema?: JsonSchema }> | undefined;
  const schema = body?.["application/json"]?.schema;
  const required = new Set((schema?.required as string[] | undefined) ?? []);
  return Object.entries((schema?.properties ?? {}) as Record<string, JsonSchema>).map(
    ([name, s]) => ({
      name,
      schema: s,
      required: required.has(name),
      ...(typeof s.description === "string" ? { description: s.description } : {}),
    }),
  );
};

/** The operations of a description, sorted by system, then by title. */
export function operationsOf(doc: OpenApiDocument): ToolOperation[] {
  const titles = new Map((doc.tags ?? []).map((t) => [t.name, t.description ?? t.name]));
  const out: ToolOperation[] = [];
  for (const [path, methods] of Object.entries(doc.paths ?? {}))
    for (const method of ["get", "post"] as const) {
      const op = methods[method];
      if (!op) continue;
      const id = String(op["x-rights"] ?? path.slice(1).split("/").join("."));
      const system = id.split(".")[0]!;
      const instance = (op["x-instance"] as ToolOperation["instance"] | undefined) ?? null;
      out.push({
        id,
        tool: String(op["x-tool"] ?? id),
        system,
        systemTitle: titles.get(system) ?? system,
        path,
        method,
        title: String(op.summary ?? id),
        description: String(op.description ?? ""),
        decision: op["x-decision"] === "confirm" ? "confirm" : "allow",
        instance,
        fields: fieldsOf(op, method),
      });
    }
  return out.sort(
    (a, b) =>
      a.systemTitle.localeCompare(b.systemTitle) ||
      a.title.localeCompare(b.title) ||
      (a.instance?.name ?? "").localeCompare(b.instance?.name ?? ""),
  );
}

/** What a person may do with an operation, as the level is called on the screens. */
export const levelOf = (op: Pick<ToolOperation, "method" | "decision">) =>
  op.decision === "confirm" ? "confirm" : op.method === "get" ? "read" : "write";

/** Values typed into the form, as the schema wants them; empty fields are left out. Throws on bad JSON. */
export function valuesOf(
  fields: readonly ToolField[],
  typed: Readonly<Record<string, string>>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const raw = typed[f.name] ?? "";
    if (raw.trim() === "") continue;
    const type = f.schema.type;
    if (type === "integer" || type === "number") {
      const n = Number(raw);
      out[f.name] = Number.isFinite(n) ? n : raw;
    } else if (type === "boolean") out[f.name] = raw === "true";
    else if (type === "string" || f.schema.enum) out[f.name] = raw;
    else out[f.name] = JSON.parse(raw) as unknown;
  }
  return out;
}

/** The address of a call: for a read tool with the values as query parameters. */
export function callUrl(base: string, op: ToolOperation, values: Record<string, unknown>): string {
  const url = `${base}${op.path.split("/").map(encodeURIComponent).join("/")}`;
  if (op.method !== "get") return url;
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (Array.isArray(value) && value.every((v) => typeof v !== "object"))
      for (const v of value) query.append(name, String(v));
    else query.set(name, typeof value === "object" ? JSON.stringify(value) : String(value));
  }
  const q = query.toString();
  return q ? `${url}?${q}` : url;
}

/** The same call for a terminal, with an API key in `$API_KEY`. */
export function curlOf(
  origin: string,
  base: string,
  op: ToolOperation,
  values: Record<string, unknown>,
): string {
  const url = `${origin}${callUrl(base, op, values)}`;
  const head = `curl -H "Authorization: Bearer $API_KEY"`;
  if (op.method === "get") return `${head} '${url}'`;
  return `${head} -H 'content-type: application/json' -d '${JSON.stringify(values)}' '${url}'`;
}

/** Whose eyes an admin may look through: people, and approved AI assistants (`connection:<id>`). */
export interface Viewers {
  readonly people: readonly { readonly id: string; readonly name: string }[];
  readonly assistants: readonly {
    readonly id: string;
    readonly app: string;
    readonly person: string | null;
  }[];
}

/** The name of a view, as the notice says it. */
export function viewName(viewers: Viewers | null, as: string): string {
  const assistant = viewers?.assistants.find((a) => a.id === as);
  if (assistant) return assistant.person ? `${assistant.app} (${assistant.person})` : assistant.app;
  return viewers?.people.find((p) => p.id === as)?.name ?? as;
}

export interface ToolsView {
  /** Null while loading, and for who may not look through other eyes. */
  readonly viewers: Viewers | null;
  readonly doc: OpenApiDocument | null;
  readonly operations: readonly ToolOperation[] | null;
  readonly failed: boolean;
  /** The person whose view is shown (an admin looks through their eyes); null: one's own. */
  readonly as: string | null;
  readonly setAs: (id: string | null) => void;
  readonly reload: () => Promise<void>;
  /** The prefix of the REST API, `/rest/v1`. */
  readonly api: string;
  /** What the calls go through; missing: the browser's fetch. */
  readonly fetcher?: typeof fetch;
}

/** Loads the description for the person signed in, or, with `as`, as another person sees it. */
export function useTools(
  options: {
    api?: string;
    language?: string;
    visible?: boolean;
    fetcher?: typeof fetch;
  } = {},
): ToolsView {
  const api = options.api ?? "/rest/v1";
  const fetcher = options.fetcher ?? browserFetch;
  const visible = options.visible ?? true;
  const language = options.language ?? "en";
  const [as, setAs] = useState<string | null>(null);
  const [doc, setDoc] = useState<OpenApiDocument | null>(null);
  const [failed, setFailed] = useState(false);
  const [viewers, setViewers] = useState<Viewers | null>(null);
  useEffect(() => {
    if (!visible) return;
    void fetcher(`${api}/viewers`, {
      credentials: "same-origin",
      headers: { accept: "application/json" },
    })
      .then(async (r) => (r.ok ? ((await r.json()) as Viewers) : null))
      .then(setViewers, () => setViewers(null));
  }, [api, fetcher, visible]);
  const reload = useCallback(async () => {
    try {
      const query = new URLSearchParams({ lang: language, ...(as ? { as } : {}) });
      const response = await fetcher(`${api}/openapi.json?${query.toString()}`, {
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      if (!response.ok) throw new Error(String(response.status));
      setDoc((await response.json()) as OpenApiDocument);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [api, as, fetcher, language]);
  useEffect(() => {
    if (visible) void reload();
  }, [visible, reload]);
  const operations = useMemo(() => (doc ? operationsOf(doc) : null), [doc]);
  return {
    viewers,
    doc,
    operations,
    failed,
    as,
    setAs,
    reload,
    api,
    fetcher,
  };
}

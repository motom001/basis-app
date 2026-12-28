/** A made-up home for tests, the showcase and screenshots of the table of rights (#481): no real data. */
import {
  type Grant,
  type MatrixColumn,
  type MatrixRow,
  type Right,
  type RightsAnswer,
  RIGHTS,
  type TableCell,
  type TableChange,
} from "./matrix.js";

type Raw = Omit<MatrixRow, "parent" | "depth">;
const tool = (
  name: string,
  en: string,
  de: string,
  needs = "R",
  assistant?: MatrixRow["assistant"],
): Raw => ({
  name,
  kind: "tool",
  title: { en, de },
  toolKind: needs === "R" ? "read" : "write",
  needs: [...needs] as Right[],
  default: needs === "R" ? "read" : "confirm",
  ...(assistant ? { assistant } : {}),
});
const group = (name: string, en: string, de = en): Raw => ({
  name,
  kind: "group",
  title: { en, de },
});

const RAW: Raw[] = [
  group("docker", "Docker"),
  group("docker.@cellar", "Cellar server", "Server im Keller"),
  group("docker.@cellar.containers", "Containers", "Container"),
  tool("docker.@cellar.containers.list", "List containers", "Container auflisten"),
  tool("docker.@cellar.containers.logs", "Read logs", "Logs lesen"),
  tool("docker.@cellar.containers.restart", "Restart a container", "Container neu starten", "X"),
  group("docker.@cellar.images", "Images"),
  tool("docker.@cellar.images.list", "List images", "Images auflisten"),
  group("home-assistant", "Home Assistant"),
  group("home-assistant.automations", "Automations", "Automationen"),
  tool("home-assistant.automations.list", "List automations", "Automationen auflisten"),
  // Does not say which it uses, so it needs all four.
  tool("home-assistant.automations.write", "Change automations", "Automationen ändern", "CUDX"),
  group("home-assistant.lights", "Lights", "Licht"),
  tool("home-assistant.lights.state", "See the lights", "Licht ansehen"),
  tool("home-assistant.lights.turn_on", "Turn a light on", "Licht einschalten", "X"),
  group("omada", "Omada network", "Omada-Netzwerk"),
  group("omada.clients", "Devices", "Geräte"),
  tool("omada.clients.list", "List devices", "Geräte auflisten"),
  // Says what each action needs. An update calls "remove" a change now, so both count until someone accepts it.
  {
    ...tool(
      "omada.clients.change",
      "Rename or remove a device",
      "Gerät umbenennen oder entfernen",
      "UD",
    ),
    by: { by: "action", values: { rename: ["U"], remove: ["U", "D"] } },
    reclassified: true as const,
    update: {
      before: { by: "action", values: { rename: ["U"], remove: ["D"] } },
      now: { by: "action", values: { rename: ["U"], remove: ["U"] } },
    },
  },
  // Reaches far: locked for AI assistants until allowed (#344).
  tool(
    "omada.clients.scan",
    "Search the network for devices",
    "Netzwerk nach Geräten durchsuchen",
    "R",
    "none",
  ),
];
const ROWS: MatrixRow[] = RAW.map((r) => {
  const parts = r.name.split(".");
  return {
    ...r,
    depth: parts.length - 1,
    parent: parts.length > 1 ? parts.slice(0, -1).join(".") : null,
  };
});
/** The same tool once the update is accepted. */
const accepted = (row: MatrixRow): MatrixRow => {
  if (!row.reclassified) return row;
  const { reclassified: _, update: __, ...rest } = row;
  return { ...rest, needs: ["U"], by: { by: "action", values: { rename: ["U"], remove: ["U"] } } };
};
const TOOLS = ROWS.filter((r) => r.kind === "tool");

const ALEX = { id: "demo-alex", name: "Alex Demo" };
const COLUMNS: MatrixColumn[] = [
  { key: "connection-default", kind: "connection-default", title: "connection-default" },
  {
    key: "connection:demo-claude",
    kind: "connection",
    title: "Claude",
    host: "claude.ai",
    account: ALEX,
    scopes: ["mcp:read", "mcp:write"],
    createdAt: Date.UTC(2026, 11, 1, 9),
    lastUsedAt: Date.UTC(2026, 11, 12, 18, 30),
  },
  {
    key: "connection:demo-other",
    kind: "connection",
    title: "Demo assistant",
    host: "assistant.example",
    account: ALEX,
    scopes: ["mcp:read"],
    createdAt: Date.UTC(2026, 11, 10, 9),
    lastUsedAt: null,
  },
  { key: "key-default", kind: "key-default", title: "key-default" },
  {
    key: "key:demo-script",
    kind: "key",
    title: "Backup script",
    account: ALEX,
    keyLevel: "write",
    tool: null,
    expiresAt: Date.UTC(2027, 2, 1),
    createdAt: Date.UTC(2026, 11, 2, 9),
    lastUsedAt: null,
    cap: "write",
  },
];
const PEOPLE: MatrixColumn[] = [
  {
    key: "person:demo-robin",
    kind: "person",
    title: "Robin Demo",
    account: { id: "demo-robin", name: "Robin Demo" },
    role: "person",
  },
];

type Grants = Record<Right, Grant>;
const all = (read: Grant, change: Grant): Grants => ({
  C: change,
  R: read,
  U: change,
  D: change,
  X: change,
});

/** What each column starts with, tool by tool. */
function start(): Map<string, Map<string, Grants>> {
  const column = (of: (name: string) => Grants) => new Map(TOOLS.map((t) => [t.name, of(t.name)]));
  const locked = (name: string) => name === "omada.clients.scan";
  return new Map(
    Object.entries({
      "connection-default": column((n) => all(locked(n) ? "no" : "yes", "no")),
      "connection:demo-claude": column((n) =>
        n === "home-assistant.lights.turn_on"
          ? all("yes", "yes")
          : all("yes", n.startsWith("docker.") ? "ask" : "no"),
      ),
      "connection:demo-other": column((n) =>
        all(n.startsWith("docker.") || locked(n) ? "no" : "yes", "no"),
      ),
      "key-default": column(() => all("yes", "no")),
      "key:demo-script": column((n) =>
        n.startsWith("docker.") ? all("yes", "yes") : all("no", "no"),
      ),
      "person:demo-robin": column(() => all("yes", "ask")),
    }),
  );
}

const ORDER: readonly Grant[] = ["no", "ask", "yes"];
/** What holds for a tool: the lowest of what it needs, or each right for itself where they go by an input. */
const cellOf = (tool: MatrixRow, grants: Grants, column: MatrixColumn): TableCell => {
  const lowest = ORDER[Math.min(...tool.needs!.map((r) => ORDER.indexOf(grants[r])))]!;
  const readOnly =
    tool.toolKind === "write" && !!column.scopes && !column.scopes.includes("mcp:write");
  const allowed = (r: Right) => (tool.by ? grants[r] : lowest);
  const limited = readOnly ? tool.needs!.filter((r) => allowed(r) !== "no") : [];
  return {
    has: Object.fromEntries(tool.needs!.map((r) => [r, readOnly ? "no" : allowed(r)])),
    ...(limited.length ? { limited } : {}),
  };
};

export interface DemoRights {
  answer(people?: boolean): RightsAnswer;
  /** The routes of `/api/rights` as `@basis-app/server` answers them. */
  handle(request: Request): Promise<Response>;
}

/** The made-up home with its own memory: changes hold and can be taken back until the page is loaded again. */
export function createDemoRights(now: () => number = Date.now): DemoRights {
  const grants = start();
  let rows = ROWS;
  const changes: (TableChange & { before: Record<string, Grants> })[] = [];

  const answer = (people = false): RightsAnswer => {
    const columns = people ? [...COLUMNS, ...PEOPLE] : COLUMNS;
    return {
      rows,
      columns,
      table: {
        moved: true,
        cells: Object.fromEntries(
          columns.map((c) => [
            c.key,
            Object.fromEntries(
              rows
                .filter((r) => r.kind === "tool")
                .map((t) => [t.name, cellOf(t, grants.get(c.key)!.get(t.name)!, c)]),
            ),
          ]),
        ),
        changes: changes.map(({ before: _, ...c }) => c),
      },
    };
  };

  function set(change: { column: string; row: string; rights: Right[]; grant: Grant }) {
    const { column, row, grant } = change;
    const rights = RIGHTS.filter((r) => change.rights.includes(r));
    const table = grants.get(column);
    if (!table || !ROWS.some((r) => r.name === row)) return undefined;
    const before: Record<string, Grants> = {};
    let tools = 0;
    for (const t of TOOLS) {
      if (t.name !== row && !t.name.startsWith(`${row}.`)) continue;
      // A group does not lift the lock of a tool (#344).
      if (grant !== "no" && t.name !== row && t.assistant && column.startsWith("connection"))
        continue;
      const old = table.get(t.name)!;
      const next = { ...old };
      for (const r of rights) next[r] = r === "R" && grant === "ask" ? "yes" : grant;
      if (RIGHTS.every((r) => old[r] === next[r])) continue;
      before[t.name] = old;
      table.set(t.name, next);
      if (t.needs!.some((r) => old[r] !== next[r])) tools++;
    }
    if (Object.keys(before).length === 0) return null;
    for (const c of changes)
      if (c.state === "open" && c.column === column && Object.keys(before).some((n) => c.before[n]))
        c.state = "changed";
    const made: TableChange = {
      id: `demo-${changes.length + 1}`,
      at: now(),
      by: ALEX.id,
      byName: ALEX.name,
      column,
      row,
      rights,
      grant,
      tools,
      state: "open",
    };
    changes.unshift({ ...made, before });
    return made;
  }

  return {
    answer,
    async handle(request) {
      const url = new URL(request.url);
      if (url.pathname.endsWith("/before")) return Response.json({ rules: {}, levels: {} });
      if (request.method === "GET") return Response.json(answer(url.searchParams.has("people")));
      const body = (await request.json()) as { id?: string; change?: Parameters<typeof set>[0] };
      if (url.pathname.endsWith("/accept")) {
        rows = rows.map(accepted);
        return new Response(null, { status: 204 });
      }
      if (url.pathname.endsWith("/undo")) {
        const change = changes.find((c) => c.id === body.id);
        if (change?.state !== "open")
          return Response.json({ code: change ? "conflict" : "not-found" }, { status: 409 });
        for (const [name, old] of Object.entries(change.before))
          grants.get(change.column)!.set(name, old);
        change.state = "undone";
        return new Response(null, { status: 204 });
      }
      const change = body.change && set(body.change);
      return change === undefined
        ? Response.json({ code: "not-found" }, { status: 404 })
        : Response.json({ change });
    },
  };
}

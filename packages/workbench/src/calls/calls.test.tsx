import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { CallList, CallPage } from "./CallsPage.js";
import {
  callOf,
  filterCalls,
  newestOnTop,
  toolParts,
  type CallEntry,
  type CallsView,
} from "./calls.js";
import { DEMO_CALL_LINES, DEMO_CALLER_NAMES, demoCallsRequestLog } from "./demo.js";
import { createCallsServer, type CallsRequestLog } from "./server.js";

afterEach(cleanup);

const server = () =>
  createCallsServer({
    read: async (_r, q) =>
      DEMO_CALL_LINES.filter((l) => !q.before || l.seq < q.before).slice(0, q.limit),
    nameOf: (_kind, id) => DEMO_CALLER_NAMES[id] ?? null,
  });

const answer = async (query = "") => {
  const r = await server().handle(new Request(`http://x/api/workbench/calls${query}`));
  return (await r!.json()) as { calls: CallEntry[]; more: boolean };
};

const viewOf = (calls: CallEntry[]): CallsView => ({
  calls,
  more: false,
  failed: false,
  loading: false,
  reload: async () => undefined,
  older: async () => undefined,
});

describe("calls (#322)", () => {
  it("reads the calls of tools from the log, names the callers and splits tool and connection", async () => {
    const a = await answer();
    expect(a.calls.map((c) => c.seq)).toEqual([108, 107, 106, 105, 104, 103]);
    const first = a.calls[0]!;
    expect(first).toMatchObject({
      tool: "wallbox.@garage.status",
      package: "wallbox",
      connection: "garage",
      who: { kind: "assistant", name: "Claude of demo-anna", id: "conn-claude" },
      api: "mcp",
      app: "Claude",
      ms: 412,
      answer: null,
    });
    expect(first.steps).toHaveLength(2);
    expect(a.calls.find((c) => c.seq === 106)).toMatchObject({
      who: { kind: "person", name: "demo-ben" },
      input: { amps: 16 },
      answer: "Charging started at 16 A.",
    });
    expect(a.calls.find((c) => c.seq === 104)?.who).toMatchObject({
      kind: "key",
      name: "Dashboard",
    });
  });

  it("pages backwards and says when older calls are there", async () => {
    const a = await answer("?limit=2");
    expect(a.calls.map((c) => c.seq)).toEqual([108, 107]);
    expect(a.more).toBe(true);
    const b = await answer("?limit=10&before=105");
    expect(b.calls.map((c) => c.seq)).toEqual([104, 103]);
    expect(b.more).toBe(false);
  });

  it("filters by caller, package, outcome and words", async () => {
    const { calls } = await answer();
    expect(filterCalls(calls, { result: "ok" }).map((c) => c.seq)).toEqual([108, 106, 104]);
    expect(filterCalls(calls, { package: "weather" }).map((c) => c.seq)).toEqual([104]);
    expect(filterCalls(calls, { who: "person:demo-ben" }).map((c) => c.seq)).toEqual([106, 105]);
    expect(filterCalls(calls, { search: "carport" }).map((c) => c.seq)).toEqual([107]);
    expect(toolParts("docker.containers")).toEqual({ package: "docker", connection: null });
  });

  it("lists the calls with chips and shows one with its steps, never with an answer of a read", async () => {
    const { calls } = await answer();
    const texts = createTexts("de");
    render(<CallList view={viewOf(calls)} texts={texts} hrefOf={(e) => `/calls/${e ?? ""}`} />);
    expect(screen.getByText("6 von 6 Aufrufen")).toBeTruthy();
    fireEvent.click(
      within(screen.getByRole("group", { name: "Nur zeigen" })).getByRole("button", {
        name: "Fehlgeschlagen",
      }),
    );
    expect(screen.getByText("1 von 6 Aufrufen")).toBeTruthy();
    cleanup();
    render(<CallPage view={viewOf(calls)} texts={texts} entry="107" />);
    expect(screen.getByRole("heading", { name: "wallbox.@carport.status", level: 1 })).toBeTruthy();
    expect(screen.getByText("GET carport.home.example")).toBeTruthy();
    expect(screen.getByText("keine Antwort")).toBeTruthy();
    expect(screen.getByText("time limit of 3 s")).toBeTruthy();
    // The run says what it is, its time is the whole and its memory is in the units of the bytes beside it.
    expect(screen.getByText("Lauf des Pakets")).toBeTruthy();
    expect(screen.getByText("3.004 ms insgesamt")).toBeTruthy();
    expect(screen.getByText("11,5 MB Speicher")).toBeTruthy();
    expect(screen.getByText(/kein Inhalt/u)).toBeTruthy();
    expect(screen.getByText(/Der Lauf ist die ganze Arbeit des Pakets/u)).toBeTruthy();
    expect(screen.getByText(/deshalb sendet sie 0 B/u)).toBeTruthy();
    expect(screen.getByText(/Nicht aufbewahrt/u)).toBeTruthy();
  });

  it("puts new calls on top while live and keeps the older ones (#406)", async () => {
    const { calls } = await answer();
    const loaded = calls.slice(2);
    expect(newestOnTop(calls.slice(0, 3), loaded).map((c) => c.seq)).toEqual([
      108, 107, 106, 105, 104, 103,
    ]);
    expect(newestOnTop([], loaded)).toBe(loaded);
    expect(newestOnTop(calls, null)).toBe(calls);
  });

  it("shows the raw input and answer the request log kept (#338)", async () => {
    const { calls } = await answer();
    expect(calls[0]!.raw).toMatchObject({ input: { instance: "garage" } });
    render(<CallPage view={viewOf(calls)} texts={createTexts("en")} entry="108" />);
    expect(screen.getAllByText("Raw")).toHaveLength(2);
    expect(screen.getByText(/not charging, 0 A of 16 A/u)).toBeTruthy();
  });

  it("opens a step to show its raw requests and the device's answers (#411)", async () => {
    const { calls } = await answer();
    const step = calls[0]!.steps[0]!;
    expect(step.kind === "net" && step.raw).toHaveLength(2);
    render(<CallPage view={viewOf(calls)} texts={createTexts("de")} entry="108" />);
    expect(screen.queryByText("Anfrage an das Gerät")).toBeNull();
    expect(screen.getByText(/klappe eine auf, um sie roh zu sehen/u)).toBeTruthy();
    const toggle = screen.getByRole("button", { name: /GET garage\.home\.example/u });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getAllByText("Anfrage an das Gerät")).toHaveLength(2);
    expect(screen.getByText("Anfrage 1 von 2")).toBeTruthy();
    expect(screen.getByText("https://garage.home.example/api/status")).toBeTruthy();
    expect(screen.getAllByText(/authorization: Bearer •••/u)).toHaveLength(2);
    expect(screen.getByText(/"maxCurrent": 16/u)).toBeTruthy();
    expect(screen.getAllByText("Kein Inhalt.")).toHaveLength(2);
  });

  it("leaves out raw requests that are not in their shape (#411)", () => {
    const entry = callOf(
      {
        seq: 1,
        at: 0,
        actor: null,
        via: "api",
        target: "x.y",
        result: "ok",
        details: {
          steps: [
            {
              kind: "net",
              method: "GET",
              host: "h",
              status: 200,
              count: 1,
              sent: 0,
              received: 1,
              raw: [null, { request: "no" }, { request: { method: "GET", url: "https://h/" } }],
            },
          ],
        },
      },
      { kind: "key", name: "k", id: null },
    );
    const [step] = entry.steps;
    expect(step!.kind === "net" && step!.raw).toEqual([
      { request: { method: "GET", url: "https://h/", headers: {} } },
    ]);
  });
});

describe("settings of the request log (#338)", () => {
  const fresh = Object.assign(new Error("A fresh sign-in is needed"), { code: "not-fresh" });
  const withSettings = (requests: CallsRequestLog) =>
    createCallsServer({ read: async () => [], requests });
  const call = async (
    s: ReturnType<typeof withSettings>,
    method: string,
    path: string,
    body?: unknown,
  ) => {
    const r = await s.handle(
      new Request(`http://x/api/workbench/calls/${path}`, {
        method,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      }),
    );
    return {
      status: r!.status,
      body: (await r!.json().catch(() => ({}))) as Record<string, unknown>,
    };
  };

  it("reads, saves and empties through the app, and answers its refusals with a code", async () => {
    const s = withSettings(demoCallsRequestLog());
    expect((await call(s, "GET", "settings")).body).toMatchObject({
      settings: { reads: true, storage: "memory" },
      usage: { count: 3 },
    });
    expect((await call(s, "PUT", "settings", { answer: true })).body).toMatchObject({
      settings: { answer: true },
    });
    expect((await call(s, "DELETE", "details")).body).toEqual({ removed: 3 });
    expect((await call(s, "PUT", "settings", [1])).status).toBe(400);
    expect((await call(s, "POST", "settings")).status).toBe(405);
    const refusing = withSettings({
      ...demoCallsRequestLog(),
      save: async () => {
        throw fresh;
      },
    });
    expect(await call(refusing, "PUT", "settings", { input: true })).toEqual({
      status: 403,
      body: { code: "not-fresh" },
    });
    const none = createCallsServer({ read: async () => [] });
    expect((await call(none, "GET", "settings")).status).toBe(404);
  });

  it("lets an admin start the debug mode, tick what to keep and save", async () => {
    const s = withSettings(demoCallsRequestLog());
    const fetcher = (async (url: string, init?: RequestInit) =>
      (await s.handle(new Request(`http://x${url}`, init)))!) as typeof fetch;
    const { calls } = await answer();
    render(
      <CallPage
        view={viewOf(calls)}
        texts={createTexts("de")}
        entry="settings"
        fetcher={fetcher}
        hrefOf={(e) => `/calls/${e ?? ""}`}
      />,
    );
    await screen.findByRole("heading", { name: "Abfrageprotokoll", level: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Alles für 30 Minuten" }));
    await screen.findByText("Debug-Modus an");
    fireEvent.click(screen.getByRole("switch", { name: /Rohe Antwort/u }));
    // The raw requests ride on the steps (#411): without them the box cannot be ticked.
    const requests = screen.getByRole("switch", {
      name: /Rohe Anfragen an das Gerät/u,
    }) as HTMLInputElement;
    fireEvent.click(screen.getByRole("switch", { name: /^Schritte/u }));
    expect(requests.disabled).toBe(true);
    fireEvent.click(screen.getByRole("switch", { name: /^Schritte/u }));
    fireEvent.click(requests);
    fireEvent.click(screen.getByRole("radio", { name: /Auf der Platte/u }));
    fireEvent.click(screen.getByRole("checkbox", { name: "wallbox" }));
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    await screen.findByText("Gespeichert.");
    const saved = (await call(s, "GET", "settings")).body.settings as Record<string, unknown>;
    expect(saved).toMatchObject({
      answer: true,
      requests: true,
      storage: "disk",
      packages: ["wallbox"],
    });
    expect(saved.debugUntil).toBeGreaterThan(Date.now() + 29 * 60_000);
    fireEvent.click(screen.getByRole("button", { name: "Jetzt leeren" }));
    await waitFor(() =>
      expect(screen.getByText("Die aufbewahrten Details sind gelöscht.")).toBeTruthy(),
    );
  });

  it("asks for a fresh sign-in when keeping more is refused", async () => {
    const s = withSettings({
      ...demoCallsRequestLog(),
      save: async () => {
        throw fresh;
      },
    });
    const fetcher = (async (url: string, init?: RequestInit) =>
      (await s.handle(new Request(`http://x${url}`, init)))!) as typeof fetch;
    render(
      <CallPage
        view={viewOf([])}
        texts={createTexts("en")}
        entry="settings"
        fetcher={fetcher}
        hrefOf={(e) => `/calls/${e ?? ""}`}
      />,
    );
    fireEvent.click(await screen.findByRole("switch", { name: /Raw input/u }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const link = await screen.findByRole("link", { name: "Confirm it is you" });
    expect(link.getAttribute("href")).toBe("/signin/fresh?next=%2Fcalls%2Fsettings");
  });
});

describe("block from a call (#323)", () => {
  const rights = () => {
    let rules: Record<string, unknown> = {};
    const puts: { system: string; rules: unknown }[] = [];
    const fetcher = (async (url: string, init?: RequestInit) => {
      if (url === "/api/rights")
        return Response.json({
          levels: [],
          rows: [],
          cells: {},
          columns: [{ key: "connection:conn-claude", kind: "connection", title: "Claude" }],
          keys: [{ id: "key:key-dashboard", title: "Dashboard" }],
          rules,
        });
      const system = decodeURIComponent(url.slice("/api/rights/rules/".length));
      const body = JSON.parse(String(init?.body)) as { rules: unknown };
      puts.push({ system, rules: body.rules });
      rules = { ...rules, [system]: body.rules };
      return Response.json({ ok: true });
    }) as typeof fetch;
    return { fetcher, puts };
  };

  it("writes a read rule that stops this assistant from reading the connection, once", async () => {
    const { calls } = await answer();
    const { fetcher, puts } = rights();
    render(
      <CallPage
        view={viewOf(calls)}
        texts={createTexts("de")}
        entry="108"
        fetcher={fetcher}
        rightsApi="/api/rights"
        readRulesHref="/read-rules"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Die ganze Verbindung @garage sperren" }));
    await screen.findByText(/Gesperrt: Claude of demo-anna liest wallbox.@garage nicht mehr/u);
    expect(puts).toHaveLength(1);
    expect(puts[0]!.system).toBe("wallbox");
    expect(JSON.stringify(puts[0]!.rules)).toContain('"value":"conn-claude"');
    expect(JSON.stringify(puts[0]!.rules)).toContain('"value":"wallbox.@garage"');
    // The tool lies in the blocked connection: nothing more to write.
    fireEvent.click(screen.getByRole("button", { name: "Dieses Werkzeug sperren" }));
    await screen.findByText(/liest wallbox.@garage.status schon nicht/u);
    expect(puts).toHaveLength(1);
  });

  it("blocks an API key as key:<id> and points people to their rights", async () => {
    const { calls } = await answer();
    const { fetcher, puts } = rights();
    render(
      <CallPage
        view={viewOf(calls)}
        texts={createTexts("en")}
        entry="104"
        fetcher={fetcher}
        rightsApi="/api/rights"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Block this tool" }));
    await screen.findByText(/Blocked: Dashboard no longer reads weather.forecast/u);
    expect(JSON.stringify(puts[0]!.rules)).toContain('"value":"key:key-dashboard"');
    cleanup();
    render(
      <CallPage
        view={viewOf(calls)}
        texts={createTexts("en")}
        entry="106"
        rightsApi="/api/rights"
        rightsHref="/rights"
      />,
    );
    expect(screen.queryByRole("button", { name: "Block this tool" })).toBeNull();
    expect(screen.getByText(/what a person may use is set in their rights/u)).toBeTruthy();
  });
});

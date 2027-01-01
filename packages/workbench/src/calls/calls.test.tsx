import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { CallList, CallPage } from "./CallsPage.js";
import {
  callOf,
  callsOfHref,
  failedKind,
  filterCalls,
  newestOnTop,
  toolParts,
  type CallEntry,
  type CallLogLine,
  type CallsAnswer,
  type CallsView,
} from "./calls.js";
import { useCalls } from "./useCalls.js";
import { DEMO_CALL_LINES, DEMO_CALLER_NAMES, demoCallsRequestLog } from "./demo.js";
import { createCallsServer, type CallsRequestLog } from "./server.js";
import { CallsSettingsPage } from "./CallsSettings.js";
import { areasOfRoute } from "../server/routes.js";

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
    expect(a.calls.map((c) => c.seq)).toEqual([108, 107, 106, 105, 104, 103, 102]);
    const first = a.calls[0]!;
    expect(first).toMatchObject({
      tool: "wallbox.@garage.status",
      package: "wallbox",
      connection: "garage",
      who: { kind: "assistant", name: "Claude of demo-anna", id: "demo-claude" },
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

  it("shows a call whose package says it failed as failed, with the reason from its answer", async () => {
    const line: CallLogLine = {
      seq: 1,
      at: 0,
      actor: "acc-anna",
      via: "connection",
      target: "wallbox.@garage.status",
      result: "failed",
      details: {
        steps: [{ kind: "run", ms: 3, ok: true }],
        raw: { answer: { text: "The password is wrong (401).\nCheck it.", failed: true } },
      },
    };
    const who = { kind: "assistant", name: "Claude", id: null } as const;
    const call = callOf(line, who);
    expect(filterCalls([call], { result: "failed" })).toEqual([call]);
    expect(filterCalls([call], { result: "ok" })).toEqual([]);
    const texts = createTexts("en");
    const page = render(<CallPage view={viewOf([call])} entry="1" texts={texts} />);
    expect(screen.getByText("Failed: The password is wrong (401).")).toBeTruthy();
    page.unmount();
    // Without a kept answer the page still says that it failed.
    const bare = callOf({ ...line, details: {} }, who);
    render(<CallPage view={viewOf([bare])} entry="1" texts={texts} />);
    expect(screen.getByText(/Why was not kept/u)).toBeTruthy();
  });

  const failed = (details: Record<string, unknown>, seq = 1, result = "failed") =>
    callOf(
      {
        seq,
        at: Date.parse("2026-12-12T09:00:00Z") + seq * 60_000,
        actor: "acc-anna",
        via: "connection",
        target: "wallbox.@garage.status",
        result,
        details,
      },
      { kind: "assistant", name: "Claude", id: null },
    );

  it("tells what kind of failure it was from the steps, else from the reason", () => {
    const net = { kind: "net", method: "GET", host: "x", count: 1, sent: 0, received: 0 };
    const of = (details: Record<string, unknown>) => failedKind(failed(details));
    expect(of({ steps: [{ ...net, status: null }] })).toBe("unreachable");
    expect(of({ steps: [{ ...net, status: null, refused: true }] })).toBe("blocked");
    expect(of({ steps: [{ ...net, status: 200 }], why: "The password is wrong." })).toBe("signin");
    expect(of({ steps: [{ ...net, status: 503 }] })).toBe("device");
    expect(of({ why: "The controller answered 404 (is the address right?)." })).toBe("missing");
    expect(of({ why: "No container with that name." })).toBe("missing");
    expect(of({ why: "time limit of 3 s" })).toBe("unreachable");
    expect(of({ why: "The device answered 429." })).toBe("busy");
    expect(of({ why: "Port 502 is closed." })).toBe("unknown");
    expect(of({})).toBe("unknown");
  });

  it("says what to do about a failed call, with the way to its connection", () => {
    const texts = createTexts("en");
    const call = failed({ why: "time limit of 3 s", error: "ToolFailed", mcp: "2026" });
    const props = {
      entry: "1",
      texts,
      connectionHref: (p: string, c: string | null) => `/connections/${p}:${c}`,
    };
    const page = render(<CallPage view={viewOf([call])} {...props} />);
    expect(screen.getByText("Failed: time limit of 3 s")).toBeTruthy();
    expect(screen.getByText(/Check that it is on/u)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open the connection" }).getAttribute("href")).toBe(
      "/connections/wallbox:garage",
    );
    expect(screen.queryByText("mcp")).toBeNull();
    page.unmount();
    // The connection works again: nothing to do.
    const again = render(
      <CallPage view={viewOf([failed({}, 3, "ok"), failed({}, 2, "ok"), call])} {...props} />,
    );
    expect(screen.getByText(/^Nothing. The connection has worked again since/u)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Open the connection" })).toBeNull();
    again.unmount();
    // That says nothing about a question the device could not answer.
    const missing = failed({ why: "No container with that name." });
    render(<CallPage view={viewOf([failed({}, 2, "ok"), missing])} {...props} />);
    expect(screen.getByText(/asked for something that is not there/u)).toBeTruthy();
  });

  it("says that a restart took the details, instead of that they were not kept", () => {
    const texts = createTexts("en");
    render(<CallPage view={viewOf([failed({ gone: "restart" })])} entry="1" texts={texts} />);
    expect(screen.getByText(/Why is gone/u)).toBeTruthy();
    expect(screen.getAllByText(/the app has restarted since this call/u)).toHaveLength(2);
    expect(screen.queryByText(/Not kept/u)).toBeNull();
  });

  it("pages backwards and says when older calls are there", async () => {
    const a = await answer("?limit=2");
    expect(a.calls.map((c) => c.seq)).toEqual([108, 107]);
    expect(a.more).toBe(true);
    const b = await answer("?limit=10&before=105");
    expect(b.calls.map((c) => c.seq)).toEqual([104, 103, 102]);
    expect(b.more).toBe(false);
  });

  it("filters by caller, package, outcome and words", async () => {
    const { calls } = await answer();
    expect(filterCalls(calls, { result: "ok" }).map((c) => c.seq)).toEqual([108, 106, 104]);
    expect(filterCalls(calls, { package: "weather" }).map((c) => c.seq)).toEqual([104]);
    expect(filterCalls(calls, { who: "person:demo-ben" }).map((c) => c.seq)).toEqual([106, 105]);
    expect(filterCalls(calls, { search: "carport" }).map((c) => c.seq)).toEqual([107, 102]);
    expect(toolParts("docker.containers")).toEqual({ package: "docker", connection: null });
  });

  it("lists the calls with chips and shows one with its steps, never with an answer of a read", async () => {
    const { calls } = await answer();
    const texts = createTexts("de");
    render(<CallList view={viewOf(calls)} texts={texts} hrefOf={(e) => `/calls/${e ?? ""}`} />);
    expect(screen.getByText("7 von 7 Aufrufen")).toBeTruthy();
    fireEvent.click(
      within(screen.getByRole("group", { name: "Nur zeigen" })).getByRole("button", {
        name: "Fehlgeschlagen",
      }),
    );
    expect(screen.getByText("2 von 7 Aufrufen")).toBeTruthy();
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
      108, 107, 106, 105, 104, 103, 102,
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

describe("Settings → Call log", () => {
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
    // The right for Calls alone does not open what the call log keeps.
    const areasAt = (path: string) => areasOfRoute(s.rules, "GET", `/api/workbench/calls${path}`);
    expect(areasAt("/settings")).toEqual(["call-log"]);
    expect(areasAt("/details")).toEqual(["call-log"]);
    expect(areasAt("?limit=5")).toEqual(["calls"]);
    const none = createCallsServer({ read: async () => [] });
    expect((await call(none, "GET", "settings")).status).toBe(404);
  });

  it("lets an admin start the debug mode, tick what to keep and save", async () => {
    const s = withSettings(demoCallsRequestLog());
    const fetcher = (async (url: string, init?: RequestInit) =>
      (await s.handle(new Request(`http://x${url}`, init)))!) as typeof fetch;
    const { calls } = await answer();
    render(<CallsSettingsPage view={viewOf(calls)} texts={createTexts("de")} fetcher={fetcher} />);
    await screen.findByRole("heading", { name: "Abfrageprotokoll", level: 1 });
    // What was changed and not saved yet outlives the start of the debug mode, and is not saved by it.
    fireEvent.click(screen.getByRole("checkbox", { name: "Rohe Antwort" }));
    fireEvent.click(screen.getByRole("button", { name: "30 Minuten" }));
    await screen.findByText("an");
    expect((await call(s, "GET", "settings")).body).toMatchObject({ settings: { answer: false } });
    expect(
      (screen.getByRole("checkbox", { name: "Rohe Antwort" }) as HTMLInputElement).checked,
    ).toBe(true);
    // The raw requests ride on the steps (#411): without them the box cannot be ticked.
    const requests = screen.getByRole("checkbox", {
      name: "Rohe Anfragen an das Gerät",
    }) as HTMLInputElement;
    fireEvent.click(screen.getByRole("checkbox", { name: "Schritte" }));
    expect(requests.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Schritte" }));
    fireEvent.click(requests);
    // Folded, a section says what is set.
    const where = screen.getByRole("button", { name: "Wo und wie lange" });
    expect(screen.getByText("Nur im Arbeitsspeicher · 1 Tag · höchstens 50 MB")).toBeTruthy();
    fireEvent.click(where);
    fireEvent.click(screen.getByRole("radio", { name: "Auf der Platte" }));
    const most = screen.getByRole("spinbutton", { name: "Insgesamt höchstens (MB)" });
    fireEvent.change(most, { target: { value: "0" } });
    screen.getByText("Eine ganze Zahl von 1 bis 1024.");
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    expect((await call(s, "GET", "settings")).body).toMatchObject({ settings: { answer: false } });
    fireEvent.change(most, { target: { value: "80" } });
    fireEvent.click(screen.getByRole("button", { name: "Nur für bestimmte Aufrufer und Pakete" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "wallbox" }));
    fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
    await screen.findByText("Gespeichert.");
    const saved = (await call(s, "GET", "settings")).body.settings as Record<string, unknown>;
    expect(saved).toMatchObject({
      answer: true,
      requests: true,
      storage: "disk",
      maxMB: 80,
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
      <CallsSettingsPage
        view={viewOf([])}
        texts={createTexts("en")}
        fetcher={fetcher}
        here="/workbench/call-log"
      />,
    );
    fireEvent.click(await screen.findByRole("checkbox", { name: "Raw input" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const link = await screen.findByRole("link", { name: "Confirm it is you" });
    expect(link.getAttribute("href")).toBe("/signin/fresh?next=%2Fworkbench%2Fcall-log");
  });
});

describe("block from a call (#323)", () => {
  const rights = () => {
    const taken: string[] = [];
    const puts: unknown[] = [];
    const fetcher = (async (_url: string, init?: RequestInit) => {
      const { change } = JSON.parse(String(init?.body)) as { change: { row: string } };
      puts.push(change);
      const tools = taken.some((t) => change.row.startsWith(t)) ? 0 : 1;
      taken.push(change.row);
      return Response.json({ change: { id: "c", tools } });
    }) as typeof fetch;
    return { fetcher, puts };
  };
  const all = ["C", "R", "U", "D", "X"];

  it("takes every right on the connection away from this assistant, once", async () => {
    const { calls } = await answer();
    const { fetcher, puts } = rights();
    render(
      <CallPage
        view={viewOf(calls)}
        texts={createTexts("de")}
        entry="108"
        fetcher={fetcher}
        rightsApi="/api/rights"
        rightsHref="/rights"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Die ganze Verbindung @garage sperren" }));
    const done = await screen.findByText(
      /Gesperrt: Claude of demo-anna darf wallbox.@garage nicht mehr benutzen/u,
    );
    expect(within(done).getByRole("link", { name: "Berechtigungen" })).toBeTruthy();
    expect(puts).toEqual([
      { column: "connection:demo-claude", row: "wallbox.@garage", rights: all, grant: "no" },
    ]);
    // The tool lies in the blocked connection: nothing more to take.
    fireEvent.click(screen.getByRole("button", { name: "Dieses Werkzeug sperren" }));
    await screen.findByText(/darf wallbox.@garage.status schon jetzt nicht benutzen/u);
  });

  it("blocks an API key in its column and points people to their rights", async () => {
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
    await screen.findByText(/Blocked: Dashboard may no longer use weather.forecast/u);
    expect(puts).toEqual([
      { column: "key:key-dashboard", row: "weather.forecast", rights: all, grant: "no" },
    ]);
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

describe("search over every kept call (#488)", () => {
  // Made-up calls: every 700th answer names a teapot, one input a kettle; the secret of one is masked already.
  const lines: CallLogLine[] = Array.from({ length: 4500 }, (_, i) => {
    const seq = 4500 - i;
    return {
      seq,
      at: seq * 1000,
      actor: "acc-anna",
      via: "session",
      target: "shelf.things.get",
      result: "ok",
      details: {
        raw: {
          input: { thing: seq === 4400 ? "Kettle" : "none" },
          answer: { data: [{ title: seq % 700 === 0 ? "Blue Teapot" : "cup", password: "•••" }] },
        },
      },
    };
  });
  const big = createCallsServer({
    read: async (_r, q) => lines.filter((l) => !q.before || l.seq < q.before).slice(0, q.limit),
  });
  const ask = async (query: string) =>
    (await (await big.handle(
      new Request(`http://x/api/workbench/calls?${query}`),
    ))!.json()) as CallsAnswer;
  const fetcher = (async (url: string) =>
    (await big.handle(new Request(new URL(url, "http://x"))))!) as unknown as typeof fetch;

  it("finds words of inputs and answers beyond the loaded calls, in bounded steps", async () => {
    const first = await ask("search=teapot");
    expect(first.calls.map((c) => c.seq)).toEqual([4200, 3500, 2800]);
    expect(first).toMatchObject({ more: true, searched: { count: 2000, seq: 2501 } });
    const second = await ask(`search=teapot&before=${first.searched!.seq}`);
    expect(second.calls.map((c) => c.seq)).toEqual([2100, 1400, 700]);
    const third = await ask(`search=teapot&before=${second.searched!.seq}`);
    expect(third).toMatchObject({ calls: [], more: false, searched: { count: 500, seq: 1 } });
    expect((await ask("search=KETTLE")).calls.map((c) => c.seq)).toEqual([4400]);
  });

  it("goes on right after the last hit when the answer is full", async () => {
    const a = await ask("search=teapot&limit=2");
    expect(a.calls.map((c) => c.seq)).toEqual([4200, 3500]);
    expect(a).toMatchObject({ more: true, searched: { seq: 3500 } });
    expect((await ask("search=teapot&limit=1&before=3500")).calls[0]!.seq).toBe(2800);
  });

  it("shows the hits, searches on and keeps the open call", async () => {
    const texts = createTexts("en");
    function Page() {
      const view = useCalls({ fetcher, every: 1_000_000 });
      return (
        <>
          <CallList view={view} texts={texts} hrefOf={(e) => `/calls/${e ?? ""}`} />
          <CallPage view={view} texts={texts} entry="4500" />
        </>
      );
    }
    render(<Page />);
    await screen.findByText("200 of 200 calls");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "teapot" } });
    await screen.findByText("3 of 2000 calls");
    expect(screen.getByRole("heading", { name: "shelf.things.get", level: 1 })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Search older calls" }));
    await screen.findByText("6 of 4000 calls");
    fireEvent.click(screen.getByRole("button", { name: "Search older calls" }));
    await screen.findByText("6 of 4500 calls");
    expect(screen.queryByRole("button", { name: "Search older calls" })).toBeNull();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
    await screen.findByText("200 of 200 calls");
  });

  it("counts the failed calls of the last day on the overview and leads to exactly them", async () => {
    const start = Date.parse("2026-12-12T09:00:00Z");
    // 3000 calls, one a minute: the last day has 1441 of them, every 400th failed.
    const minutes: CallLogLine[] = Array.from({ length: 3000 }, (_, i) => ({
      seq: 3000 - i,
      at: start - i * 60_000,
      actor: "acc-anna",
      via: "session",
      target: "shelf.things.get",
      result: i % 400 === 399 ? "failed" : "ok",
    }));
    const asked: unknown[] = [];
    const many = createCallsServer({
      read: async (_r, q) => {
        asked.push(q.plain);
        return minutes.filter((l) => !q.before || l.seq < q.before).slice(0, q.limit);
      },
      clock: () => new Date(start),
    });
    const [card] = await many.overview.cards!(new Request("http://x/"));
    expect(card).toMatchObject({
      area: "calls",
      value: 3,
      tone: "bad",
      sub: { key: "workbench.calls.card.day", values: { count: 1441 } },
      href: "/workbench/calls?result=failed",
    });
    expect(asked).toEqual([true, true, true]);

    const load = (async (url: string) =>
      (await many.handle(new Request(new URL(url, "http://x"))))!) as unknown as typeof fetch;
    const result = new URL(card!.href!, "http://x").searchParams.get("result")!;
    function Page() {
      const view = useCalls({ fetcher: load, every: 1_000_000 });
      return (
        <CallList
          view={view}
          texts={createTexts("en")}
          hrefOf={(e) => `/calls/${e ?? ""}`}
          result={result}
        />
      );
    }
    render(<Page />);
    // None of them is among the 200 loaded ones.
    await screen.findByText("5 of 2000 calls");
    expect(screen.getByRole("button", { name: "Failed" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    await screen.findByText("200 of 200 calls");
  });

  it("shows a quiet card without failures, and says when it did not count the whole day", async () => {
    const cardOf = async (count: number) => {
      const s = createCallsServer({
        read: async (_r, q) => {
          const top = (q.before ?? count + 1) - 1;
          return Array.from({ length: Math.min(q.limit, top) }, (_, i) => ({
            seq: top - i,
            at: 1000,
            actor: null,
            via: "session",
            result: "ok",
          }));
        },
        clock: () => new Date(2000),
      });
      return (await s.overview.cards!(new Request("http://x/")))[0];
    };
    expect(await cardOf(3)).toMatchObject({
      value: 0,
      tone: "good",
      href: "/workbench/calls",
      sub: { key: "workbench.calls.card.day", values: { count: 3 } },
    });
    expect((await cardOf(10_500))!.sub).toEqual({
      key: "workbench.calls.card.newest",
      values: { count: 10_000 },
    });
  });

  it("sets the filter to the caller of a link and finds its calls beyond the loaded ones", async () => {
    const texts = createTexts("en");
    // Two assistants of the same name: one made only call 1500, the other one call 4490.
    const two = createCallsServer({
      read: async (_r, q) =>
        lines
          .filter((l) => !q.before || l.seq < q.before)
          .slice(0, q.limit)
          .map((l) =>
            l.seq === 4490 || l.seq === 1500
              ? { ...l, via: "connection", viaId: l.seq === 1500 ? "old" : "new" }
              : l,
          ),
      nameOf: (kind) => (kind === "assistant" ? "Claude" : "Anna"),
    });
    const load = (async (url: string) =>
      (await two.handle(new Request(new URL(url, "http://x"))))!) as unknown as typeof fetch;
    const href = callsOfHref("/calls", "assistant", "old");
    const who = new URL(href, "http://x").searchParams.get("who")!;
    function Page({ visible = true }: { visible?: boolean }) {
      const view = useCalls({ fetcher: load, every: 1_000_000, visible });
      return visible ? (
        <CallList view={view} texts={texts} hrefOf={(e) => `/calls/${e ?? ""}`} who={who} />
      ) : (
        <p>{`filter: ${view.who || "none"}`}</p>
      );
    }
    const { rerender } = render(<Page />);
    await screen.findByText("0 of 2000 calls");
    fireEvent.click(screen.getByRole("button", { name: "Search older calls" }));
    await screen.findByText("1 of 4000 calls");
    const choice = screen.getByRole<HTMLSelectElement>("combobox", { name: "Caller" });
    expect(choice.value).toBe("assistant:old");
    expect(choice.selectedOptions[0]!.textContent).toBe("Claude (AI assistant)");
    fireEvent.change(choice, { target: { value: "" } });
    await screen.findByText("200 of 200 calls");
    // By name both count.
    fireEvent.change(choice, { target: { value: "assistant:Claude" } });
    await screen.findByText("1 of 2000 calls");
    rerender(<Page visible={false} />);
    await screen.findByText("filter: none");
  });
});

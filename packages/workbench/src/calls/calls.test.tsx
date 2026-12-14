import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { CallList, CallPage } from "./CallsPage.js";
import { filterCalls, toolParts, type CallEntry, type CallsView } from "./calls.js";
import { DEMO_CALL_LINES, DEMO_CALLER_NAMES } from "./demo.js";
import { createCallsServer } from "./server.js";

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
    expect(screen.getByText(/Ein lesender Aufruf behält keine Antwort/u)).toBeTruthy();
  });
});

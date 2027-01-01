import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { createDemoRights } from "./demo.js";
import {
  markOf,
  type Right,
  type RightsAnswer,
  rowType,
  shortTitles,
  type TableCell,
  updateOf,
  visibleRows,
} from "./matrix.js";
import { RightsPage } from "./RightsPage.js";

afterEach(cleanup);

const demo = () => {
  const rights = createDemoRights(() => Date.UTC(2026, 11, 24, 12));
  const sent: unknown[] = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    if (init?.body) sent.push(JSON.parse(String(init.body)));
    return rights.handle(new Request(`http://x${url}`, init));
  }) as typeof fetch;
  return { rights, sent, fetcher };
};
const mark = (name: string | RegExp) => screen.getByRole("button", { name });

describe("marks of the table of rights (#481)", () => {
  const answer = createDemoRights().answer();
  const of = (column: string, row: string, right: Right) =>
    markOf(
      answer,
      answer.columns.find((c) => c.key === column)!,
      answer.rows.find((r) => r.name === row)!,
      right,
    );

  it("sums up the tools below and leaves out rights no tool needs", () => {
    expect(of("connection:demo-claude", "docker", "R")).toMatchObject({ on: 3, free: false });
    expect(of("connection:demo-claude", "docker", "X")).toMatchObject({ on: 1, free: false });
    expect(of("connection:demo-claude", "docker", "D")).toBeNull();
    expect(of("connection:demo-claude", "home-assistant", "X")).toMatchObject({
      on: 1,
      free: true,
      click: { kind: "take", rights: ["X"] },
    });
  });

  it("sets what a tool needs together, and only alone where every tool is like that", () => {
    const one = of("connection-default", "home-assistant.automations", "U")!;
    expect(one.click).toMatchObject({ kind: "give", rights: ["C", "U", "D", "X"] });
    // Beside a tool that needs X alone, a click is for X alone.
    const mixed = of("connection-default", "home-assistant", "X")!;
    expect(mixed.click).toMatchObject({
      kind: "give",
      rights: ["X"],
      gives: [{ name: "home-assistant.lights.turn_on" }],
      needMore: [{ name: "home-assistant.automations.write" }],
    });
  });

  it("takes away once all is allowed that a click could allow; locked tools count for themselves", () => {
    expect(of("connection-default", "omada", "R")).toMatchObject({
      on: 1,
      tools: { length: 2 },
      click: { kind: "take", rights: ["R"] },
    });
    expect(of("connection-default", "omada.clients.scan", "R")!.click.kind).toBe("give");
    // An API key has no such lock.
    expect(of("key-default", "omada", "R")).toMatchObject({ on: 2 });
  });

  it("allows a locked tool with its group where the app says so", () => {
    const column = answer.columns.find((c) => c.key === "connection-default")!;
    const rows = answer.rows.map((r) =>
      r.assistant ? { ...r, opensWithGroup: true as const } : r,
    );
    const omada = rows.find((r) => r.name === "omada")!;
    expect(markOf({ ...answer, rows }, column, omada, "R")!.click).toMatchObject({
      kind: "give",
      gives: [{ name: "omada.clients.scan" }],
      locked: [],
    });
  });

  it("lets a right be allowed beside one the person allows less of", () => {
    const column = answer.columns.find((c) => c.key === "connection:demo-claude")!;
    const row = answer.rows.find((r) => r.name === "omada.clients.change")!;
    const having = (limited: NonNullable<TableCell["limited"]>): RightsAnswer => ({
      ...answer,
      table: {
        ...answer.table,
        cells: { [column.key]: { [row.name]: { has: { U: "ask", D: "no" }, limited } } },
      },
    });
    const click = (limited: NonNullable<TableCell["limited"]>, right: Right) =>
      markOf(having(limited), column, row, right)!;
    expect(click(["U"], "U")).toMatchObject({ limited: true, click: { kind: "take" } });
    expect(click(["U"], "D")).toMatchObject({
      limited: false,
      click: { kind: "give", rights: ["D"] },
    });
    expect(click(["D"], "D")).toMatchObject({ limited: true, click: { kind: "stuck" } });
    // An older server does not say which right.
    expect(click(true, "D")).toMatchObject({ limited: true, click: { kind: "stuck" } });
  });

  it("names packages, connections and groups, and shows only what is open", () => {
    const row = (name: string) => answer.rows.find((r) => r.name === name)!;
    expect(rowType(row("docker"))).toBe("package");
    expect(rowType(row("docker.@cellar"))).toBe("connection");
    expect(rowType(row("docker.@cellar.images"))).toBe("group");
    const names = (open: string[], q = "") =>
      visibleRows(answer.rows, new Set(open), q, "en").map((r) => r.name);
    expect(names([])).toEqual(["docker", "home-assistant", "omada"]);
    expect(names(["docker"])).toContain("docker.@cellar");
    expect(names([], "logs")).toContain("docker.@cellar.containers.logs");
  });

  it("names a tool without its package in front", () => {
    const tool = answer.rows.find((r) => r.name === "omada.clients.list")!;
    const pack = answer.rows.find((r) => r.name === "omada")!;
    const named = (title: { en: string; de: string }) =>
      shortTitles([pack, { ...tool, title }])[1]!.title;
    expect(
      named({ en: `${pack.title.en}: List devices`, de: `${pack.title.en}: Geräte auflisten` }),
    ).toEqual({
      en: "List devices",
      de: "Geräte auflisten",
    });
    expect(named({ en: "Radio: on", de: "Funk: an" })).toEqual({ en: "Radio: on", de: "Funk: an" });
  });

  it("tells old and new of an update apart, only where they differ", () => {
    const tool = answer.rows.find((r) => r.name === "omada.clients.change")!;
    expect(updateOf(tool)).toEqual([{ value: "remove", before: ["D"], now: ["U"] }]);
    const all = ["C", "U", "D", "X"] as const;
    expect(updateOf({ ...tool, update: { before: all, now: ["X"] } })).toEqual([
      { value: null, before: all, now: ["X"] },
    ]);
    // An action nobody named before needed all four.
    const now = { by: "action", values: { wipe: ["U"] } } as const;
    expect(updateOf({ ...tool, update: { before: { by: "action", values: {} }, now } })).toEqual([
      { value: "wipe", before: all, now: ["U"] },
    ]);
  });
});

describe("the table of rights (#481)", () => {
  it("starts folded, opens step by step, and says what a row is", async () => {
    render(<RightsPage texts={createTexts("de")} fetcher={demo().fetcher} />);
    const docker = await screen.findByRole("button", { name: "Paket: Docker" });
    expect(docker.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Container auflisten")).toBeNull();
    fireEvent.click(docker);
    fireEvent.click(mark("Verbindung: Server im Keller"));
    fireEvent.click(mark("Gruppe: Container"));
    expect(screen.getByText("Container auflisten")).toBeTruthy();
    expect(screen.queryByText("Images auflisten")).toBeNull();
  });

  it("takes reading away with one click for a whole package, and takes that back", async () => {
    const { fetcher, sent } = demo();
    render(<RightsPage texts={createTexts("de")} fetcher={fetcher} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Docker, Claude, Lesen: 3 von 3 erlaubt" }),
    );
    await screen.findByRole("button", { name: "Docker, Claude, Lesen: 0 von 3 erlaubt" });
    expect(sent).toEqual([
      { change: { column: "connection:demo-claude", row: "docker", rights: ["R"], grant: "no" } },
    ]);
    expect(screen.queryByRole("dialog")).toBeNull();
    const status = screen.getByRole("status");
    expect(status.textContent).toContain("Docker: Lesen für Claude entzogen (3 Werkzeuge)");
    fireEvent.click(within(status).getByRole("button", { name: "Rückgängig" }));
    await screen.findByRole("button", { name: "Docker, Claude, Lesen: 3 von 3 erlaubt" });
    expect(screen.getByText("zurückgenommen")).toBeTruthy();
  });

  it("allows reading after asking, and shows it apart from reading without (#592)", async () => {
    const { fetcher, sent } = demo();
    render(<RightsPage texts={createTexts("de")} fetcher={fetcher} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Docker, Demo assistant, Lesen: 0 von 3 erlaubt" }),
    );
    const dialog = screen.getByRole("dialog");
    // This app was let in for reading only, which is no matter here.
    expect(dialog.textContent).not.toContain("nur zum Lesen zugelassen");
    const ways = within(dialog).getAllByRole<HTMLInputElement>("radio");
    expect(ways.map((w) => w.checked)).toEqual([false, true]);
    fireEvent.click(ways[0]!);
    fireEvent.click(within(dialog).getByRole("button", { name: "Erlauben" }));
    const asked = await screen.findByRole("button", {
      name: "Docker, Demo assistant, Lesen: 3 von 3 erlaubt, mit Rückfrage",
    });
    expect(asked.textContent).toBe("R?3");
    expect(mark("Docker, Claude, Lesen: 3 von 3 erlaubt").textContent).toBe("R3");
    expect(sent).toEqual([
      { change: { column: "connection:demo-other", row: "docker", rights: ["R"], grant: "ask" } },
    ]);
    expect(screen.getByRole("status").textContent).toContain(
      "Docker: Lesen für Demo assistant mit Rückfrage erlaubt (3 Werkzeuge)",
    );
  });

  it("asks once before a change is allowed, and names what stays off", async () => {
    const { fetcher, sent } = demo();
    render(<RightsPage texts={createTexts("en")} fetcher={fetcher} />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Home Assistant, New AI assistants, Execute: 0 of 2 allowed",
      }),
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("Allow Execute for New AI assistants?");
    expect(dialog.textContent).toContain("Allows: “Turn a light on”.");
    expect(dialog.textContent).toContain(
      "Stays off until everything it needs is allowed: “Change automations”.",
    );
    expect(sent).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Allow" }));
    await screen.findByRole("button", {
      name: "Home Assistant, New AI assistants, Execute: 1 of 2 allowed",
    });
    expect(sent).toEqual([
      {
        change: {
          column: "connection-default",
          row: "home-assistant",
          rights: ["X"],
          grant: "ask",
        },
      },
    ]);
  });

  it("says when the app was only let in for reading, and when nothing can be allowed", async () => {
    const { fetcher } = demo();
    render(<RightsPage texts={createTexts("en")} fetcher={fetcher} />);
    const name = "Omada network, Demo assistant, Update: 0 of 1 allowed";
    fireEvent.click(await screen.findByRole("button", { name }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("only let in for reading");
    fireEvent.click(within(dialog).getByRole("button", { name: "Allow" }));
    fireEvent.click(
      await screen.findByRole("button", {
        name: `${name}, the person, the sign-in or the key allows less`,
      }),
    );
    expect(screen.getByRole("dialog").textContent).toContain("Nothing to allow here");
  });

  it("shows people only when asked", async () => {
    render(<RightsPage texts={createTexts("en")} fetcher={demo().fetcher} />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Show people" }));
    expect(await screen.findByRole("columnheader", { name: /Robin Demo/u })).toBeTruthy();
  });

  it("asks for a fresh sign-in, and says when a change can no longer be taken back", async () => {
    const { rights } = demo();
    let code = "not-fresh";
    const fetcher = (async (url: string, init?: RequestInit) =>
      init?.method
        ? Response.json({ code }, { status: 403 })
        : rights.handle(new Request(`http://x${url}`))) as typeof fetch;
    render(<RightsPage texts={createTexts("de")} fetcher={fetcher} />);
    const off = { name: "Docker, Demo assistant, Lesen: 0 von 3 erlaubt" };
    fireEvent.click(await screen.findByRole("button", off));
    fireEvent.click(mark("Erlauben"));
    const link = await screen.findByRole("link", { name: "Bestätigen, dass du es bist" });
    expect(link.getAttribute("href")).toMatch(/^\/signin\/fresh\?next=/u);
    code = "conflict";
    fireEvent.click(screen.getByRole("button", off));
    fireEvent.click(mark("Erlauben"));
    await screen.findByText(/lässt sich nicht mehr zurücknehmen/u);
  });

  it("says when the rights could not be loaded", async () => {
    const fetcher = (async () => new Response(null, { status: 500 })) as typeof fetch;
    render(<RightsPage texts={createTexts("en")} fetcher={fetcher} />);
    expect(await screen.findByText("The rights could not be loaded.")).toBeTruthy();
  });

  it("says what an update changed about a tool, and lets an admin accept it", async () => {
    const { fetcher, sent } = demo();
    render(<RightsPage texts={createTexts("en")} fetcher={fetcher} />);
    fireEvent.click(await screen.findByRole("button", { name: "Open all" }));
    expect(screen.getByText(/needed Delete before, now Update/u).textContent).toBeTruthy();
    // Its rights count each for itself, so a click is for one of them.
    fireEvent.click(mark("Rename or remove a device, Claude, Delete: 0 of 1 allowed"));
    expect(screen.getByRole("dialog").textContent).toContain("Allow Delete for Claude?");
    fireEvent.click(mark("Cancel"));
    fireEvent.click(mark("Accept"));
    await screen.findByText(/^Accepted/u);
    expect(sent).toEqual([
      {
        row: "omada.clients.change",
        needs: { by: "action", values: { rename: ["U"], remove: ["U"] } },
      },
    ]);
    expect(screen.queryByText(/needed Delete before/u)).toBeNull();
  });

  it("says so when the package changed again before it was accepted", async () => {
    const { fetcher } = demo();
    const changed: typeof fetch = async (input, init) =>
      init?.method === "POST"
        ? Response.json({ error: "", code: "needs-changed" }, { status: 409 })
        : fetcher(input, init);
    render(<RightsPage texts={createTexts("en")} fetcher={changed} />);
    fireEvent.click(await screen.findByRole("button", { name: "Open all" }));
    fireEvent.click(mark("Accept"));
    expect(await screen.findByText(/^The package says something else by now/u)).toBeTruthy();
  });

  it("names tools that may be closed since the move into the table", async () => {
    const { fetcher } = demo();
    const closed: typeof fetch = async (input, init) => {
      const answer = (await (await fetcher(input, init)).json()) as RightsAnswer;
      answer.table.closed = [{ column: "connection:demo-claude", row: "docker.containers" }];
      return Response.json(answer);
    };
    render(<RightsPage texts={createTexts("en")} fetcher={closed} />);
    const notice = await screen.findByText(/were not loaded when the rights moved/u);
    expect(notice.textContent).toMatch(/Docker › containers \(Claude\)/u);
  });
});

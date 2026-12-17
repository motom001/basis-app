import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { DEMO_RIGHTS } from "./demo.js";
import { changeList, effectiveLevel, visibleRows } from "./matrix.js";
import { RightsPage } from "./RightsPage.js";

afterEach(cleanup);

const answer = (body: unknown, status = 200) =>
  new Response(body === null ? null : JSON.stringify(body), { status });

describe("rights matrix", () => {
  it("inherits like the server: group, new-apps column, default", () => {
    const [def, claude, other, dashboard, script] = DEMO_RIGHTS.columns;
    const row = (name: string) => DEMO_RIGHTS.rows.find((r) => r.name === name)!;
    expect(effectiveLevel(DEMO_RIGHTS, {}, claude!, row("docker.containers.restart"))).toBe(
      "confirm",
    );
    expect(effectiveLevel(DEMO_RIGHTS, {}, other!, row("docker.images.list"))).toBe("none");
    expect(effectiveLevel(DEMO_RIGHTS, {}, other!, row("omada.clients.list"))).toBe("read");
    const changes = { "connection-default": { omada: "none" as const } };
    expect(effectiveLevel(DEMO_RIGHTS, changes, other!, row("omada.clients.list"))).toBe("none");
    expect(effectiveLevel(DEMO_RIGHTS, {}, def!, row("docker"))).toBe("read");
    // API keys (#321): their own cells, else what the key allows.
    expect(effectiveLevel(DEMO_RIGHTS, {}, dashboard!, row("omada.clients.list"))).toBe("none");
    expect(effectiveLevel(DEMO_RIGHTS, {}, dashboard!, row("docker.images.list"))).toBe("read");
    expect(effectiveLevel(DEMO_RIGHTS, {}, script!, row("docker.containers.restart"))).toBe("read");
    expect(effectiveLevel(DEMO_RIGHTS, {}, script!, row("home-assistant.lights.turn_on"))).toBe(
      "write",
    );
    const tool = { ...dashboard!, cap: "read" as const, tools: ["docker.containers.list"] };
    expect(effectiveLevel(DEMO_RIGHTS, {}, tool, row("docker.containers"))).toBe("read");
    expect(effectiveLevel(DEMO_RIGHTS, {}, tool, row("docker.images"))).toBe("none");
    // A tool locked for AI assistants (#344): their columns inherit "none" until its own row allows it.
    const scan = row("omada.clients.scan");
    expect(effectiveLevel(DEMO_RIGHTS, {}, other!, scan)).toBe("none");
    expect(effectiveLevel(DEMO_RIGHTS, {}, def!, scan)).toBe("none");
    expect(effectiveLevel(DEMO_RIGHTS, {}, claude!, scan)).toBe("read");
    expect(effectiveLevel(DEMO_RIGHTS, {}, script!, scan)).toBe("write");
    const lifted = { "connection-default": { "omada.clients.scan": "read" as const } };
    expect(effectiveLevel(DEMO_RIGHTS, lifted, other!, scan)).toBe("read");
    const group = { "connection:demo-other": { omada: "write" as const } };
    expect(effectiveLevel(DEMO_RIGHTS, group, other!, scan)).toBe("none");
    for (const c of DEMO_RIGHTS.columns)
      for (const r of DEMO_RIGHTS.rows)
        expect(effectiveLevel(DEMO_RIGHTS, {}, c, r)).toBe(
          DEMO_RIGHTS.cells[c.key]![r.name]!.effective,
        );
    expect(changeList(DEMO_RIGHTS, { "connection:demo-other": { docker: "none" } })).toEqual([]);
  });

  it("shows open rows only, and search matches with their groups", () => {
    const names = (open: string[], q = "") =>
      visibleRows(DEMO_RIGHTS.rows, new Set(open), q, "en").map((r) => r.name);
    expect(names([])).toEqual(["docker", "home-assistant", "omada"]);
    expect(names(["docker"])).toContain("docker.images");
    expect(names(["docker"])).not.toContain("docker.images.list");
    expect(names([], "logs")).toEqual(["docker", "docker.containers", "docker.containers.logs"]);
  });

  it("lists apps as columns, opens rows, and saves changed cells in one step", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    render(
      <RightsPage
        texts={createTexts("en")}
        fetcher={async (url, init) => {
          calls.push({ url: String(url), ...(init ? { init } : {}) });
          return init?.method === "PUT" ? answer(null, 204) : answer(DEMO_RIGHTS);
        }}
      />,
    );
    expect(await screen.findByRole("columnheader", { name: /Claude/ })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: /New apps/ })).toBeTruthy();
    // One column per API key, none per role (#321).
    expect(
      screen.getByRole("columnheader", { name: /Wall dashboard.*API key · reads only/u }),
    ).toBeTruthy();
    expect(screen.queryByRole("columnheader", { name: /Role/u })).toBeNull();
    expect(screen.queryByText("List containers")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open Docker" }));
    fireEvent.click(screen.getByRole("button", { name: "Open Containers" }));
    const restart = screen.getByRole("combobox", { name: "Restart a container for Claude" });
    expect((restart as HTMLSelectElement).selectedOptions[0]!.textContent).toBe(
      "Inherited: Write after confirmation",
    );
    fireEvent.change(restart, { target: { value: "none" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Set the whole row Docker" }), {
      target: { value: "read" },
    });
    expect(screen.getByText("Save rights")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByText("Save rights"));
    });
    const put = calls.find((c) => c.init?.method === "PUT")!;
    const sent = JSON.parse(String(put.init!.body)) as { changes: unknown[] };
    expect(sent.changes).toContainEqual({
      column: "connection:demo-claude",
      row: "docker.containers.restart",
      level: "none",
    });
    expect(sent.changes).toContainEqual({
      column: "key:demo-dashboard",
      row: "docker",
      level: "read",
    });
    // "key:demo-script" already has docker = read: no change sent for it either.
    expect(sent.changes).not.toContainEqual({
      column: "key:demo-script",
      row: "docker",
      level: "read",
    });
    // "connection-default" already has docker = read: no change sent for it.
    expect(sent.changes).not.toContainEqual({
      column: "connection-default",
      row: "docker",
      level: "read",
    });
    expect(await screen.findByText("The rights are saved.")).toBeTruthy();
  });

  it("asks for a fresh sign-in, in German, when an app may write", async () => {
    render(
      <RightsPage
        texts={createTexts("de")}
        fetcher={async (_url, init) =>
          init?.method === "PUT"
            ? answer({ error: "x", code: "not-fresh" }, 403)
            : answer(DEMO_RIGHTS)
        }
      />,
    );
    const head = await screen.findByRole("columnheader", { name: /Claude/ });
    fireEvent.change(within(head).getByRole("combobox"), { target: { value: "write" } });
    await act(async () => {
      fireEvent.click(screen.getByText("Berechtigungen speichern"));
    });
    expect(await screen.findByText("Bestätigen, dass du es bist")).toBeTruthy();
  });

  it("offers AI assistants no None where read rules hide tools", async () => {
    const levels = ["read", "confirm", "write"] as const;
    render(
      <RightsPage
        texts={createTexts("en")}
        fetcher={async () => answer({ ...DEMO_RIGHTS, connectionLevels: levels })}
      />,
    );
    const head = await screen.findByRole("columnheader", { name: /Claude/ });
    const options = within(within(head).getByRole("combobox"))
      .getAllByRole("option")
      .map((o) => (o as HTMLOptionElement).value);
    expect(options).not.toContain("none");
    expect(options).toContain("read");
  });

  it("says when nothing could be loaded", async () => {
    render(<RightsPage texts={createTexts("en")} fetcher={async () => answer({}, 500)} />);
    expect(await screen.findByText("The rights could not be loaded.")).toBeTruthy();
  });
});

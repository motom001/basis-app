import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { DEMO_RIGHTS, demoReadRules } from "./demo.js";
import { NEW_APP, QUICK, ReadRulesPage, flipRead, mayRead } from "./ReadRulesPage.js";

afterEach(cleanup);

const answer = (body: unknown, status = 200) =>
  new Response(body === null ? null : JSON.stringify(body), { status });
const DEMO = { ...DEMO_RIGHTS, rules: demoReadRules() };

describe("read rules (ADR 0003)", () => {
  it("computes like the server: rules per system, no rules means not gated", () => {
    const rules = demoReadRules();
    expect(mayRead(rules, "demo-claude", "docker.containers.logs")).toBe(true);
    expect(mayRead(rules, "demo-other", "docker.containers.logs")).toBe(false);
    expect(mayRead(rules, NEW_APP, "docker.containers.list")).toBe(true);
    expect(mayRead(rules, NEW_APP, "docker.images.list")).toBe(false);
    expect(mayRead({ ...rules, omada: null }, NEW_APP, "omada.clients.list")).toBe(true);
  });

  it("shows the result per app, explains a mark in the test run and saves a changed system", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    render(
      <ReadRulesPage
        texts={createTexts("en")}
        packageHref={(system) => `/workbench/packages/${system}`}
        fetcher={async (url, init) => {
          calls.push({ url: String(url), ...(init ? { init } : {}) });
          return init?.method === "PUT" ? answer(null, 204) : answer(DEMO);
        }}
      />,
    );
    expect(await screen.findByRole("columnheader", { name: /Claude/ })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: /New app/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Docker" }).getAttribute("href")).toBe(
      "/workbench/packages/docker",
    );
    // A click turns the mark around with a rule and shows the test run for it (#320).
    fireEvent.click(screen.getByRole("button", { name: "Read logs, Demo assistant: −R" }));
    const result = screen.getByText("Demo assistant on “Read logs”:");
    expect(within(result.parentElement!).getByText("+R")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Read logs, Demo assistant: +R" })).toBeTruthy();
    // A second click takes the rule away again.
    fireEvent.click(screen.getByRole("button", { name: "Read logs, Demo assistant: +R" }));
    expect(screen.getByText("not checked (stop above)")).toBeTruthy();

    // Folding a group sums up what is inside it.
    fireEvent.click(screen.getByRole("button", { name: "Containers" }));
    expect(screen.queryByText("Read logs")).toBeNull();

    // Taking Docker's standard to +R and saving sends only Docker.
    fireEvent.click(screen.getAllByRole("button", { name: "−R" })[0]!);
    await act(async () => {
      fireEvent.click(screen.getByText("Save rules"));
    });
    const puts = calls.filter((c) => c.init?.method === "PUT");
    expect(puts.map((c) => c.url)).toEqual(["/api/rights/rules/docker"]);
    const sent = JSON.parse(String(puts[0]!.init!.body)) as { rules: { standard: unknown } };
    expect(sent.rules.standard).toEqual({ R: true });
    expect(await screen.findByText("The rules are saved.")).toBeTruthy();
  });

  it("marks a rule that names a connection removed since (ADR 0004)", async () => {
    const demo = demoReadRules();
    const rules = {
      ...demo,
      docker: {
        ...demo.docker!,
        rules: [
          ...demo.docker!.rules,
          {
            id: "r9",
            name: "Old host",
            when: [{ kind: "tool", value: "docker.@old.containers" }],
            does: { R: "deny" as const },
          },
        ],
      },
    };
    render(
      <ReadRulesPage texts={createTexts("en")} fetcher={async () => answer({ ...DEMO, rules })} />,
    );
    expect(
      await screen.findByText("If tool in docker.@old.containers (connection removed) → −R"),
    ).toBeTruthy();
    expect(screen.queryByText(/If tool in Containers \(connection removed\)/u)).toBeNull();
  });

  it("shows API keys as apps beside the AI assistants (#321)", async () => {
    render(
      <ReadRulesPage
        texts={createTexts("de")}
        fetcher={async () =>
          answer({
            ...DEMO,
            keys: [{ id: "key:k1", title: "Scanner", account: { id: "a", name: "Ada" } }],
          })
        }
      />,
    );
    const head = await screen.findByRole("columnheader", { name: /Scanner/ });
    expect(within(head).getByText("API-Schlüssel · Ada")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /, Scanner: [+−]R$/ }).length).toBeGreaterThan(0);
  });

  it("turns any mark of the overview around with one rule, and back", () => {
    const rules = demoReadRules();
    const apps = ["demo-claude", "demo-other", NEW_APP];
    const tools = ["docker.containers.list", "docker.containers.logs", "docker.images.list"];
    for (const app of apps)
      for (const tool of tools) {
        const before = mayRead(rules, app, tool);
        const once = flipRead(rules.docker ?? null, app, tool, apps, {
          id: `${QUICK}1`,
          name: "x",
        });
        expect(mayRead({ ...rules, docker: once }, app, tool)).toBe(!before);
        // Every other mark stays as it was.
        for (const a of apps)
          for (const t of tools)
            if (a !== app || t !== tool)
              expect(mayRead({ ...rules, docker: once }, a, t)).toBe(mayRead(rules, a, t));
        const twice = flipRead(once, app, tool, apps, { id: `${QUICK}2`, name: "x" });
        expect(twice).toEqual(rules.docker);
      }
    const open = flipRead(null, "demo-claude", "omada.clients.list", apps, {
      id: `${QUICK}3`,
      name: "x",
    });
    expect(open.standard).toEqual({ R: true });
    expect(mayRead({ omada: open }, "demo-claude", "omada.clients.list")).toBe(false);
    expect(mayRead({ omada: open }, "demo-other", "omada.clients.list")).toBe(true);
  });

  it("asks for a fresh sign-in, in German, when an app may read more", async () => {
    render(
      <ReadRulesPage
        texts={createTexts("de")}
        fetcher={async (_url, init) =>
          init?.method === "PUT" ? answer({ error: "x", code: "not-fresh" }, 403) : answer(DEMO)
        }
      />,
    );
    await screen.findByRole("columnheader", { name: /Claude/ });
    fireEvent.click(screen.getAllByRole("button", { name: "−R" })[0]!);
    await act(async () => {
      fireEvent.click(screen.getByText("Regeln speichern"));
    });
    expect(await screen.findByText("Bestätigen, dass du es bist")).toBeTruthy();
  });

  it("offers to set up rules for a system without any", async () => {
    render(
      <ReadRulesPage
        texts={createTexts("en")}
        fetcher={async () => answer({ ...DEMO_RIGHTS, rules: { docker: null } })}
      />,
    );
    fireEvent.click(await screen.findByText("Set up rules"));
    expect(screen.getByText("No rules yet: the standard holds for every app.")).toBeTruthy();
  });
});

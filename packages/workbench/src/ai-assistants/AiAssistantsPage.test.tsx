import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { AiAssistantsPage, countdown, onlyLocal, serverName } from "./AiAssistantsPage.js";
import { demoAiAssistants } from "./demo.js";

afterEach(cleanup);

const answer = (body: unknown, status = 200) =>
  new Response(body === null ? null : JSON.stringify(body), { status });

describe("AI assistants page (#280)", () => {
  it("shows the address, the Claude guide first and every approved AI assistant", async () => {
    render(
      <AiAssistantsPage
        texts={createTexts("en")}
        app="CustosHome"
        rightsHref="/workbench/rights"
        fetcher={async () => answer(demoAiAssistants())}
      />,
    );
    expect(await screen.findByText("https://home.example/mcp")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Claude", selected: true })).toBeTruthy();
    expect(screen.getByRole("link", { name: "claude.ai/customize/connectors" })).toBeTruthy();
    expect(screen.getByText("by Ada Demo", { exact: false })).toBeTruthy();
    expect(screen.getByText("may also change")).toBeTruthy();
    expect(screen.getByText("reads")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open Rights" }).getAttribute("href")).toBe(
      "/workbench/rights",
    );
    expect(screen.queryByText(/only works inside your own network/u)).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Claude Code" }));
    });
    expect(
      screen.getByText("claude mcp add --transport http custoshome https://home.example/mcp"),
    ).toBeTruthy();
  });

  it("disconnects one and loads the list again, in German", async () => {
    const calls: string[] = [];
    let list = demoAiAssistants();
    render(
      <AiAssistantsPage
        texts={createTexts("de")}
        app="CustosHome"
        fetcher={async (url, init) => {
          calls.push(`${init?.method ?? "GET"} ${String(url)}`);
          if (init?.method === "DELETE") {
            list = { ...list, assistants: list.assistants.slice(1) };
            return answer(null, 204);
          }
          return answer(list);
        }}
      />,
    );
    const button = await screen.findByRole("button", { name: "Claude von Ada Demo trennen" });
    await act(async () => {
      fireEvent.click(button);
    });
    expect(calls).toContain("DELETE /api/assistants/demo-claude-ada");
    expect(await screen.findByText("Claude ist getrennt.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Claude von Ada Demo trennen" })).toBeNull();
    expect(screen.getByText("Zugelassene KI-Assistenten")).toBeTruthy();
  });

  it("warns when the address only works at home, and says when none is approved", async () => {
    render(
      <AiAssistantsPage
        texts={createTexts("en")}
        app="CustosHome"
        fetcher={async () => answer({ mcp: "http://192.168.1.20:8080/mcp", assistants: [] })}
      />,
    );
    expect(await screen.findByText(/only works inside your own network/u)).toBeTruthy();
    expect(screen.getByText("No AI assistant is approved yet.")).toBeTruthy();
  });

  it("says when the list cannot be loaded", async () => {
    render(
      <AiAssistantsPage texts={createTexts("en")} app="X" fetcher={async () => answer({}, 500)} />,
    );
    expect(await screen.findByText("The AI assistants could not be loaded.")).toBeTruthy();
  });

  it("knows addresses that only work at home", () => {
    for (const a of [
      "http://home.example/mcp",
      "https://localhost/mcp",
      "https://custoshome/mcp",
      "https://nas.local/mcp",
      "https://10.0.0.2/mcp",
      "https://172.20.1.1/mcp",
      "https://192.168.0.5/mcp",
      "https://100.100.1.1/mcp",
      "https://[::1]/mcp",
      "https://[fd00::1]/mcp",
      "no address",
    ])
      expect(onlyLocal(a), a).toBe(true);
    for (const a of [
      "https://home.example/mcp",
      "https://203.0.113.9/mcp",
      "https://[2001:db8::1]/mcp",
    ])
      expect(onlyLocal(a), a).toBe(false);
    expect(serverName("Custos Home")).toBe("custos-home");
    expect(serverName("—")).toBe("app");
  });
});

describe("pairing new AI assistants (#299)", () => {
  it("opens pairing for two minutes with a countdown and closes it again", async () => {
    const at = Date.UTC(2026, 11, 14, 9);
    let list = demoAiAssistants(at);
    const calls: string[] = [];
    render(
      <AiAssistantsPage
        texts={createTexts("en")}
        app="CustosHome"
        now={() => at}
        fetcher={async (url, init) => {
          calls.push(`${init?.method ?? "GET"} ${String(url)} ${String(init?.body ?? "")}`);
          if (init?.method === "PUT") {
            const open = (JSON.parse(String(init.body)) as { open: boolean }).open;
            list = { ...list, pairing: { mode: "window", until: open ? at + 120_000 : null } };
            return answer(list.pairing);
          }
          return answer(list);
        }}
      />,
    );
    expect(await screen.findByText(/accepts no new AI assistant right now/u)).toBeTruthy();
    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Allow a new AI assistant for 2 minutes" }),
      );
    });
    expect(calls).toContain('PUT /api/assistants/pairing {"open":true}');
    expect(screen.getByRole("timer").textContent).toBe("2:00");
    expect(screen.getByText("Pairing open")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Close now" }));
    });
    expect(calls).toContain('PUT /api/assistants/pairing {"open":false}');
    expect(screen.queryByRole("timer")).toBeNull();
  });

  it("asks for a fresh sign-in, in German, and hides pairing when the server accepts all", async () => {
    render(
      <AiAssistantsPage
        texts={createTexts("de")}
        app="CustosHome"
        fetcher={async (_url, init) =>
          init?.method === "PUT"
            ? answer({ error: "x", code: "not-fresh" }, 403)
            : answer(demoAiAssistants())
        }
      />,
    );
    const start = await screen.findByRole("button", {
      name: "Neuen KI-Assistenten 2 Minuten lang zulassen",
    });
    await act(async () => {
      fireEvent.click(start);
    });
    expect(screen.getByText("Bitte bestätige zuerst, dass du es bist.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Neu anmelden" }).getAttribute("href")).toMatch(
      /^\/signin\/fresh\?next=/u,
    );
    cleanup();
    render(
      <AiAssistantsPage
        texts={createTexts("en")}
        app="CustosHome"
        fetcher={async () =>
          answer({ ...demoAiAssistants(), pairing: { mode: "open", until: null } })
        }
      />,
    );
    expect(await screen.findByText("https://home.example/mcp")).toBeTruthy();
    expect(screen.queryByText("New AI assistants")).toBeNull();
  });

  it("writes the time left as m:ss", () => {
    expect(countdown(120)).toBe("2:00");
    expect(countdown(61.2)).toBe("1:02");
    expect(countdown(-3)).toBe("0:00");
  });
});

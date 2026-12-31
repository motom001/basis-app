import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { createDemoRights } from "../rights/demo.js";
import { callsOfHref } from "../calls/calls.js";
import { createTexts } from "../texts/texts.js";
import { AiAssistantList, AiAssistantPage } from "./AiAssistantsArea.js";
import { useAiAssistants } from "./AiAssistantsPage.js";
import { demoAiAssistants } from "./demo.js";

afterEach(cleanup);

const answer = (body: unknown, status = 200) =>
  new Response(body === null ? null : JSON.stringify(body), { status });

/** List and page as an app puts them in the middle and on the right, sharing one view. */
function Area({ start, fetcher }: { start?: string; fetcher: typeof fetch }) {
  const texts = createTexts("de");
  const [entry, setEntry] = useState(start);
  const view = useAiAssistants({ texts, fetcher, now: () => 0 });
  const hrefOf = (e?: string) => `/workbench/ai-assistants${e ? `/${e}` : ""}`;
  const go = (href: string) => setEntry(href.split("/")[3]);
  return (
    <>
      <AiAssistantList
        view={view}
        texts={texts}
        {...(entry ? { current: entry } : {})}
        hrefOf={hrefOf}
      />
      <AiAssistantPage
        view={view}
        texts={texts}
        app="CustosHome"
        {...(entry ? { entry } : {})}
        hrefOf={hrefOf}
        go={go}
        rightsHref="/workbench/rights"
        fetcher={fetcher}
        rightsApi="/api/rights"
        callsHref={(a) => callsOfHref("/workbench/calls", "assistant", a.id)}
      />
    </>
  );
}

describe("AI assistants in three columns (#324)", () => {
  it("lists the help first, then the connected ones, and shows the guide without a choice", async () => {
    render(<Area fetcher={async () => answer(demoAiAssistants())} />);
    const help = await screen.findByRole("link", { name: /Hilfe: anbinden und zulassen/u });
    expect(help.getAttribute("href")).toBe("/workbench/ai-assistants/help");
    expect(screen.getByRole("link", { name: /Claude Code/u })).toBeTruthy();
    // The guide on the right, without the list of approved ones (it stands in the middle).
    expect(await screen.findByText("https://home.example/mcp")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /trennen/u })).toBeNull();
  });

  it("shows one like a person: basics, rights, calls, and disconnects it after asking", async () => {
    const calls: string[] = [];
    let list = demoAiAssistants();
    render(
      <Area
        start="demo-claude"
        fetcher={async (url, init) => {
          if (String(url) === "/api/rights") return answer(createDemoRights().answer());
          calls.push(`${init?.method ?? "GET"} ${String(url)}`);
          if (init?.method === "DELETE") {
            list = { ...list, assistants: list.assistants.slice(1) };
            return answer(null, 204);
          }
          return answer(list);
        }}
      />,
    );
    expect(await screen.findByRole("heading", { name: "Claude", level: 1 })).toBeTruthy();
    expect(screen.getByText("Zugelassen von")).toBeTruthy();
    expect(screen.getAllByText("Zuletzt benutzt").length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Seine Berechtigungen bearbeiten" })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Aufrufe von Claude zeigen" }).getAttribute("href"),
    ).toBe("/workbench/calls?who=assistant%3Ademo-claude");
    // Its rights in short: a line per package, with a number where only some tools are allowed.
    const table = await screen.findByRole("table");
    expect(
      within(table)
        .getAllByRole("row")
        .map((r) => [...r.children].map((c) => c.textContent)),
    ).toEqual([
      ["Paket", "Ohne Rückfrage", "Nach Rückfrage"],
      ["Docker", "Lesen", "Ausführen"],
      ["Home Assistant", "Lesen, Ausführen (1 von 2)", "–"],
      ["Omada-Netzwerk", "Lesen", "–"],
    ]);
    // The last "Trennen" is the button of the section; the jump above it has the same name.
    fireEvent.click(screen.getAllByRole("button", { name: "Trennen" }).at(-1)!);
    const ask = screen.getByText(/Claude von Ada Demo trennen\?/u);
    await act(async () => {
      fireEvent.click(within(ask).getByRole("button", { name: "Trennen" }));
    });
    expect(calls).toContain("DELETE /api/assistants/demo-claude");
    // Back to the guide.
    expect(await screen.findByText("https://home.example/mcp")).toBeTruthy();
  });

  it("counts packages without access, and says when the rights cannot be loaded", async () => {
    const page = (rights: () => Response) => (
      <Area
        start="demo-other"
        fetcher={async (url) =>
          String(url) === "/api/rights" ? rights() : answer(demoAiAssistants())
        }
      />
    );
    render(page(() => answer(createDemoRights().answer())));
    expect(await screen.findByText("Kein Zugriff auf 1 weiteres Paket.")).toBeTruthy();
    expect(screen.queryByRole("rowheader", { name: "Docker" })).toBeNull();
    cleanup();
    render(page(() => answer({}, 500)));
    expect(
      await screen.findByText("Die Berechtigungen konnten nicht geladen werden."),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Seine Berechtigungen bearbeiten" })).toBeTruthy();
  });
});

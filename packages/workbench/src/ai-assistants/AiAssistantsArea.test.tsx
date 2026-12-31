import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { WorkbenchContext, type WorkbenchContextValue } from "../web/frame.js";
import { AiAssistantList, AiAssistantPage } from "./AiAssistantsArea.js";
import { useAiAssistants } from "./AiAssistantsPage.js";
import { demoAiAssistants } from "./demo.js";

afterEach(cleanup);

const answer = (body: unknown, status = 200) =>
  new Response(body === null ? null : JSON.stringify(body), { status });

const workbench = {
  area: "ai-assistants",
  helpHref: (area: string) => `https://manual.demo.invalid/de/${area}/`,
} as unknown as WorkbenchContextValue;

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
        logHref={(a) => `/workbench/log?via=${a.id}`}
      />
    </>
  );
}

describe("AI assistants in three columns (#324)", () => {
  it("lists only the connected ones, and leads to the guide without opening pairing", async () => {
    const calls: string[] = [];
    render(
      <WorkbenchContext value={workbench}>
        <Area
          start="demo-claude-ada"
          fetcher={async (url, init) => {
            calls.push(`${init?.method ?? "GET"} ${String(url)}`);
            return answer(demoAiAssistants());
          }}
        />
      </WorkbenchContext>,
    );
    expect(await screen.findByRole("link", { name: /Claude Code/u })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /anbinden und zulassen/u })).toBeNull();
    // The "?" beside the title of the list opens the manual at this area.
    expect(
      screen.getAllByRole("link", { name: "Hilfe zu KI-Assistenten" })[0]!.getAttribute("href"),
    ).toBe("https://manual.demo.invalid/de/ai-assistants/");
    const add = screen.getByRole("link", { name: "+ KI-Assistent" });
    expect(add.getAttribute("href")).toBe("/workbench/ai-assistants/new");
    expect(add.getAttribute("aria-current")).toBeNull();
    expect(calls.every((c) => c.startsWith("GET "))).toBe(true);
  });

  it.each([undefined, "new", "help"])("shows the guide at the entry %s", async (start) => {
    render(<Area {...(start ? { start } : {})} fetcher={async () => answer(demoAiAssistants())} />);
    // The guide on the right, without the list of approved ones (it stands in the middle).
    expect(await screen.findByText("https://home.example/mcp")).toBeTruthy();
    expect(screen.getByRole("link", { name: "+ KI-Assistent" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(screen.queryByRole("button", { name: /trennen/u })).toBeNull();
    // Outside the Workbench there is no manual to lead to.
    expect(screen.queryByRole("link", { name: "Hilfe zu KI-Assistenten" })).toBeNull();
  });

  it("shows one like a person: basics, rights, log, and disconnects it after asking", async () => {
    const calls: string[] = [];
    let list = demoAiAssistants();
    render(
      <Area
        start="demo-claude-ada"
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
    expect(await screen.findByRole("heading", { name: "Claude", level: 1 })).toBeTruthy();
    // Who is responsible stands in the head and in the basics, with who gets the approvals.
    expect(screen.getAllByText("Verantwortlich")).toHaveLength(2);
    expect(screen.getByText(/^Er handelt für Ada Demo\. Nur Ada Demo bekommt/u)).toBeTruthy();
    expect(screen.getAllByText("Zuletzt benutzt").length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Seine Berechtigungen bearbeiten" })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Anfragen von Claude zeigen" }).getAttribute("href"),
    ).toBe("/workbench/log?via=demo-claude-ada");
    // The last "Trennen" is the button of the section; the jump above it has the same name.
    fireEvent.click(screen.getAllByRole("button", { name: "Trennen" }).at(-1)!);
    const ask = screen.getByText(/Claude von Ada Demo trennen\?/u);
    await act(async () => {
      fireEvent.click(within(ask).getByRole("button", { name: "Trennen" }));
    });
    expect(calls).toContain("DELETE /api/assistants/demo-claude-ada");
    // Back to the guide.
    expect(await screen.findByText("https://home.example/mcp")).toBeTruthy();
  });
});

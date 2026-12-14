import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { DEMO_OPENAPI } from "./demo.js";
import { ToolList, ToolPage } from "./ToolsPage.js";
import { callUrl, operationsOf, useTools, valuesOf, type ToolsView } from "./tools.js";

afterEach(cleanup);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function Both({
  fetcher,
  entry,
  language = "en",
}: {
  fetcher: typeof fetch;
  entry?: string;
  language?: string;
}) {
  const texts = createTexts(language);
  const view: ToolsView = useTools({ fetcher, language });
  return (
    <>
      <ToolList
        view={view}
        texts={texts}
        hrefOf={(e) => `/workbench/tools/${e ?? ""}`}
        me="a1"
        {...(entry ? { current: entry } : {})}
      />
      <ToolPage view={view} texts={texts} fetcher={fetcher} {...(entry ? { entry } : {})} />
    </>
  );
}

describe("tools", () => {
  it("turns the description into operations, one per connection", () => {
    const ops = operationsOf(DEMO_OPENAPI);
    expect(ops.map((o) => o.id)).toEqual([
      "shelf.add",
      "shelf.list",
      "wallbox.@carport.status",
      "wallbox.@garage.status",
    ]);
    const list = ops.find((o) => o.id === "shelf.list")!;
    expect(list.fields.map((f) => f.name)).toEqual(["limit", "full"]);
    const add = ops.find((o) => o.id === "shelf.add")!;
    expect(add.fields).toEqual([
      { name: "item", schema: { type: "string", minLength: 1 }, required: true },
    ]);
    expect(valuesOf(list.fields, { limit: "2", full: "true" })).toEqual({ limit: 2, full: true });
    expect(callUrl("/rest/v1", list, { limit: 2 })).toBe("/rest/v1/shelf/list?limit=2");
    expect(callUrl("/rest/v1", ops[2]!, {})).toBe("/rest/v1/wallbox/%40carport/status");
  });

  it("lists, finds and shows the view of another person", async () => {
    const urls: string[] = [];
    const fetcher: typeof fetch = async (url, init) => {
      urls.push(
        `${String(url)} ${(init?.headers as Record<string, string> | undefined)?.["view-as"] ?? ""}`.trim(),
      );
      if (String(url).endsWith("/viewers"))
        return json({
          people: [
            { id: "a1", name: "Ada Demo" },
            { id: "l1", name: "Lea Demo" },
          ],
          assistants: [{ id: "connection:g7", app: "Claude", person: "Lea Demo" }],
        });
      return json(DEMO_OPENAPI);
    };
    render(<Both fetcher={fetcher} entry="shelf.list" />);
    expect(await screen.findAllByText("See the shelf")).toBeTruthy();
    expect(screen.getByText("4 of 4 tools")).toBeTruthy();
    await act(async () => {
      fireEvent.change(screen.getByPlaceholderText("Search tools"), {
        target: { value: "garage" },
      });
    });
    expect(screen.getByText("1 of 4 tools")).toBeTruthy();
    await act(async () => {
      fireEvent.change(screen.getByPlaceholderText("Search tools"), { target: { value: "" } });
    });
    // Chips as on Connections (#317): one level, then all again.
    const chips = screen.getByRole("group", { name: "Show only" });
    fireEvent.click(within(chips).getByRole("button", { name: "Read" }));
    expect(screen.queryByText("4 of 4 tools")).toBeNull();
    fireEvent.click(within(chips).getByRole("button", { name: "All" }));
    expect(screen.getByText("4 of 4 tools")).toBeTruthy();
    // "View as" offers everyone but oneself and asks the server for that person's description.
    const select = (await screen.findByLabelText("View as")) as HTMLSelectElement;
    expect([...select.options].map((o) => o.text)).toEqual([
      "Myself",
      "Claude (Lea Demo)",
      "Lea Demo",
    ]);
    await act(async () => {
      fireEvent.change(select, { target: { value: "connection:g7" } });
    });
    expect(urls.at(-1)).toBe("/rest/v1/openapi.json?lang=en&as=connection%3Ag7");
    expect(await screen.findByText(/You see what Claude \(Lea Demo\) sees/)).toBeTruthy();
    // A read call carries the view along.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Call" }));
    });
    expect(urls.at(-1)).toBe("/rest/v1/shelf/list connection:g7");
  });

  it("calls a write tool, shows the preview and carries it out after the confirmation", async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const fetcher: typeof fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      if (String(url).includes("openapi.json")) return json(DEMO_OPENAPI);
      const confirmation = (init?.headers as Record<string, string> | undefined)?.confirmation;
      return confirmation
        ? json({ text: "Put Rice on the shelf." })
        : json(
            {
              status: "preview",
              preview: "Would put Rice on the shelf.",
              confirmation: "bas_cf_x",
              expiresAt: 0,
            },
            202,
          );
    };
    render(<Both fetcher={fetcher} entry="shelf.add" language="de" />);
    expect(await screen.findByRole("heading", { name: "Put on the shelf" })).toBeTruthy();
    expect(screen.getByText(/Schreiben nach Bestätigung:/)).toBeTruthy();
    await act(async () => {
      fireEvent.change(screen.getByLabelText(/item/), { target: { value: "Rice" } });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Aufrufen" }));
    });
    expect(await screen.findByText("Would put Rice on the shelf.")).toBeTruthy();
    expect(calls.at(-1)!.init!.body).toBe('{"item":"Rice"}');
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Bestätigen und ausführen" }));
    });
    expect(await screen.findAllByText("Put Rice on the shelf.")).toBeTruthy();
    const last = calls.at(-1)!;
    expect(last.url).toBe("/rest/v1/shelf/add");
    expect((last.init!.headers as Record<string, string>).confirmation).toBe("bas_cf_x");
  });

  it("says when it cannot load", async () => {
    render(<Both fetcher={async () => json({}, 500)} />);
    expect(await screen.findByText("The tools could not be loaded.")).toBeTruthy();
  });
});

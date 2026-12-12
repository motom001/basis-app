import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { DEMO_ERRORS } from "./demo.js";
import { ErrorDetail, ErrorList, ErrorsLead } from "./ErrorsPage.js";

afterEach(cleanup);
const answer = (body: unknown, status = 200) =>
  new Response(body === null ? null : JSON.stringify(body), { status });

describe("reported errors pages", () => {
  it("lists open errors, and done ones on demand", async () => {
    const urls: string[] = [];
    render(
      <ErrorList
        texts={createTexts("en")}
        current={DEMO_ERRORS[0]!.id}
        hrefOf={(id) => `/workbench/errors/${id}`}
        fetcher={async (url) => {
          urls.push(String(url));
          return answer(String(url).includes("done=1") ? [] : DEMO_ERRORS);
        }}
      />,
    );
    expect(
      await screen.findByText("Cannot read properties of undefined (reading 'floor')"),
    ).toBeTruthy();
    expect(screen.getAllByRole("link")[0]?.getAttribute("aria-current")).toBe("page");
    expect(screen.getByText(/^14 times/u)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("checkbox"));
    });
    expect(urls.at(-1)).toBe("/api/workbench/errors?done=1");
    expect(screen.getByText("No error marked as done.")).toBeTruthy();
  });

  it("shows one error, marks it done and links a prefilled issue", async () => {
    const group = DEMO_ERRORS[0]!;
    const calls: string[] = [];
    render(
      <ErrorDetail
        texts={createTexts("de")}
        id={group.id}
        app={{ name: "Demo House", version: "0.42.0", repository: "demo/demo-house" }}
        template="bug.yml"
        fetcher={async (url, init) => {
          calls.push(`${init?.method ?? "GET"} ${String(url)}`);
          if (init?.method === "PUT")
            return answer({ ...group, done: "2026-12-12T10:00:00Z", doneBy: "demo-sam" });
          return answer(group);
        }}
      />,
    );
    expect(await screen.findByText("14-mal")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Auf GitHub melden" });
    const url = new URL(link.getAttribute("href") ?? "");
    expect(url.pathname).toBe("/demo/demo-house/issues/new");
    expect(url.searchParams.get("template")).toBe("bug.yml");
    expect(url.searchParams.get("body")).toContain("0.41.0, 0.42.0");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Als erledigt markieren" }));
    });
    expect(calls.at(-1)).toBe(`PUT /api/workbench/errors/${group.id}/done`);
    expect(screen.getByText(/Als erledigt markiert von demo-sam/u)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Wieder öffnen" })).toBeTruthy();
  });

  it("says when the error is gone, and leads into the area", async () => {
    render(
      <ErrorDetail
        texts={createTexts("en")}
        id="0000000000000000"
        app={{ name: "x", version: "1" }}
        fetcher={async () => answer({}, 404)}
      />,
    );
    expect(await screen.findByText("This error is no longer there.")).toBeTruthy();
    cleanup();
    render(<ErrorsLead texts={createTexts("en")} />);
    expect(screen.getByRole("heading", { name: "Reported errors" })).toBeTruthy();
  });
});

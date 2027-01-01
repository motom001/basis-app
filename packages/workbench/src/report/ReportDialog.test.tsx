import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { DEMO_ERRORS } from "../errors/demo.js";
import { DEMO_DETAILS, DEMO_REPORTS } from "./demo.js";
import { errorsArea } from "./errorsArea.js";
import { ReportDialog } from "./ReportDialog.js";

afterEach(cleanup);
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("report an error as a window", () => {
  const dialog = () => (
    <ReportDialog
      texts={createTexts("en")}
      details={() => DEMO_DETAILS}
      fetcher={async (url) =>
        String(url).endsWith("/mine") ? answer([]) : answer({ id: "r-1" }, 201)
      }
      onClose={() => {}}
    />
  );
  const field = () => screen.getByLabelText<HTMLTextAreaElement>("What happened?");

  it("keeps what was typed until it is sent", async () => {
    const first = render(dialog());
    expect(screen.getByRole("dialog", { name: "Report an error" })).toBeTruthy();
    await act(async () => {
      fireEvent.change(field(), { target: { value: "Page stays empty" } });
    });
    first.unmount();
    const second = render(dialog());
    expect(field().value).toBe("Page stays empty");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
    });
    expect(screen.getByText(/Your report has arrived/u)).toBeTruthy();
    second.unmount();
    await act(async () => {
      render(dialog());
    });
    expect(field().value).toBe("");
  });
});

describe("the area with reports and errors", () => {
  const report = DEMO_REPORTS[0]!;
  const show = async (entry?: string) => {
    const area = errorsArea({
      texts: createTexts("en"),
      entry,
      app: { name: "Demo", version: "0.42.0", repository: "demo-owner/demo-app" },
      hrefOf: (id) => `/workbench/errors/${id}`,
      onRemoved: () => {},
      nameOf: () => "Anna Beispiel",
      fetcher: async (url) =>
        answer(
          String(url).endsWith(report.id)
            ? report
            : String(url).endsWith("/reports")
              ? [report]
              : DEMO_ERRORS,
        ),
    });
    await act(async () => {
      render(
        <>
          {area.list}
          {area.page}
        </>,
      );
    });
  };

  it("lists reports from people above the errors the app caught", async () => {
    await show();
    const lists = screen.getAllByRole("list").map((l) => l.getAttribute("aria-label"));
    expect(lists).toEqual(["Reports from people", "Caught by the app"]);
    expect(document.querySelector(`a[href="/workbench/errors/report-${report.id}"]`)).toBeTruthy();
    expect(screen.getByText(/Everybody can report one, too/u)).toBeTruthy();
  });

  it("opens the chosen report", async () => {
    await show(`report-${report.id}`);
    expect(screen.getByRole("link", { name: "Open a prefilled GitHub issue" })).toBeTruthy();
  });
});

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { DEMO_DETAILS, DEMO_MY_REPORTS, DEMO_REPORTS } from "./demo.js";
import { MyReports, ReportDetail, ReportList, ReportProblem } from "./ReportPage.js";

afterEach(cleanup);
const answer = (body: unknown, status = 200) =>
  new Response(body === null ? null : JSON.stringify(body), { status });

describe("report a problem", () => {
  it("shows the details that go along, sends the text and confirms", async () => {
    const sent: unknown[] = [];
    render(
      <ReportProblem
        texts={createTexts("en")}
        details={() => DEMO_DETAILS}
        fetcher={async (url, init) => {
          if (String(url).endsWith("/mine")) return answer([]);
          sent.push(JSON.parse(String(init?.body)));
          return answer({ id: "r-1" }, 201);
        }}
      />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
    });
    expect(screen.getByText("Please describe briefly what happened.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Show technical details/u }));
    expect(screen.getByText(/Last pages: \/rooms/u)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("What happened?"), {
      target: { value: "Page stays empty" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
    });
    expect(sent).toEqual([{ text: "Page stays empty", details: DEMO_DETAILS, images: [] }]);
    expect(await screen.findByText(/Your report has arrived/u)).toBeTruthy();
    expect(await screen.findByText("You have not reported anything yet.")).toBeTruthy();
  });

  it("copies text and details for an e-mail, and shows the server's reason", async () => {
    let copied = "";
    render(
      <ReportProblem
        texts={createTexts("de")}
        details={() => DEMO_DETAILS}
        mine={false}
        clipboard={{
          writeText: async (text) => {
            copied = text;
          },
        }}
        fetcher={async () =>
          answer({ error: "workbench.report.problem.image-size", values: { max: 5 } }, 413)
        }
      />,
    );
    fireEvent.change(screen.getByLabelText("Was ist passiert?"), {
      target: { value: "Seite bleibt leer" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "In die Zwischenablage kopieren" }));
    });
    expect(copied).toContain("Seite bleibt leer\n\n--- Technical details ---");
    expect(screen.getByText(/^Kopiert/u)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Senden" }));
    });
    expect(screen.getByText("Ein Bild darf höchstens 5 MB groß sein.")).toBeTruthy();
  });

  it("lists my reports, removed ones without text", async () => {
    render(<MyReports texts={createTexts("en")} fetcher={async () => answer(DEMO_MY_REPORTS)} />);
    expect(await screen.findByText("removed by the admins")).toBeTruthy();
    expect(screen.getAllByText("done")).toHaveLength(2);
    expect(screen.getByText("open")).toBeTruthy();
  });
});

describe("reports in the Workbench", () => {
  it("lists open reports with the person's name", async () => {
    render(
      <ReportList
        texts={createTexts("en")}
        hrefOf={(id) => `/workbench/errors/report-${id}`}
        nameOf={(a) => (a === "demo-anna" ? "Anna Beispiel" : a)}
        fetcher={async () => answer(DEMO_REPORTS.filter((r) => !r.done))}
      />,
    );
    expect(await screen.findByText(/^Anna Beispiel ·/u)).toBeTruthy();
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });

  it("opens a prefilled issue without the account, and marks done", async () => {
    const report = DEMO_REPORTS[0]!;
    const calls: string[] = [];
    render(
      <ReportDetail
        texts={createTexts("en")}
        id={report.id}
        repository="demo-owner/demo-app"
        template="bug.yml"
        fetcher={async (url, init) => {
          calls.push(`${init?.method ?? "GET"} ${String(url)}`);
          return answer(
            init?.method === "PUT"
              ? { ...report, done: "2026-12-12T10:00:00Z", doneBy: "demo-admin" }
              : report,
          );
        }}
      />,
    );
    const issue = await screen.findByRole("link", { name: "Open a prefilled GitHub issue" });
    const href = new URL(issue.getAttribute("href") ?? "");
    expect(href.pathname).toBe("/demo-owner/demo-app/issues/new");
    expect(href.searchParams.get("template")).toBe("bug.yml");
    expect(href.searchParams.get("body")).toContain("Demo 0.42.0 (3f9c2a1)");
    expect(href.searchParams.get("body")).not.toContain("demo-anna");
    expect(screen.getByRole("img", { name: "leere-seite.png" }).getAttribute("src")).toBe(
      `/api/workbench/reports/${report.id}/images/1`,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mark as done" }));
    });
    expect(calls).toContain(`PUT /api/workbench/reports/${report.id}/done`);
    expect(screen.getByText(/Marked as done by demo-admin/u)).toBeTruthy();
  });
});

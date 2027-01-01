import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { DEMO_HEALTH } from "./demo.js";
import { HealthPage } from "./HealthPage.js";

afterEach(cleanup);

const answer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("system health page", () => {
  it("shows load, storage per folder, workers and slow queries", async () => {
    const calls: string[] = [];
    render(
      <HealthPage
        texts={createTexts("en")}
        every={0}
        fetcher={async (url) => {
          calls.push(String(url));
          return answer(DEMO_HEALTH);
        }}
      />,
    );
    expect(await screen.findByRole("heading", { name: "Load" })).toBeTruthy();
    expect(calls).toEqual(["/api/workbench/health"]);
    expect(screen.getByText("Same disk as Data.")).toBeTruthy();
    expect(screen.getAllByText("getting short").length).toBeGreaterThan(0);
    expect(screen.getByText("Weather forecast")).toBeTruthy();
    expect(screen.getByText("demo.weather")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Slow store queries" })).toBeTruthy();
  });

  it("shows processes by name, the whole server and mounted folders", async () => {
    render(
      <HealthPage texts={createTexts("en")} every={0} fetcher={async () => answer(DEMO_HEALTH)} />,
    );
    expect(await screen.findByRole("cell", { name: "App (node)" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "pdftoppm" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "The whole server" })).toBeTruthy();
    expect(screen.getByRole("meter", { name: "/media/photos" })).toBeTruthy();
    const backups = screen.getByRole("meter", { name: "Backups" });
    expect(backups.getAttribute("aria-valuetext")).toBe(
      "91 % used, Warning below 3.2 GB free, Limit below 2 GB free",
    );
  });

  it("says what is not available instead of guessing, and hides queries without a measure", async () => {
    const blind = {
      ...DEMO_HEALTH,
      load: {
        ...DEMO_HEALTH.load,
        now: { ...DEMO_HEALTH.load.now, cpu: null, rx: null },
        history: [],
      },
      queries: null,
    };
    render(<HealthPage texts={createTexts("de")} every={0} fetcher={async () => answer(blind)} />);
    expect(await screen.findByRole("heading", { name: "Auslastung" })).toBeTruthy();
    expect(screen.getAllByText("nicht verfügbar")).toHaveLength(2);
    expect(screen.queryByRole("slider")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Langsame Abfragen" })).toBeNull();
  });

  it("saves thresholds and shows the problem the server names", async () => {
    let put = 0;
    render(
      <HealthPage
        texts={createTexts("en")}
        every={0}
        fetcher={async (_url, init) => {
          if (init?.method !== "PUT") return answer(DEMO_HEALTH);
          put += 1;
          return put === 1
            ? answer({ error: "workbench.health.storage.problem.order" }, 422)
            : answer(DEMO_HEALTH.storage);
        }}
      />,
    );
    const save = await screen.findByRole("button", { name: "Save" });
    await act(async () => {
      fireEvent.click(save);
    });
    expect(
      screen.getByText("The warning threshold must be at least as high as the limit."),
    ).toBeTruthy();
    await act(async () => {
      fireEvent.click(save);
    });
    expect(screen.getByText("Saved and measured again.")).toBeTruthy();
  });

  it("says when it cannot load", async () => {
    render(
      <HealthPage texts={createTexts("en")} every={0} fetcher={async () => answer({}, 500)} />,
    );
    expect(await screen.findByText("System health could not be loaded.")).toBeTruthy();
  });
});

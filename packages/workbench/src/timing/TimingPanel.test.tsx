import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { demoMeasurement } from "./demo.js";
import { createMeasurement } from "./measurement.js";
import { DeveloperModeSwitch, TimingPanel } from "./TimingPanel.js";

afterEach(cleanup);

describe("timing in the browser", () => {
  it("measures requests per page only while on", async () => {
    let clock = 0;
    const paints: (() => void)[] = [];
    const m = createMeasurement({
      fetch: async () => {
        clock += 40;
        return new Response('{"ok":true}', {
          status: 200,
          headers: { "server-timing": 'app;dur=20, store;dur=8;desc="2", total;dur=22' },
        });
      },
      now: () => clock,
      resource: () => undefined,
      nextPaint: (done) => paints.push(done),
      path: () => "/rooms",
    });
    await m.fetch("/api/rooms");
    expect(m.page.requests).toHaveLength(0);
    m.setOn(true);
    const response = await m.fetch("/api/rooms", { method: "post" });
    expect(await response.json()).toEqual({ ok: true });
    expect(m.page.requests[0]).toMatchObject({
      method: "POST",
      status: 200,
      total: 40,
      line: 18,
      store: 8,
      storeCount: 2,
      processing: 12,
    });
    clock += 16;
    paints[0]?.();
    expect(m.page.requests[0]?.paint).toBe(16);
    expect(m.page.untilShown).toBe(56);
    m.newPage("/weather");
    expect(m.page).toMatchObject({ path: "/weather", requests: [] });
  });

  it("shows the parts, sums the page and copies for support", async () => {
    let copied = "";
    render(
      <TimingPanel
        measurement={demoMeasurement()}
        texts={createTexts("en")}
        clipboard={{
          writeText: async (t) => {
            copied = t;
          },
        }}
      />,
    );
    expect(screen.getByText("185 ms until shown")).toBeTruthy();
    expect(screen.getByText(/^2 requests/u)).toBeTruthy();
    expect(screen.getByText("7 store queries 63 ms")).toBeTruthy();
    expect(screen.getByText(/^All requests together:/u)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy for support" }));
    });
    expect(copied).toContain("GET /api/weather/today 504");
    fireEvent.click(screen.getByRole("button", { name: /until shown/u }));
    expect(screen.queryByText("Copy for support")).toBeNull();
  });

  it("switches the developer mode for the own account", async () => {
    const calls: string[] = [];
    let changed: boolean | null = null;
    render(
      <DeveloperModeSwitch
        texts={createTexts("de")}
        onChange={(on) => (changed = on)}
        fetcher={async (_url, init) => {
          calls.push(init?.method ?? "GET");
          return new Response(JSON.stringify({ on: init?.method === "PUT", allowed: true }));
        }}
      />,
    );
    const box = await screen.findByLabelText("Entwicklermodus: zeigen, wo die Zeit bleibt");
    await act(async () => {
      fireEvent.click(box);
    });
    expect(calls).toEqual(["GET", "PUT"]);
    expect(changed).toBe(true);
  });
});

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAINTENANCE_ASK_MS,
  MAINTENANCE_BAR_TEXTS_DE,
  MaintenanceBar,
  durationText,
  maintenanceChanged,
  type MaintenanceInfo,
} from "./MaintenanceBar.js";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function server(first: Partial<MaintenanceInfo>) {
  let info: Partial<MaintenanceInfo> | null = first;
  const fetcher = vi.fn(async () =>
    info ? Response.json(info) : new Response("", { status: 503 }),
  );
  return { fetcher: fetcher as typeof fetch, set: (next: typeof info) => (info = next) };
}
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe("maintenance bar (#557)", () => {
  it("counts down, turns active without loading the page again, and goes away", async () => {
    const s = server({ maintenance: "announced", secondsUntilStart: 90, text: "Update" });
    render(<MaintenanceBar admin href="/workbench/maintenance-mode" fetcher={s.fetcher} />);
    await pass(0);
    expect(screen.getByRole("alert").textContent).toMatch(/signed out in 2 minutes.*Update\./u);
    expect(screen.getByRole("link").getAttribute("href")).toBe("/workbench/maintenance-mode");
    s.set({ maintenance: "announced", secondsUntilStart: 50 });
    await pass(MAINTENANCE_ASK_MS);
    await pass(5000);
    expect(screen.getByRole("alert").textContent).toContain("45 seconds");
    s.set({ maintenance: "active" });
    await pass(MAINTENANCE_ASK_MS);
    expect(screen.getByRole("status").textContent).toContain("Maintenance mode active.");
    // No answer keeps the bar.
    s.set(null);
    await pass(MAINTENANCE_ASK_MS);
    expect(screen.getByRole("status")).toBeTruthy();
    s.set({ maintenance: "off" });
    act(() => maintenanceChanged());
    await pass(0);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("sends people who may not administer to the sign-in page once it is active", async () => {
    const s = server({ maintenance: "announced", secondsUntilStart: 600 });
    const out = vi.fn();
    render(
      <MaintenanceBar
        admin={false}
        href="/x"
        onSignedOut={out}
        fetcher={s.fetcher}
        texts={MAINTENANCE_BAR_TEXTS_DE}
      />,
    );
    await pass(0);
    expect(screen.getByRole("alert").textContent).toContain("du wirst in 10 Minuten abgemeldet");
    expect(screen.queryByRole("link")).toBeNull();
    expect(out).not.toHaveBeenCalled();
    s.set({ maintenance: "active" });
    await pass(MAINTENANCE_ASK_MS);
    expect(out).toHaveBeenCalledTimes(1);
  });

  it("says durations in words", () => {
    expect(durationText(1, "en")).toBe("1 second");
    expect(durationText(61, "de")).toBe("2 Minuten");
    expect(durationText(3600, "en")).toBe("1 hour");
    expect(durationText(3900, "de")).toBe("1 Stunde, 5 Minuten");
  });
});

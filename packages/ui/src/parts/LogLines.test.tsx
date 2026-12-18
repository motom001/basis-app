import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LiveSwitch, LogLine, LogLines, logTime, useLive } from "./LogLines.js";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("log view (#406)", () => {
  it("shows the time alone today and with the date on other days", () => {
    const now = new Date(2026, 11, 18, 12, 0, 0);
    expect(logTime(new Date(2026, 11, 18, 10, 25, 23).toISOString(), "de", now)).toBe("10:25:23");
    expect(logTime(new Date(2026, 11, 17, 9, 5, 1).toISOString(), "de", now)).toBe(
      "17.12., 09:05:01",
    );
    expect(logTime(new Date(2025, 0, 2, 9, 5, 1).toISOString(), "de", now)).toBe(
      "02.01.25, 09:05:01",
    );
    expect(logTime("not a time", "de", now)).toBe("not a time");
  });

  it("puts time, tag and source first, the message below and marks warnings", () => {
    const now = new Date(2026, 11, 18, 12, 0, 0);
    render(
      <LogLines label="Log">
        <LogLine
          at={new Date(2026, 11, 18, 10, 25, 23).toISOString()}
          language="de"
          now={now}
          tag={<span>Warnung</span>}
          source="Werkbank · Prozess 2"
          title="Weather service did not answer in time"
          sub="demo-admin"
          tone="warn"
          href="/log/1"
          current
        />
      </LogLines>,
    );
    const link = screen.getByRole("link");
    expect(link.className).toContain("ba-logline--warn");
    expect(link.getAttribute("aria-current")).toBe("page");
    expect(link.textContent).toBe(
      "10:25:23WarnungWerkbank · Prozess 2Weather service did not answer in timedemo-admin",
    );
    expect(screen.getByRole("list", { name: "Log" })).toBeTruthy();
  });

  it("switches live and runs only while on", () => {
    vi.useFakeTimers();
    const run = vi.fn();
    function Live({ on }: { on: boolean }) {
      useLive(run, { on, every: 1000 });
      return <LiveSwitch label="Live" on={on} onChange={change} />;
    }
    const change = vi.fn();
    const { rerender } = render(<Live on />);
    act(() => {
      vi.advanceTimersByTime(2500);
    });
    expect(run).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("checkbox", { name: "Live" }));
    expect(change).toHaveBeenCalledWith(false);
    rerender(<Live on={false} />);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(run).toHaveBeenCalledTimes(2);
  });
});

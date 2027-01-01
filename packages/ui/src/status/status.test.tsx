import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CONNECTION_BAR_TEXTS_DE,
  CONNECTION_BAR_TEXTS_EN,
  ConnectionBar,
} from "./ConnectionBar.js";
import {
  type AppStatus,
  Reachability,
  isOutage,
  statusFetcher,
  watchedFetch,
} from "./reachability.js";
import { isPageFile, mayReload, watchPage } from "./stale.js";

afterEach(cleanup);

/** A clock and timers under the test's control, and a status the test sets. */
function world(first: AppStatus | null = { state: "running", version: "1", maintenance: "off" }) {
  let now = 0;
  let status: AppStatus | null = first;
  let timers: { at: number; f: () => void; id: number }[] = [];
  let next = 1;
  const asked = { count: 0 };
  const back = vi.fn();
  const r = new Reachability(
    {
      status: async () => {
        asked.count++;
        return status;
      },
      now: () => now,
      later: (f, ms) => {
        timers.push({ at: now + ms, f, id: next });
        return next++;
      },
      cancel: (id) => {
        timers = timers.filter((t) => t.id !== id);
      },
    },
    { onBack: back },
  );
  return {
    r,
    asked,
    back,
    set: (s: AppStatus | null) => (status = s),
    /** Lets time pass and runs the timers that are due. */
    async pass(ms: number) {
      now += ms;
      for (const t of timers.filter((t) => t.at <= now)) {
        timers = timers.filter((x) => x !== t);
        t.f();
      }
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    },
    get now() {
      return now;
    },
  };
}

describe("outage or not (#153)", () => {
  it("tells a proxy's answer from the app's own", () => {
    expect(isOutage(0, null)).toBe(true);
    expect(isOutage(502, null)).toBe(true);
    expect(isOutage(504, "Bad Gateway")).toBe(true);
    expect(isOutage(503, { starting: true, error: "starting" })).toBe(true);
    // Maintenance mode answers 503 with its status: no outage.
    expect(isOutage(503, { maintenance: "active", message: "…" })).toBe(false);
    expect(isOutage(503, { error: "busy" })).toBe(false);
    expect(isOutage(500, null)).toBe(false);
    expect(isOutage(404, null)).toBe(false);
  });
});

describe("Reachability (#153, #154)", () => {
  it("tries again every 10 seconds until the app is back, then says so for a moment", async () => {
    const w = world();
    await w.r.check();
    w.set(null);
    w.r.outage();
    expect(w.r.state).toMatchObject({ stage: "down", nextTry: 10_000 });
    await w.pass(10_000);
    expect(w.asked.count).toBe(2);
    expect(w.r.state).toMatchObject({ stage: "down", nextTry: 20_000 });
    w.set({ state: "running", version: "1" });
    await w.pass(10_000);
    expect(w.r.state.stage).toBe("back");
    expect(w.back).toHaveBeenCalledOnce();
    await w.pass(8000);
    expect(w.r.state.stage).toBe("ok");
  });

  it("says 'starting' while the start page answers, and looks at once after any answer", async () => {
    const w = world({ state: "starting", starting: true, version: "2" });
    w.r.outage(true);
    expect(w.r.state).toMatchObject({ stage: "down", starting: true });
    w.set({ state: "running", version: "2" });
    w.r.answer();
    await w.pass(0);
    expect(w.r.state.stage).toBe("back");
  });

  it("asks to reload once the server runs another version than the page", async () => {
    const w = world({ state: "running", version: "1.0.0" });
    await w.r.check();
    expect(w.r.state.newVersion).toBe(false);
    w.set({ state: "running", version: "1.1.0" });
    await w.pass(60_000);
    w.r.wake();
    await w.pass(0);
    expect(w.r.state).toMatchObject({ newVersion: true, version: "1.1.0" });
  });

  it("does not count the version a start page announces until the app runs", async () => {
    const w = world({ state: "running", version: "1" });
    await w.r.check();
    w.set({ state: "starting", starting: true, version: "2" });
    w.r.outage(true);
    await w.pass(10_000);
    expect(w.r.state.newVersion).toBe(false);
    w.set({ state: "running", version: "2" });
    await w.pass(10_000);
    expect(w.r.state.newVersion).toBe(true);
  });

  it("does not look again on every focus, only after a minute", async () => {
    const w = world();
    await w.r.check();
    w.r.wake();
    await w.pass(1000);
    expect(w.asked.count).toBe(1);
    await w.pass(60_000);
    w.r.wake();
    await w.pass(0);
    expect(w.asked.count).toBe(2);
  });
});

describe("watched fetch (#153)", () => {
  it("marks an outage on no connection or a proxy's 502, and ends it with any answer", async () => {
    const w = world();
    let answer: () => Promise<Response> = () => Promise.reject(new TypeError("Failed to fetch"));
    const f = watchedFetch(w.r, () => answer());
    await expect(f("/api/items")).rejects.toThrow("Failed to fetch");
    expect(w.r.state.stage).toBe("down");
    w.r.dismiss();
    answer = async () => new Response("Bad Gateway", { status: 502 });
    expect((await f("/api/items")).status).toBe(502);
    expect(w.r.state.stage).toBe("down");
    answer = async () =>
      new Response(JSON.stringify({ maintenance: "active", message: "…" }), { status: 503 });
    await f("/api/items");
    await w.pass(0);
    expect(w.r.state.stage).toBe("back");
  });

  it("does not count an aborted request", async () => {
    const w = world();
    const f = watchedFetch(w.r, () =>
      Promise.reject(Object.assign(new Error("aborted"), { name: "AbortError" })),
    );
    await expect(f("/x")).rejects.toThrow();
    expect(w.r.state.stage).toBe("ok");
  });

  it("reads the start page's 503 as a status and a proxy's 503 as none", async () => {
    const starting = statusFetcher(
      "/api/status",
      async () =>
        new Response(JSON.stringify({ state: "starting", starting: true }), { status: 503 }),
    );
    expect(await starting()).toMatchObject({ state: "starting" });
    const proxy = statusFetcher("/api/status", async () => new Response("down", { status: 503 }));
    expect(await proxy()).toBeNull();
  });
});

describe("stale page (#154)", () => {
  it("knows the page's own files and reloads itself at most once a minute", () => {
    const origin = "https://app.test";
    expect(isPageFile({ tagName: "SCRIPT", src: "/assets/index-1.js" }, origin)).toBe(true);
    expect(isPageFile({ tagName: "LINK", rel: "stylesheet", href: "/assets/a.css" }, origin)).toBe(
      true,
    );
    expect(isPageFile({ tagName: "LINK", rel: "icon", href: "/assets/a.png" }, origin)).toBe(false);
    expect(isPageFile({ tagName: "IMG", src: "/assets/a.png" }, origin)).toBe(false);
    expect(isPageFile({ tagName: "SCRIPT", src: "https://cdn.test/assets/x.js" }, origin)).toBe(
      false,
    );
    expect(mayReload(null, 0)).toBe(true);
    expect(mayReload(0, 30_000)).toBe(false);
    expect(mayReload(0, 60_000)).toBe(true);
    expect(mayReload(90_000, 0)).toBe(true);
  });

  it("marks the page stale when a lazily loaded part is gone", async () => {
    const w = world();
    const stop = watchPage(w.r);
    window.dispatchEvent(new Event("vite:preloadError", { cancelable: true }));
    expect(w.r.state.newVersion).toBe(true);
    stop();
  });

  it("notices a new version and a lost server by itself while the page is visible", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const visible = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    try {
      const w = world();
      const stop = watchPage(w.r);
      await w.pass(0);
      expect(w.asked.count).toBe(1);

      w.set({ state: "running", version: "2" });
      visible.mockReturnValue("hidden");
      await vi.advanceTimersByTimeAsync(10_000);
      expect(w.asked.count).toBe(1);
      visible.mockReturnValue("visible");
      await vi.advanceTimersByTimeAsync(10_000);
      expect(w.r.state.newVersion).toBe(true);

      w.set(null);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(w.r.state.stage).toBe("down");
      // From here the countdown of the outage asks, not the page.
      await vi.advanceTimersByTimeAsync(90_000);
      expect(w.asked.count).toBe(3);

      stop();
      w.set({ state: "running", version: "2" });
      await w.r.check();
      await vi.advanceTimersByTimeAsync(90_000);
      expect(w.asked.count).toBe(4);
    } finally {
      visible.mockRestore();
      vi.useRealTimers();
    }
  });
});

describe("ConnectionBar (#153, #154)", () => {
  it("shows nothing while all is well", async () => {
    const w = world();
    const { container } = render(<ConnectionBar reachability={w.r} />);
    expect(container.innerHTML).toBe("");
  });

  it("is a red alert with a countdown and 'Try now' while the app is unreachable", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(0);
    const w = world(null);
    render(<ConnectionBar reachability={w.r} appName="Ablago" texts={CONNECTION_BAR_TEXTS_DE} />);
    act(() => w.r.outage());
    const bar = screen.getByRole("alert");
    expect(bar.textContent).toContain("Ablago ist gerade nicht erreichbar.");
    expect(bar.textContent).toContain("Nächster Versuch in 10 s.");
    fireEvent.click(screen.getByRole("button", { name: "Jetzt prüfen" }));
    await act(async () => {});
    expect(w.asked.count).toBe(1);
    vi.useRealTimers();
  });

  it("asks to reload the page when a new version is there", () => {
    const w = world();
    const reload = vi.fn();
    render(<ConnectionBar reachability={w.r} texts={CONNECTION_BAR_TEXTS_EN} reload={reload} />);
    act(() => w.r.stale());
    expect(screen.getByRole("alert").textContent).toContain("A new version is there.");
    fireEvent.click(screen.getByRole("button", { name: "Reload page" }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it("has the same texts in English and German", () => {
    expect(Object.keys(CONNECTION_BAR_TEXTS_DE).sort()).toEqual(
      Object.keys(CONNECTION_BAR_TEXTS_EN).sort(),
    );
  });
});

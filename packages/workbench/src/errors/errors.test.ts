// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { demoAreaList } from "../demo/demo.js";
import type { OverviewSource } from "../ports.js";
import { createWorkbenchServer } from "../server/handler.js";
import {
  cleanInput,
  errorIssue,
  fingerprint,
  githubIssueUrl,
  ISSUE_URL_MAX,
  scrub,
  type ErrorGroup,
} from "./errors.js";
import { installErrorReporter } from "./reporter.js";
import { createErrorsServer } from "./server.js";
import { memoryErrorStore, sqliteErrorStore } from "./store.js";

const input = (over: Record<string, unknown> = {}) =>
  cleanInput({
    source: "browser",
    name: "TypeError",
    message: "Cannot read properties of undefined (reading 'floor')",
    stack:
      "TypeError: x\n    at RoomCard (https://demo.invalid/assets/rooms-AbCdEf12.js:1:2301)\n    at render (https://demo.invalid/assets/vendor.js:1:40210)",
    area: "rooms",
    version: "0.42.0",
    ...over,
  })!;

describe("scrubbing and grouping", () => {
  it("removes e-mail addresses, tokens, ids, query strings and IP addresses", () => {
    const text = scrub(
      "mail anna@demo.invalid failed, token=abc.def Bearer eyJh.eyJi.sig id 3f2a1b4c-0000-4000-8000-123456789abc at https://demo.invalid/x?code=secret from 192.168.1.20 order 1234567",
    );
    expect(text).not.toMatch(/anna@|abc\.def|eyJh|3f2a1b4c|code=secret|192\.168|1234567/u);
    expect(text).toContain("<email>");
  });

  it("groups the same cause across numbers, values, builds and lines", () => {
    const a = input();
    const b = input({
      message: "Cannot read properties of undefined (reading 'walls')",
      stack: "TypeError: x\n    at RoomCard (https://demo.invalid/assets/rooms-ZyXwVu98.js:1:2999)",
    });
    expect(fingerprint(a)).toBe(fingerprint(b));
    expect(fingerprint(a)).not.toBe(fingerprint(input({ name: "RangeError" })));
    expect(fingerprint(a)).toMatch(/^[0-9a-f]{16}$/u);
    expect(cleanInput({ source: "elsewhere", message: "x" })).toBeNull();
    expect(cleanInput({ source: "browser" })).toBeNull();
    expect(
      cleanInput({ source: "browser", name: "<b>X</b>", message: "m".repeat(2000) })?.message,
    ).toHaveLength(500);
  });
});

for (const [name, make] of [
  ["memory", () => memoryErrorStore()],
  ["sqlite", () => sqliteErrorStore(new DatabaseSync(":memory:"))],
] as const)
  describe(`${name} store`, () => {
    it("counts, keeps first and last, versions and areas, and opens a done error again", async () => {
      const store = make();
      await store.record(input({ version: "0.41.0" }), "2026-12-10T10:00:00Z");
      const group = await store.record(input({ area: "overview" }), "2026-12-11T10:00:00Z");
      expect(group).toMatchObject({
        count: 2,
        first: "2026-12-10T10:00:00Z",
        last: "2026-12-11T10:00:00Z",
      });
      expect(group.versions).toEqual(["0.41.0", "0.42.0"]);
      expect(group.areas).toEqual(["rooms", "overview"]);
      expect(await store.countOpen()).toBe(1);
      await store.setDone(group.id, "demo-sam", "2026-12-11T11:00:00Z");
      expect(await store.list(false)).toEqual([]);
      expect((await store.list(true))[0]?.doneBy).toBe("demo-sam");
      const again = await store.record(input(), "2026-12-12T10:00:00Z");
      expect(again.done).toBeNull();
      expect(again.count).toBe(3);
      await store.remove(group.id);
      expect(await store.get(group.id)).toBeNull();
    });
  });

describe("a prefilled GitHub issue", () => {
  const group: ErrorGroup = {
    id: "a1b2c3d4e5f60718",
    source: "browser",
    name: "TypeError",
    message: "Cannot read properties of undefined",
    stack: "at RoomCard (/assets/rooms.js:1:2)",
    count: 3,
    first: "2026-12-10T10:00:00Z",
    last: "2026-12-12T10:00:00Z",
    versions: ["0.42.0"],
    areas: ["rooms"],
    done: null,
    doneBy: null,
  };
  it("fills in title, body and template, and stays short enough", () => {
    const draft = errorIssue(group, { name: "Demo House", version: "0.42.0" });
    expect(draft.body).toContain("| App | Demo House 0.42.0 |");
    const url = new URL(
      githubIssueUrl("https://github.com/demo/demo-house.git", { ...draft, template: "bug.yml" }),
    );
    expect(url.origin + url.pathname).toBe("https://github.com/demo/demo-house/issues/new");
    expect(url.searchParams.get("title")).toBe("TypeError: Cannot read properties of undefined");
    expect(url.searchParams.get("template")).toBe("bug.yml");
    const long = githubIssueUrl("demo/demo-house", { title: "x", body: "é".repeat(20_000) });
    expect(long.length).toBeLessThanOrEqual(ISSUE_URL_MAX);
    expect(decodeURIComponent(long)).toContain("(shortened)");
  });
});

describe("reported errors on the server", () => {
  const request = (method: string, path: string, body?: unknown) =>
    new Request(`http://demo.invalid${path}`, {
      method,
      headers: { "x-areas": "errors" },
      ...(body === undefined
        ? {}
        : { body: typeof body === "string" ? body : JSON.stringify(body) }),
    });

  it("takes browser reports outside the Workbench, limited per minute", async () => {
    const server = createErrorsServer({
      version: "0.42.0",
      perMinute: 2,
      clock: () => new Date("2026-12-12T10:00:00Z"),
    });
    const report = { name: "TypeError", message: "x is undefined", stack: "at a (/x.js:1:1)" };
    expect((await server.handle(request("POST", "/api/client-errors", report)))?.status).toBe(204);
    expect((await server.handle(request("POST", "/api/client-errors", "{")))?.status).toBe(400);
    expect((await server.handle(request("POST", "/api/client-errors", report)))?.status).toBe(429);
    expect((await server.handle(request("GET", "/api/client-errors")))?.status).toBe(405);
    const list = (await (
      await server.handle(request("GET", "/api/workbench/errors"))
    )?.json()) as ErrorGroup[];
    expect(list[0]?.source).toBe("browser");
    expect(server.rules).toEqual([["*", "/api/workbench/errors*", ["errors"]]]);
  });

  it("captures server errors, marks them done and removes them", async () => {
    const server = createErrorsServer({ version: "0.42.0", actor: async () => "demo-sam" });
    await server.capture(new Error("disk full at /data for anna@demo.invalid"), "backup");
    expect(await server.counter()).toBe(1);
    const [group] = await server.store.list(false);
    expect(group?.message).toBe("disk full at /data for <email>");
    expect(group?.versions).toEqual(["0.42.0"]);
    const id = group!.id;
    const done = (await (
      await server.handle(request("PUT", `/api/workbench/errors/${id}/done`, { done: true }))
    )?.json()) as ErrorGroup;
    expect(done.doneBy).toBe("demo-sam");
    expect(
      (await (
        await server.handle(request("GET", "/api/workbench/errors?done=1"))
      )?.json()) as ErrorGroup[],
    ).toHaveLength(1);
    const open = (await (
      await server.handle(request("PUT", `/api/workbench/errors/${id}/done`, { done: false }))
    )?.json()) as ErrorGroup;
    expect(open.done).toBeNull();
    expect((await server.handle(request("DELETE", `/api/workbench/errors/${id}`)))?.status).toBe(
      204,
    );
    expect((await server.handle(request("GET", `/api/workbench/errors/${id}`)))?.status).toBe(404);
    expect(await server.handle(request("GET", "/api/workbench/errors/not-an-id"))).toBeNull();
  });

  it("is guarded by its area and gives the overview a card with the count", async () => {
    const server = createErrorsServer({
      version: "1",
      clock: () => new Date("2026-12-12T10:00:00Z"),
    });
    await server.capture(new Error("boom"));
    const areas = demoAreaList();
    areas.add({ path: "errors", group: "maintenance", middle: true, counter: "errors" });
    const workbench = createWorkbenchServer({
      areas,
      rules: server.rules,
      counters: { errors: server.counter },
      rights: { managedAreas: async (r) => (r.headers.get("x-areas") ?? "").split(",") },
    });
    expect(await workbench.guard(request("GET", "/api/workbench/errors"))).toBeNull();
    const counts = (await (
      await workbench.handle(request("GET", "/api/workbench/counts"))
    )?.json()) as Record<string, number>;
    expect(counts.errors).toBe(1);
    const source: OverviewSource = server.overview;
    const cards = await source.cards?.(request("GET", "/"));
    expect(cards?.[0]).toMatchObject({ value: 1, sub: { values: { count: 1 } } });
    // A yellow notice while errors are open, so the area gets a badge (#172).
    const notices = await source.notices?.(request("GET", "/"));
    expect(notices).toEqual([
      expect.objectContaining({
        key: "errors.open",
        level: "warn",
        area: "errors",
        text: { key: "workbench.errors.notice.open", values: { count: 1 } },
      }),
    ]);
    const [group] = await server.store.list(false);
    await server.handle(request("PUT", `/api/workbench/errors/${group!.id}/done`, { done: true }));
    expect(await source.notices?.(request("GET", "/"))).toEqual([]);
  });
});

describe("browser reporter", () => {
  it("sends each cause once a minute and keeps the last ones for a report", () => {
    let now = 0;
    const sent: unknown[] = [];
    const listeners = new Map<string, (e: Event) => void>();
    const reporter = installErrorReporter({
      version: "0.42.0",
      area: () => "rooms",
      perMinute: 3,
      clock: () => now,
      send: (x) => sent.push(x),
      target: {
        addEventListener: (type: string, f: (e: Event) => void) => listeners.set(type, f),
        removeEventListener: (type: string) => listeners.delete(type),
      } as unknown as Pick<Window, "addEventListener" | "removeEventListener">,
    });
    reporter.report(new TypeError("a is undefined"));
    reporter.report(new TypeError("a is undefined"));
    listeners.get("unhandledrejection")?.({
      reason: new RangeError("too far"),
    } as unknown as Event);
    expect(sent).toHaveLength(2);
    expect(reporter.recent().map((e) => e.name)).toEqual(["TypeError", "RangeError"]);
    now = 61_000;
    reporter.report(new TypeError("a is undefined"));
    expect(sent).toHaveLength(3);
    reporter.stop();
    expect(listeners.size).toBe(0);
  });
});

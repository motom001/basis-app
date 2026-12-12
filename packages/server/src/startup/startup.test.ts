import { request as httpRequest } from "node:http";
import { nodeListener } from "../http/node.js";
import { listenEarly } from "./early.js";
import { Startup } from "./startup.js";
import { texts } from "./texts.js";

const at = (path: string, init: RequestInit & { lang?: string } = {}) =>
  new Request(`http://app.test${path}`, {
    ...init,
    headers: { "accept-language": init.lang ?? "en", ...(init.headers ?? {}) },
  });

function clock(start = Date.parse("2026-12-12T10:00:00Z")) {
  let now = start;
  return { now: () => now, add: (ms: number) => (now += ms) };
}

describe("start page (#155)", () => {
  it("has the same text keys in English and German", () => {
    expect(Object.keys(texts.de).sort()).toEqual(Object.keys(texts.en).sort());
  });

  it("answers the status with 503, starting, step, progress and version", async () => {
    const c = clock();
    const startup = new Startup({ version: "1.4.0", clock: c.now });
    startup.step("migrations", { done: 3, total: 12 });
    c.add(42_000);
    const res = await startup.handle(at("/api/status"));
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("5");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      state: "starting",
      starting: true,
      version: "1.4.0",
      step: "migrations",
      progress: { done: 3, total: 12 },
      seconds: 42,
    });
  });

  it("shows steps done, now and next on every page, in the browser's language", async () => {
    const startup = new Startup({ appName: "Ablago" });
    startup.step("migrations", { done: 3, total: 12 });
    const res = await startup.handle(at("/documents/42", { lang: "de-DE,de;q=0.9" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
    const html = await res.text();
    expect(html).toContain("Ablago startet …");
    expect(html).toContain('<meta http-equiv="refresh" content="3">');
    expect(html).toMatch(/class="done"[^]*Mit der Datenbank verbinden/);
    expect(html).toMatch(/class="now" aria-current="step"[^]*Datenbank aktualisieren[^]*3 von 12/);
    expect(html).toMatch(/class="next"[^]*Dienste starten/);
    expect(html).not.toContain("<script");
  });

  it("turns the machine interface, files and writes away with 503 JSON", async () => {
    const startup = new Startup({ appName: "Ablago" });
    for (const [path, method] of [
      ["/api/v1/items", "GET"],
      ["/mcp", "POST"],
      ["/assets/index-abc.js", "GET"],
      ["/signin", "POST"],
    ] as const) {
      const res = await startup.handle(
        at(path, { method, ...(method === "POST" ? { body: "x" } : {}) }),
      );
      expect(res.status, path).toBe(503);
      expect(await res.json()).toMatchObject({ starting: true, state: "starting" });
    }
  });

  it("tells the step of a failed start, sends the error only to the log and slows down", async () => {
    const errors: [string, string][] = [];
    const startup = new Startup({
      onError: (e, step) => errors.push([(e as Error).message, step]),
    });
    startup.step("database");
    startup.fail(new Error("password authentication failed for user secret-name"));
    startup.step("services");
    expect(errors).toEqual([["password authentication failed for user secret-name", "database"]]);
    const page = await (await startup.handle(at("/"))).text();
    expect(page).toContain("could not start");
    expect(page).toContain("“Connect to the database”");
    expect(page).toContain('content="30"');
    expect(page).not.toContain("secret-name");
    const status = await startup.handle(at("/api/status"));
    expect(status.headers.get("retry-after")).toBe("30");
    expect(await status.json()).toMatchObject({ state: "failed", step: "database" });
  });

  it("takes own steps with titles and escapes them", async () => {
    const startup = new Startup({
      steps: [{ key: "prepare" }, { key: "index", title: { en: "Search <index>", de: "Suche" } }],
    });
    startup.step("index");
    expect(startup.page("en")).toContain("Search &lt;index&gt;");
    expect(startup.page("de")).toContain("Suche");
    startup.step("unplanned");
    expect(startup.page("en")).toContain("unplanned");
  });

  it("opens the port at once and hands the same port over to the app without a gap", async () => {
    const startup = new Startup({ version: "2" });
    const early = await listenEarly(startup, { port: 0, host: "127.0.0.1" });
    try {
      const get = (path: string) =>
        new Promise<{ status: number; body: string }>((resolve, reject) => {
          const req = httpRequest(
            { host: "127.0.0.1", port: early.port, path, agent: false },
            (res) => {
              let body = "";
              res.on("data", (c: Buffer) => (body += c.toString()));
              res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
            },
          );
          req.on("error", reject);
          req.end();
        });
      expect((await get("/api/status")).status).toBe(503);
      expect((await get("/")).body).toContain("is starting");
      early.serve(nodeListener(async () => new Response("the app")));
      expect(startup.state).toBe("ready");
      expect(await get("/")).toEqual({ status: 200, body: "the app" });
    } finally {
      await early.close(100);
    }
  });
});

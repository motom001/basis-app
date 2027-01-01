// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  cleanPath,
  createPageTrail,
  imageType,
  limitDetails,
  reportIssue,
  reportText,
  type MyReport,
  type Report,
} from "./report.js";
import { DEMO_DETAILS } from "./demo.js";
import { createReportsServer } from "./server.js";
import { memoryReportStore, sqliteReportStore } from "./store.js";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString(
  "base64",
);
const GIF = Buffer.from("GIF89a....").toString("base64");

describe("what a report carries", () => {
  it("keeps page addresses without ids, numbers or query strings", () => {
    expect(cleanPath("/rooms/12/edit?token=abc#top")).toBe("/rooms/:id/edit");
    expect(cleanPath("/documents/3f9c2a1d0b7e44aa")).toBe("/documents/:id");
    const trail = createPageTrail(3);
    for (const p of ["/a", "/a", "/b", "/c", "/d"]) trail.visit(p);
    expect(trail.pages()).toEqual(["/b", "/c", "/d"]);
  });

  it("knows images by their first bytes only", () => {
    expect(imageType(Buffer.from(PNG, "base64"))).toBe("image/png");
    expect(imageType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(imageType(Buffer.from("RIFF....WEBPVP8 "))).toBe("image/webp");
    expect(imageType(Buffer.from(GIF, "base64"))).toBeNull();
  });

  it("limits and scrubs details from the browser", () => {
    const limited = limitDetails({
      a: "write to anna@demo.invalid",
      deep: { b: { c: { d: { e: { f: 1 } } } } },
      list: Array.from({ length: 50 }, (_, i) => i),
    }) as Record<string, unknown>;
    expect(limited.a).toBe("write to <email>");
    expect((limited.list as unknown[]).length).toBe(30);
    expect(JSON.stringify(limited.deep)).not.toContain('"f"');
  });

  it("writes text for an e-mail and an issue without the account or images", () => {
    expect(reportText("  Page stays empty ", DEMO_DETAILS)).toContain(
      "Page stays empty\n\n--- Technical details ---\nApp: Demo 0.42.0 (3f9c2a1)",
    );
    const issue = reportIssue({
      text: "Page stays empty\nafter saving",
      details: DEMO_DETAILS,
      created: "2026-12-12T08:47:00Z",
    });
    expect(issue.title).toBe("Page stays empty");
    expect(issue.body).toContain("### Version\n\nDemo 0.42.0 (3f9c2a1)");
    expect(issue.body).toContain("Last pages: /rooms → /rooms/:id → /rooms/:id/edit");
    expect(issue.body).not.toContain("demo-anna");
  });
});

for (const [name, make] of [
  ["memory", () => memoryReportStore()],
  ["sqlite", () => sqliteReportStore(new DatabaseSync(":memory:"))],
] as const) {
  describe(`${name} store`, () => {
    it("lists, marks done, removes to a remnant and forgets an account", async () => {
      const store = make();
      const report = (id: string, account: string, created: string): Report => ({
        id,
        account,
        created,
        text: `Report ${id}`,
        details: {},
        images: [],
        done: null,
        doneBy: null,
      });
      await store.add(report("r-00000001", "demo-anna", "2026-12-10T10:00:00Z"), [
        { type: "image/png", data: PNG },
      ]);
      await store.add(report("r-00000002", "demo-anna", "2026-12-11T10:00:00Z"), []);
      await store.add(report("r-00000003", "demo-ben", "2026-12-12T10:00:00Z"), []);
      expect(await store.countOpen()).toBe(3);
      expect((await store.image("r-00000001", 1))?.type).toBe("image/png");
      await store.setDone("r-00000002", "demo-admin", "2026-12-12T11:00:00Z");
      expect((await store.list(true)).map((r) => r.id)).toEqual(["r-00000002"]);
      expect((await store.list(false)).map((r) => r.id)).toEqual(["r-00000003", "r-00000001"]);
      await store.remove("r-00000001", "2026-12-12T12:00:00Z");
      expect(await store.get("r-00000001")).toBeNull();
      expect(await store.image("r-00000001", 1)).toBeNull();
      const mine: MyReport[] = await store.mine("demo-anna");
      expect(mine).toEqual([
        {
          id: "r-00000002",
          created: "2026-12-11T10:00:00Z",
          beginning: "Report r-00000002",
          done: "2026-12-12T11:00:00Z",
        },
        {
          id: "r-00000001",
          created: "2026-12-10T10:00:00Z",
          beginning: null,
          done: "2026-12-12T12:00:00Z",
        },
      ]);
      await store.forget("demo-anna");
      expect(await store.mine("demo-anna")).toEqual([]);
      expect((await store.get("r-00000002"))?.account).toBeNull();
    });
  });
}

describe("reports on the server", () => {
  const request = (method: string, path: string, body?: unknown, account = "demo-anna") =>
    new Request(`http://demo.invalid${path}`, {
      method,
      headers: { "x-account": account },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const make = () => {
    const seen: Report[] = [];
    let n = 0;
    const server = createReportsServer({
      account: async (r) => r.headers.get("x-account") || null,
      actor: async () => "demo-admin",
      reported: async (report) => {
        seen.push(report);
      },
      clock: () => new Date("2026-12-12T10:00:00Z"),
      id: () => `r-0000000${String((n += 1))}`,
    });
    return { server, seen };
  };

  it("takes a report with images from a signed-in person, and checks it", async () => {
    const { server, seen } = make();
    const send = async (body: unknown, account?: string) =>
      server.handle(request("POST", "/api/reports", body, account));
    expect((await send({ text: "x" }, ""))?.status).toBe(401);
    expect((await send({ text: "  " }))?.status).toBe(422);
    expect((await send({ text: "x".repeat(5001) }))?.status).toBe(422);
    expect(
      (await send({ text: "x", images: [{ data: PNG }, { data: PNG }, { data: PNG }] }))?.status,
    ).toBe(422);
    const gif = await send({ text: "x", images: [{ data: `data:image/png;base64,${GIF}` }] });
    expect(await gif?.json()).toEqual({ error: "workbench.report.problem.image-type" });
    const ok = await send({
      text: "Page stays empty\r\nafter saving",
      details: { ...DEMO_DETAILS, note: "mail anna@demo.invalid" },
      images: [{ name: "empty.png", data: `data:image/png;base64,${PNG}` }],
    });
    expect(ok?.status).toBe(201);
    expect(seen[0]).toMatchObject({
      text: "Page stays empty\nafter saving",
      account: "demo-anna",
      images: [{ nr: 1, name: "empty.png", type: "image/png" }],
    });
    expect((seen[0]!.details as Record<string, unknown>).note).toBe("mail <email>");
    expect((await server.handle(request("GET", "/api/reports")))?.status).toBe(405);
    const mine = (await (
      await server.handle(request("GET", "/api/reports/mine"))
    )?.json()) as MyReport[];
    expect(mine[0]?.beginning).toBe("Page stays empty after saving");
    expect(
      (await (
        await server.handle(request("GET", "/api/reports/mine", undefined, "demo-ben"))
      )?.json()) as MyReport[],
    ).toEqual([]);
  });

  it("lets the admins look, open the image safely, mark done and remove", async () => {
    const { server } = make();
    await server.handle(
      request("POST", "/api/reports", { text: "Weather shows dashes", images: [{ data: PNG }] }),
    );
    expect(await server.counter()).toBe(1);
    expect(await server.overview.notices()).toMatchObject([
      { key: "reports.open", area: "errors", text: { values: { count: 1 } } },
    ]);
    expect(server.rules).toEqual([["*", "/api/workbench/reports*", ["errors"]]]);
    const list = (await (
      await server.handle(request("GET", "/api/workbench/reports"))
    )?.json()) as Report[];
    const id = list[0]!.id;
    const image = await server.handle(request("GET", `/api/workbench/reports/${id}/images/1`));
    expect(image?.headers.get("content-type")).toBe("image/png");
    expect(image?.headers.get("content-security-policy")).toBe("default-src 'none'");
    expect(image?.headers.get("x-content-type-options")).toBe("nosniff");
    const done = (await (
      await server.handle(request("PUT", `/api/workbench/reports/${id}/done`, { done: true }))
    )?.json()) as Report;
    expect(done.doneBy).toBe("demo-admin");
    expect(await server.counter()).toBe(0);
    expect(await server.overview.notices()).toEqual([]);
    expect((await server.handle(request("DELETE", `/api/workbench/reports/${id}`)))?.status).toBe(
      204,
    );
    expect((await server.handle(request("GET", `/api/workbench/reports/${id}`)))?.status).toBe(404);
    expect(await server.handle(request("GET", "/api/workbench/reports/x"))).toBeNull();
    expect(await server.handle(request("GET", "/api/other"))).toBeNull();
  });
});

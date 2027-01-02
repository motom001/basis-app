import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { frameHeaders, siteFiles } from "./site-files.js";

describe("the built page of an app", () => {
  const parent = mkdtempSync(join(tmpdir(), "site-"));
  const folder = join(parent, "dist");
  mkdirSync(join(folder, "assets"), { recursive: true });
  mkdirSync(join(parent, "dist-secret"));
  writeFileSync(join(parent, "dist-secret", "key.txt"), "secret");
  writeFileSync(join(folder, "index.html"), "<p>page</p>");
  writeFileSync(join(folder, "assets", "app-1a2b.js"), "1");
  const site = siteFiles({ folder });
  const get = (path: string, method = "GET") =>
    site(new Request(`http://app.invalid${path}`, { method }), {
      address: "127.0.0.1",
      origin: "http://app.invalid",
      https: false,
    });

  it("serves files with their type and keeps hashed ones for a year", async () => {
    const res = (await get("/assets/app-1a2b.js"))!;
    expect(res.headers.get("content-type")).toContain("javascript");
    expect(res.headers.get("cache-control")).toContain("immutable");
  });

  it("answers every other path with the page", async () => {
    for (const path of ["/", "/workbench/log", "/assets"]) {
      const res = (await get(path))!;
      expect(await res.text()).toBe("<p>page</p>");
      expect(res.headers.get("cache-control")).toBe("no-cache");
    }
  });

  it("leaves the API, missing assets, writes and broken paths alone", async () => {
    expect(await get("/api/unknown")).toBeNull();
    expect(await get("/assets/app-old.js")).toBeNull();
    expect(await get("/", "POST")).toBeNull();
    expect(await get("/%E0%A4%A")).toBeNull();
  });

  it("lets only the app itself show its pages in a frame", async () => {
    for (const path of ["/", "/workbench/log", "/assets/app-1a2b.js"]) {
      const { headers } = (await get(path))!;
      expect(headers.get("content-security-policy")).toBe("frame-ancestors 'self'");
      expect(headers.get("x-frame-options")).toBe("SAMEORIGIN");
    }
  });

  it("lets other addresses show them when the app names these", async () => {
    const framed = siteFiles({
      folder,
      framedBy: ["https://home.example/lovelace", "http://a:8123"],
    });
    const { headers } = (await framed(new Request("http://app.invalid/"), {
      address: "127.0.0.1",
      origin: "http://app.invalid",
      https: false,
    }))!;
    expect(headers.get("content-security-policy")).toBe(
      "frame-ancestors 'self' https://home.example http://a:8123",
    );
    expect(headers.get("x-frame-options")).toBeNull();
    for (const wrong of ["*", "home.example", "data:text/html,x"])
      expect(() => frameHeaders([wrong])).toThrow();
  });

  it("never leaves its folder", async () => {
    for (const path of ["/..%2fdist-secret%2fkey.txt", "/%2e%2e%2fdist-secret/key.txt"])
      expect(await (await get(path))?.text()).toBe("<p>page</p>");
  });
});

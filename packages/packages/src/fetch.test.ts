// @vitest-environment node
import { describe, expect, it } from "vitest";
import { fetchBytes, FetchError } from "./fetch.js";

const reply = (body: string | null, init: ResponseInit = {}) => new Response(body, init);

describe("fetchBytes", () => {
  it("refuses plain HTTP except localhost", async () => {
    await expect(fetchBytes("http://example.org/c.json")).rejects.toThrow(FetchError);
    const r = await fetchBytes("http://localhost/c.json", { fetch: async () => reply("ok") });
    expect(Buffer.from(r).toString()).toBe("ok");
  });

  it("follows redirects only to HTTPS", async () => {
    const f = async (u: string | URL | Request) =>
      String(u).endsWith("/a")
        ? reply(null, { status: 302, headers: { location: "http://example.org/b" } })
        : reply("b");
    await expect(
      fetchBytes("https://example.org/a", { fetch: f as typeof fetch }),
    ).rejects.toMatchObject({
      key: "fetch.redirectNotHttps",
    });
  });

  it("stops after five redirects", async () => {
    const f = async () => reply(null, { status: 302, headers: { location: "/again" } });
    await expect(
      fetchBytes("https://example.org/a", { fetch: f as typeof fetch }),
    ).rejects.toMatchObject({
      key: "fetch.tooManyRedirects",
    });
  });

  it("stops at the size limit", async () => {
    const f = async () => reply("x".repeat(100));
    await expect(
      fetchBytes("https://example.org/a", { max: 10, fetch: f as typeof fetch }),
    ).rejects.toMatchObject({
      key: "fetch.tooLarge",
    });
  });

  it("keeps the HTTP status of a missing file", async () => {
    const f = async () => reply("gone", { status: 404 });
    await expect(
      fetchBytes("https://example.org/a", { fetch: f as typeof fetch }),
    ).rejects.toMatchObject({
      status: 404,
    });
  });
});

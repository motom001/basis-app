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

  it("says how large an answer is", async () => {
    const f = async () => reply("x".repeat(100), { headers: { "content-length": "100" } });
    await expect(
      fetchBytes("https://example.org/a", { max: 10, fetch: f as typeof fetch }),
    ).rejects.toMatchObject({ key: "fetch.tooLarge", values: { max: "10", size: "100" } });
  });

  it("tells no answer, a slow transfer and a broken connection apart", async () => {
    const hanging = (_u: unknown, i?: RequestInit) =>
      new Promise((_resolve, reject) => {
        i?.signal?.addEventListener("abort", () => reject(i.signal!.reason as Error));
      });
    const o = { fetch: hanging as typeof fetch };
    await expect(
      fetchBytes("https://example.org/a", { ...o, headerTimeoutMs: 5 }),
    ).rejects.toMatchObject({ key: "fetch.noAnswer" });
    await expect(
      fetchBytes("https://example.org/a", { ...o, totalTimeoutMs: 5 }),
    ).rejects.toMatchObject({ key: "fetch.timeLimit" });
    const cause = new TypeError("fetch failed");
    const broken = () => Promise.reject(cause);
    await expect(
      fetchBytes("https://example.org/a", { fetch: broken as typeof fetch }),
    ).rejects.toMatchObject({ key: "fetch.failed", cause });
  });

  it("names a transfer that breaks off and an invalid redirect", async () => {
    const cause = new TypeError("terminated");
    const cut = async () =>
      new Response(
        new ReadableStream({
          start: (c) => c.enqueue(new Uint8Array([1])),
          pull: () => Promise.reject(cause),
        }),
      );
    await expect(
      fetchBytes("https://example.org/a", { fetch: cut as typeof fetch }),
    ).rejects.toMatchObject({ key: "fetch.failed", cause });
    const lost = async () => reply("", { status: 302, headers: { location: "https://" } });
    await expect(
      fetchBytes("https://example.org/a", { fetch: lost as typeof fetch }),
    ).rejects.toMatchObject({ key: "fetch.failed" });
  });

  it("sends the app's own user agent", async () => {
    const seen: unknown[] = [];
    const f = async (_u: unknown, i?: RequestInit) => {
      seen.push(new Headers(i?.headers).get("user-agent"));
      return reply("x");
    };
    await fetchBytes("https://example.org/a", { fetch: f as typeof fetch });
    await fetchBytes("https://example.org/a", { fetch: f as typeof fetch, userAgent: "garden/1" });
    expect(seen).toEqual(["basis-app-packages", "garden/1"]);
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

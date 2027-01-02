import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it, vi } from "vitest";
import { fromThisSite } from "./from-site.js";
import { nodeListener } from "./node.js";

const info = { origin: "https://app.example.org" };
const post = (headers: Record<string, string>, method = "POST") =>
  fromThisSite(
    new Request("https://app.example.org/api/x", {
      method,
      headers: { cookie: "s=1", ...headers },
    }),
    info,
  );

describe("fromThisSite", () => {
  it("takes what the browser says", () => {
    expect(post({ "sec-fetch-site": "same-origin" })).toBe(true);
    expect(post({ "sec-fetch-site": "none" })).toBe(true);
    expect(post({ "sec-fetch-site": "same-site" })).toBe(false);
    expect(post({ "sec-fetch-site": "cross-site" })).toBe(false);
  });

  it("compares the host where the browser says nothing", () => {
    expect(post({ origin: "https://app.example.org" })).toBe(true);
    // A proxy the app does not know to speak https: the host still tells.
    expect(post({ origin: "http://app.example.org" })).toBe(true);
    expect(post({ origin: "https://app.example.org:9999" })).toBe(false);
    expect(post({ origin: "https://other.example.org" })).toBe(false);
    expect(post({ origin: "null" })).toBe(false);
    expect(post({})).toBe(true);
  });

  it("leaves reading, keys and requests without a cookie alone", () => {
    expect(post({ "sec-fetch-site": "cross-site" }, "GET")).toBe(true);
    expect(post({ "sec-fetch-site": "cross-site", authorization: "Bearer k" })).toBe(true);
    const request = new Request("https://app.example.org/mcp", {
      method: "POST",
      headers: { origin: "https://ai.example.org" },
    });
    expect(fromThisSite(request, info)).toBe(true);
  });
});

it("nodeListener answers 403 before a handler sees the request", async () => {
  const handler = vi.fn(() => Promise.resolve(new Response("ok")));
  const server = createServer(nodeListener(handler));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const send = (origin: string) =>
    fetch(url, { method: "POST", headers: { cookie: "s=1", origin }, body: "{}" });
  try {
    const refused = await send("http://127.0.0.1:1");
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: "other-site" });
    expect(handler).not.toHaveBeenCalled();
    expect((await send(url)).status).toBe(200);
  } finally {
    server.close();
  }
});

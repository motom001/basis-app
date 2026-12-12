import { describe, expect, it } from "vitest";
import { banner, connectPage, waitForTunnel } from "./public-url.ts";

const answers = (...bodies: (object | number)[]) => {
  let i = 0;
  return (async () => {
    const b = bodies[Math.min(i++, bodies.length - 1)]!;
    return typeof b === "number" ? new Response("", { status: b }) : Response.json(b);
  }) as unknown as typeof fetch;
};

describe("public address (#164)", () => {
  it("waits until the tunnel knows its address", async () => {
    const fetch = answers(503, { hostname: "" }, { hostname: "calm-river.trycloudflare.com" });
    await expect(waitForTunnel("http://tunnel/quicktunnel", { fetch, everyMs: 1 })).resolves.toBe(
      "https://calm-river.trycloudflare.com",
    );
  });

  it("gives up with a reason and takes no odd host names", async () => {
    const fetch = answers({ hostname: "evil.example/<script>" });
    await expect(
      waitForTunnel("http://tunnel/quicktunnel", { fetch, everyMs: 1, timeoutMs: 5 }),
    ).rejects.toThrow(/no address/u);
  });

  it("shows the connector address on /connect, in German too", async () => {
    const page = connectPage("https://calm-river.trycloudflare.com", "tunnel");
    expect(await page(new Request("http://localhost/"))).toBeNull();
    const res = await page(
      new Request("http://localhost/connect", { headers: { "accept-language": "de-DE" } }),
    );
    const html = await res!.text();
    expect(html).toContain("https://calm-river.trycloudflare.com/mcp");
    expect(html).toContain("Eigenen Connector hinzufügen");
  });

  it("draws a box for the log", () => {
    expect(banner(["a", "bcd"]).split("\n")).toEqual(["=======", "| a   |", "| bcd |", "======="]);
  });
});

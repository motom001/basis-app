import { describe, expect, it } from "vitest";
import { addressAllowed, addressKind, checkingLookup, type Resolve } from "./addresses.js";
import { netMethod, netTarget, packageNetwork } from "./network.js";

const dec = (b: Uint8Array) => new TextDecoder().decode(b);
const publicDns: Resolve = (_h, cb) => cb(null, [{ address: "93.184.216.34", family: 4 }]);
const privateDns: Resolve = (_h, cb) => cb(null, [{ address: "192.168.1.20", family: 4 }]);

describe("addresses", () => {
  it("sorts addresses into public, home network and never", () => {
    expect(addressKind("93.184.216.34")).toBe("public");
    expect(addressKind("192.168.1.2")).toBe("home");
    expect(addressKind("::ffff:10.0.0.1")).toBe("home");
    expect(addressKind("::ffff:7f00:1")).toBe("home");
    expect(addressKind("169.254.169.254")).toBe("never");
    expect(addressKind("0.0.0.0")).toBe("never");
    expect(addressKind("not an ip")).toBe("never");
    expect(addressAllowed("192.168.1.2", true)).toBe(true);
    expect(addressAllowed("192.168.1.2", false)).toBe(false);
    expect(addressAllowed("169.254.169.254", true)).toBe(false);
  });

  it("checks every resolved address on connect", async () => {
    const mixed: Resolve = (_h, cb) =>
      cb(null, [
        { address: "93.184.216.34", family: 4 },
        { address: "10.0.0.5", family: 4 },
      ]);
    const r = await new Promise<Error | null>((ok) =>
      checkingLookup(false, mixed)("x.example", {}, (e) => ok(e)),
    );
    expect(r?.message).toContain("not allowed");
    const fine = await new Promise<string>((ok) =>
      checkingLookup(false, publicDns)("x.example", {}, (_e, a) => ok(a as string)),
    );
    expect(fine).toBe("93.184.216.34");
  });
});

describe("network target", () => {
  const grant = {
    manifest: ["https://api.example.org/v1/"],
    confirmed: ["http://192.168.1.20:11434/"],
  };

  it("allows only addresses under the granted ones", () => {
    expect(netTarget("https://api.example.org/v1/rooms", grant)).toBe("manifest");
    expect(netTarget("https://api.example.org/v2/rooms", grant)).toBeNull();
    expect(netTarget("http://api.example.org/v1/rooms", grant)).toBeNull();
    expect(netTarget("https://api.example.org.evil.example/v1/", grant)).toBeNull();
    expect(netTarget("http://192.168.1.20:11434/api/chat", grant)).toBe("confirmed");
  });

  it("refuses credentials and encoded slashes", () => {
    expect(netTarget("https://user:pw@api.example.org/v1/x", grant)).toBeNull();
    expect(netTarget("https://api.example.org/v1/..%2Fadmin", grant)).toBeNull();
  });

  it("allows only plain methods", () => {
    expect(netMethod(undefined)).toBe("GET");
    expect(netMethod("post")).toBe("POST");
    expect(netMethod("GET\r\nX: y")).toBeNull();
  });
});

describe("package network", () => {
  const seen: Array<{ url: string; init: RequestInit }> = [];
  const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    seen.push({ url: String(url), init: init ?? {} });
    return new Response("hello", { status: 200 });
  }) as typeof fetch;
  const net = (o: Partial<Parameters<typeof packageNetwork>[0]> = {}) =>
    packageNetwork({
      grant: { manifest: ["https://api.example.org/"], confirmed: ["http://192.168.1.20/"] },
      callMs: 5000,
      fetch: fakeFetch,
      resolve: publicDns,
      ...o,
    });

  it("fetches a granted address and logs only the host", async () => {
    const n = net();
    const r = await n.net(
      JSON.stringify({
        url: "https://api.example.org/secret/path?token=x",
        headers: { Cookie: "c", Accept: "a" },
      }),
      undefined,
      false,
    );
    expect(r.status).toBe(200);
    expect(dec(r.body)).toBe("hello");
    expect(seen.at(-1)?.init.headers).toEqual({ Accept: "a" });
    expect(seen.at(-1)?.init.redirect).toBe("manual");
    expect(n.log.list()).toMatchObject([
      { method: "GET", host: "api.example.org", status: 200, count: 1, received: 5 },
    ]);
    expect(JSON.stringify(n.log.list())).not.toContain("secret");
  });

  it("refuses addresses that are not granted, and paused packages", async () => {
    const before = seen.length;
    expect(
      (await net().net(JSON.stringify({ url: "https://other.example.org/" }), undefined, false))
        .status,
    ).toBe(-2);
    expect(
      (
        await net({ paused: true }).net(
          JSON.stringify({ url: "https://api.example.org/" }),
          undefined,
          false,
        )
      ).status,
    ).toBe(-2);
    expect(seen.length).toBe(before);
  });

  it("refuses a manifest address given as a private IP", async () => {
    const n = packageNetwork({
      grant: { manifest: ["https://10.0.0.1/"] },
      callMs: 5000,
      fetch: fakeFetch,
      resolve: privateDns,
    });
    expect(
      (await n.net(JSON.stringify({ url: "https://10.0.0.1/" }), undefined, false)).status,
    ).toBe(-2);
  });

  it("reads a streamed answer piece by piece", async () => {
    const n = net();
    const r = await n.net(
      JSON.stringify({ url: "https://api.example.org/stream" }),
      undefined,
      true,
    );
    expect(r.status).toBe(200);
    const piece = await n.next();
    expect(piece.status).toBe(200);
    expect(dec(piece.body)).toBe("hello");
    expect((await n.next()).status).toBe(0);
    expect((await n.next()).status).toBe(-1);
  });

  it("hands one header of the last answer, and forgets it with the next call (#225)", async () => {
    const withKey = (async () =>
      new Response("{}", {
        status: 200,
        headers: { "X-Rsa-Token": "made-up-key" },
      })) as typeof fetch;
    const n = net({ fetch: withKey });
    expect(n.header("x-rsa-token").status).toBe(404);
    await n.net(JSON.stringify({ url: "https://api.example.org/check" }), undefined, false);
    const h = n.header("x-rsa-token");
    expect(h.status).toBe(200);
    expect(dec(h.body)).toBe("made-up-key");
    expect(n.header("x-other").status).toBe(404);
    expect(n.header("bad name\r\n").status).toBe(404);
    await n.net(JSON.stringify({ url: "https://other.example.org/" }), undefined, false);
    expect(n.header("x-rsa-token").status).toBe(404);
  });

  it("stops too large answers", async () => {
    const big = (async () =>
      new Response("x", { headers: { "content-length": String(11 * 1048576) } })) as typeof fetch;
    const n = net({ fetch: big });
    expect(
      (await n.net(JSON.stringify({ url: "https://api.example.org/" }), undefined, false)).status,
    ).toBe(-3);
  });

  it("answers bad requests with -1 and odd methods with a refusal", async () => {
    expect((await net().net("nonsense", undefined, false)).status).toBe(-1);
    expect(
      (
        await net().net(
          JSON.stringify({ url: "https://api.example.org/", method: "G T" }),
          undefined,
          false,
        )
      ).status,
    ).toBe(-2);
  });
});

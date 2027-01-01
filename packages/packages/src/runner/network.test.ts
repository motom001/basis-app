import { describe, expect, it } from "vitest";
import {
  AddressBlocked,
  addressAllowed,
  addressKind,
  checkingLookup,
  type Resolve,
} from "./addresses.js";
import { NET_ENTRIES_MAX, netLog, netMethod, netTarget, packageNetwork } from "./network.js";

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

  it("keeps local NAT64 and old site-local addresses in the home network (#441)", () => {
    for (const ip of [
      "64:ff9b:1::1",
      "64:ff9b:1:ffff::a00:1",
      "[64:FF9B:1::1]",
      "fec0::1",
      "feff::1",
    ]) {
      expect(addressKind(ip)).toBe("home");
      expect(addressAllowed(ip, false)).toBe(false);
    }
    // The neighbours stay as they were: the next /48, and NAT64 of a public address.
    expect(addressKind("64:ff9b:2::1")).toBe("public");
    expect(addressKind("64:ff9b::5db8:d822")).toBe("public");
  });

  it("never reaches Azure's service address, in no notation (#441)", () => {
    for (const ip of ["168.63.129.16", "::ffff:168.63.129.16", "64:ff9b::a83f:8110"]) {
      expect(addressKind(ip)).toBe("never");
      expect(addressAllowed(ip, true)).toBe(false);
    }
    expect(addressKind("168.63.129.17")).toBe("public");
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
    expect(r).toBeInstanceOf(AddressBlocked);
    expect((r as AddressBlocked).host).toBe("x.example");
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

  it("takes encoded slashes only where the whole service is confirmed", () => {
    const at = (confirmed: string) => ({
      manifest: ["https://192.168.1.20/"],
      confirmed: [confirmed],
    });
    const topic = "http://192.168.1.20:18083/api/v5/message/home%2Flamp";
    expect(netTarget(topic, at("http://192.168.1.20:18083"))).toBe("confirmed");
    expect(netTarget(topic, at("http://192.168.1.20:18083/"))).toBe("confirmed");
    expect(netTarget(topic, at("http://192.168.1.20:18083/api"))).toBeNull();
    expect(netTarget(topic, at("http://192.168.1.21:18083/"))).toBeNull();
    expect(netTarget("https://192.168.1.20/a%2Fb", at("http://192.168.1.21/"))).toBeNull();
    expect(netTarget("http://192.168.1.20:18083/a%5Cb", at("http://192.168.1.20:18083"))).toBe(
      "confirmed",
    );
  });

  it("allows only plain methods", () => {
    expect(netMethod(undefined)).toBe("GET");
    expect(netMethod("post")).toBe("POST");
    expect(netMethod("GET\r\nX: y")).toBeNull();
  });
});

describe("log of network calls", () => {
  it("adds up what goes beyond the entries of a call, done and refused apart", () => {
    const log = netLog();
    const call = { method: "GET", sent: 0, received: 1 };
    for (let i = 0; i < 1000; i++)
      log.add({ ...call, url: `https://h${i}.example.net/`, status: null, refused: true });
    log.add({ ...call, url: "https://api.example.org/", status: 200 });
    const list = log.list();
    expect(list).toHaveLength(NET_ENTRIES_MAX + 2);
    expect(list.reduce((sum, e) => sum + e.count, 0)).toBe(1001);
    expect(list.at(-2)).toMatchObject({ host: "…", count: 950, refused: true });
    expect(list.at(-1)).toMatchObject({ host: "api.example.org", status: 200 });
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

  it("keeps the cookies a service sets for the rest of the call, per origin, never for the module", async () => {
    const sent: Array<{ url: string; cookie: string | undefined }> = [];
    const login = (async (url: string | URL | Request, init?: RequestInit) => {
      const h = (init?.headers ?? {}) as Record<string, string>;
      sent.push({ url: String(url), cookie: h.Cookie });
      if (String(url).endsWith("/login")) {
        const headers = new Headers();
        headers.append("Set-Cookie", "session=abc123; Path=/; HttpOnly");
        headers.append("Set-Cookie", "lang=de");
        return new Response("ok", { status: 302, headers });
      }
      if (String(url).endsWith("/logout")) {
        const headers = new Headers();
        headers.append("Set-Cookie", "session=; Max-Age=0");
        return new Response("bye", { status: 200, headers });
      }
      return new Response("{}", { status: 200 });
    }) as typeof fetch;
    const n = net({ fetch: login });
    const get = (url: string, headers: Record<string, string> = {}) =>
      n.net(JSON.stringify({ url, headers }), undefined, false);
    await get("http://192.168.1.20/status", { Cookie: "forged=1" });
    const r = await get("http://192.168.1.20/login");
    expect(dec(r.body)).toBe("ok");
    await get("http://192.168.1.20/status", { Cookie: "forged=1" });
    await get("https://api.example.org/other");
    await get("http://192.168.1.20/logout");
    await get("http://192.168.1.20/status");
    expect(sent.map((s) => s.cookie)).toEqual([
      undefined,
      undefined,
      "session=abc123; lang=de",
      undefined,
      "session=abc123; lang=de",
      "lang=de",
    ]);
    // A new call starts without cookies.
    const fresh = net({ fetch: login });
    await fresh.net(JSON.stringify({ url: "http://192.168.1.20/status" }), undefined, false);
    expect(sent.at(-1)?.cookie).toBeUndefined();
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
    expect(n.header("Set-Cookie").status).toBe(404);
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

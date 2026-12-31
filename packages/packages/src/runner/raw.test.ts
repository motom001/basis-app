import { describe, expect, it } from "vitest";
import { packageNetwork } from "./network.js";
import { RAW_BODY_MAX, RAW_MASK, RAW_MAX, rawMasker } from "./raw.js";
import type { Resolve } from "./addresses.js";

const publicDns: Resolve = (_h, cb) => cb(null, [{ address: "93.184.216.34", family: 4 }]);
const enc = (s: string) => new TextEncoder().encode(s);

describe("raw requests (#411)", () => {
  const m = rawMasker(["s3cr3t-key", "pw!word"]);

  it("masks the secrets of the connection wherever they appear, also URL-encoded and in base64", () => {
    expect(m.text("Bearer s3cr3t-key and pw%21word")).toBe(`Bearer ${RAW_MASK} and ${RAW_MASK}`);
    expect(m.text(`Basic ${Buffer.from("pw!word").toString("base64")}`)).toBe(`Basic ${RAW_MASK}`);
  });

  it("masks the user part of an address and query parameters with secret names, keeps the rest", () => {
    expect(
      m.url(
        "https://anna:geheim@dev.example/api/v1/x?suche=Heizung%20Rechnung&api_key=abc&token=t",
      ),
    ).toBe(
      `https://${RAW_MASK}:${RAW_MASK}@dev.example/api/v1/x?suche=Heizung%20Rechnung&api_key=${RAW_MASK}&token=${RAW_MASK}`,
    );
  });

  it("keeps the scheme of an authorization header, masks secret-looking headers", () => {
    expect(
      m.headers(
        Object.entries({
          Authorization: "Bearer abc",
          "X-Api-Key": "k",
          Accept: "application/json",
          Cookie: "a=b",
        }),
      ),
    ).toEqual({
      authorization: `Bearer ${RAW_MASK}`,
      "x-api-key": RAW_MASK,
      accept: "application/json",
      cookie: RAW_MASK,
    });
  });

  it("masks the network keys of Z-Wave whole, however deep, and leaves a public key", () => {
    const text = m.body(
      enc('{"a":[{"networkKeys":{"S0":"made-up"},"s2_key":"x","psk":"y","publicKey":"z"}]}'),
      "application/json",
    )!.text!;
    expect(JSON.parse(text)).toEqual({
      a: [{ networkKeys: RAW_MASK, s2_key: RAW_MASK, psk: RAW_MASK, publicKey: "z" }],
    });
  });

  it("masks JSON values under secret names, also in a cut body, a form and XML", () => {
    const json = m.body(
      enc('{"user":"anna","password":"x","nested":{"access_token":"y"}}'),
      "application/json",
    );
    expect(JSON.parse(json!.text!)).toEqual({
      user: "anna",
      password: RAW_MASK,
      nested: { access_token: RAW_MASK },
    });
    const big = `{"token":"abc","list":"${"x".repeat(RAW_BODY_MAX)}"}`;
    const cut = m.body(enc(big), "application/json")!;
    expect(cut.cut).toBe(true);
    expect(cut.bytes).toBe(big.length);
    expect(cut.text).toContain(`"token":"${RAW_MASK}"`);
    expect(
      m.body(enc("user=anna&password=geheim"), "application/x-www-form-urlencoded")!.text,
    ).toBe(`user=anna&password=${RAW_MASK}`);
    expect(m.body(enc("<a><Token>abc</Token></a>"), "application/xml")!.text).toBe(
      `<a><Token>${RAW_MASK}</Token></a>`,
    );
  });

  it("names a binary body with its size only", () => {
    expect(m.body(new Uint8Array([0xff, 0xd8, 0xff, 0x00, 1, 2]), "image/jpeg")).toEqual({
      bytes: 6,
      binary: true,
    });
    expect(m.body(new Uint8Array(0), null)).toBeUndefined();
  });

  it("takes request and answer of a traced call, masked, beside the summed line", async () => {
    const n = packageNetwork({
      grant: { manifest: ["https://api.example.org/"] },
      callMs: 5000,
      resolve: publicDns,
      raw: { secrets: ["s3cr3t-key"] },
      fetch: (async () =>
        new Response('{"gesamt":2,"session":"abc","mappen":[]}', {
          status: 200,
          headers: { "Content-Type": "application/json", "Set-Cookie": "sid=1" },
        })) as typeof fetch,
    });
    const ask = () =>
      n.net(
        JSON.stringify({
          url: "https://api.example.org/v1/mappen?suche=Heizung",
          headers: { Accept: "application/json", Authorization: "Bearer s3cr3t-key" },
        }),
        undefined,
        false,
      );
    await ask();
    await ask();
    const [line] = n.log.list();
    expect(line).toMatchObject({ method: "GET", host: "api.example.org", count: 2 });
    expect(line!.raw).toHaveLength(2);
    expect(line!.raw![0]).toMatchObject({
      request: {
        method: "GET",
        url: "https://api.example.org/v1/mappen?suche=Heizung",
        headers: { accept: "application/json", authorization: `Bearer ${RAW_MASK}` },
      },
      answer: {
        status: 200,
        headers: { "content-type": "application/json", "set-cookie": RAW_MASK },
      },
    });
    expect(line!.raw![0]!.request.body).toBeUndefined();
    expect(JSON.parse(line!.raw![0]!.answer!.body!.text!)).toEqual({
      gesamt: 2,
      session: RAW_MASK,
      mappen: [],
    });
    expect(JSON.stringify(n.log.list())).not.toContain("s3cr3t-key");
  });

  it("keeps the error of a request that got no answer, and at most RAW_MAX requests", async () => {
    let calls = 0;
    const n = packageNetwork({
      grant: { manifest: ["https://api.example.org/"] },
      callMs: 5000,
      resolve: publicDns,
      raw: { secrets: [] },
      fetch: (async () => {
        if (calls++ === 0) throw new Error("connect ECONNREFUSED");
        return new Response("ok");
      }) as typeof fetch,
    });
    for (let i = 0; i < RAW_MAX + 5; i++)
      await n.net(JSON.stringify({ url: "https://api.example.org/x" }), undefined, false);
    const lines = n.log.list();
    expect(lines.find((l) => l.status === null)!.raw![0]!.error).toContain("ECONNREFUSED");
    expect(lines.reduce((k, l) => k + (l.raw?.length ?? 0), 0)).toBe(RAW_MAX);
  });

  it("takes nothing raw when the call is not traced", async () => {
    const n = packageNetwork({
      grant: { manifest: ["https://api.example.org/"] },
      callMs: 5000,
      resolve: publicDns,
      fetch: (async () => new Response("ok")) as typeof fetch,
    });
    await n.net(JSON.stringify({ url: "https://api.example.org/x" }), undefined, false);
    expect(n.log.list()[0]!.raw).toBeUndefined();
  });
});

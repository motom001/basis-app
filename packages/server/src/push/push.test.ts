import {
  createDecipheriv,
  createECDH,
  createPublicKey,
  hkdfSync,
  randomBytes,
  verify,
} from "node:crypto";
import { describe, expect, it } from "vitest";
import { memoryStore } from "../store/memory.js";
import { WebPush, encryptPush, pushDeviceId, pushKeyKind } from "./push.js";
import { PUSH_WORKER, WEB_APP_MANIFEST, webAppRoutes } from "./web-app.js";

/** A made-up device that can read what it gets, as a browser does. */
function device(name = "one") {
  const ecdh = createECDH("prime256v1");
  const p256dh = ecdh.generateKeys();
  const auth = randomBytes(16);
  const read = (body: Buffer) => {
    const salt = body.subarray(0, 16);
    const theirs = body.subarray(21, 86);
    const derive = (s: Buffer, saltOf: Buffer, info: Buffer, n: number) =>
      Buffer.from(hkdfSync("sha256", s, saltOf, info, n));
    const info = Buffer.concat([Buffer.from("WebPush: info\0"), p256dh, theirs]);
    const input = derive(ecdh.computeSecret(theirs), auth, info, 32);
    const key = derive(input, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
    const nonce = derive(input, salt, Buffer.from("Content-Encoding: nonce\0"), 12);
    const d = createDecipheriv("aes-128-gcm", key, nonce);
    d.setAuthTag(body.subarray(-16));
    const plain = Buffer.concat([d.update(body.subarray(86, -16)), d.final()]);
    return JSON.parse(plain.subarray(0, -1).toString("utf8")) as Record<string, unknown>;
  };
  return {
    read,
    subscription: {
      endpoint: `https://web.push.apple.com/${name}`,
      keys: { p256dh: p256dh.toString("base64url"), auth: auth.toString("base64url") },
    },
  };
}

function setup(
  answer: (url: string) => number | Response | Error = () => 201,
  retryMs: readonly number[] = [0, 0],
) {
  const store = memoryStore();
  const posts: { url: string; headers: Headers; body: Buffer }[] = [];
  const key = randomBytes(32);
  const push = new WebPush({
    settings: store.settings,
    key,
    subject: "https://home.example.org",
    clock: () => 1_800_000_000_000,
    retryMs,
    fetch: async (url, init) => {
      const body = Buffer.from(init!.body as Uint8Array);
      posts.push({ url: String(url), headers: new Headers(init!.headers), body });
      const said = answer(String(url));
      if (said instanceof Error) throw said;
      return typeof said === "number" ? new Response(null, { status: said }) : said;
    },
  });
  return { store, push, posts, key };
}
const MESSAGE = { title: "Allow?", body: "Shelf", navigate: "https://home.example.org/approvals" };

describe("web push (#561)", () => {
  it("encrypts as the example of RFC 8291, appendix A", () => {
    const bytes = (s: string) => Buffer.from(s, "base64url");
    const sent = encryptPush(
      Buffer.from("When I grow up, I want to be a watermelon"),
      {
        p256dh:
          "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
        auth: "BTBZMqHH6r4Tts7J_aSIgg",
      },
      {
        privateKey: bytes("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"),
        salt: bytes("DGv6ra1nlYgDCS1FRnbzlw"),
      },
    );
    expect(sent.toString("base64url")).toBe(
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
    );
  });

  it("sends a signed message that only the device can read", async () => {
    const { push, posts } = setup();
    const phone = device();
    const id = await push.add("ada", phone.subscription, "iPhone");
    expect(id).toBe(pushDeviceId(phone.subscription.endpoint));
    expect(await push.send("ada", { ...MESSAGE, tag: "t", lang: "en" })).toEqual({
      sent: 1,
      failed: 0,
    });
    expect(await push.send("lea", MESSAGE)).toEqual({ sent: 0, failed: 0 });
    expect(phone.read(posts[0]!.body)).toEqual({
      web_push: 8030,
      notification: { ...MESSAGE, tag: "t", lang: "en" },
    });
    const [, token, k] = /^vapid t=([^,]+), k=(.+)$/u.exec(
      posts[0]!.headers.get("authorization")!,
    )!;
    expect(k).toBe(await push.publicKey());
    const [head, claims, signature] = token!.split(".");
    expect(JSON.parse(Buffer.from(claims!, "base64url").toString())).toEqual({
      aud: "https://web.push.apple.com",
      exp: 1_800_000_000 + 43_200,
      sub: "https://home.example.org",
    });
    const point = Buffer.from(k!, "base64url");
    const key = createPublicKey({
      format: "jwk",
      key: {
        kty: "EC",
        crv: "P-256",
        x: point.subarray(1, 33).toString("base64url"),
        y: point.subarray(33).toString("base64url"),
      },
    });
    const ok = verify(
      "sha256",
      Buffer.from(`${head}.${claims}`),
      { key, dsaEncoding: "ieee-p1363" },
      Buffer.from(signature!, "base64url"),
    );
    expect(ok).toBe(true);
  });

  it("sends only to the push services of the browser makers", async () => {
    const { push } = setup();
    const { subscription } = device();
    for (const endpoint of [
      "http://web.push.apple.com/x",
      "https://192.168.1.1/x",
      "https://web.push.apple.com.example.org/x",
      "https://web.push.apple.com:8443/x",
      "no address",
    ])
      await expect(push.add("ada", { ...subscription, endpoint }, "")).rejects.toThrow();
    await expect(
      push.add("ada", { ...subscription, keys: { p256dh: "AAAA", auth: "AAAA" } }, ""),
    ).rejects.toThrow();
    expect(await push.devices("ada")).toEqual([]);
  });

  it("moves a device the push service no longer knows to the lost ones", async () => {
    const { push } = setup((url) => (url.endsWith("gone") ? 410 : 500));
    await push.add("ada", device("gone").subscription, "Old");
    await push.add("ada", device("busy").subscription, "Phone");
    expect(await push.send("ada", MESSAGE)).toEqual({
      sent: 0,
      failed: 2,
      reasons: ["410", "500"],
    });
    expect(await push.devices("ada")).toMatchObject([
      { userAgent: "Phone", failedAt: 1_800_000_000_000 },
    ]);
    const [lost] = await push.lost("ada");
    expect(lost).toMatchObject({ userAgent: "Old" });
    // Under its new address it takes the place of the lost one.
    await push.add("ada", device("new").subscription, "Old, again", lost!.id);
    expect(await push.lost("ada")).toEqual([]);
    expect(await push.devices("ada")).toHaveLength(2);
  });

  it("tries again after a passing failure, only when asked to", async () => {
    const answers = [new DOMException("slow", "TimeoutError"), 503, 201];
    const { push, posts } = setup(() => answers.shift()!);
    await push.add("ada", device().subscription, "Phone");
    expect(await push.send("ada", MESSAGE)).toEqual({ sent: 0, failed: 1, reasons: ["timeout"] });
    expect(posts).toHaveLength(1);
    expect(await push.send("ada", MESSAGE, { stillWanted: async () => true })).toEqual({
      sent: 1,
      failed: 0,
    });
    expect(posts).toHaveLength(3);
    const [phone] = await push.devices("ada");
    expect(phone).toMatchObject({ sentAt: 1_800_000_000_000 });
    expect(phone).not.toHaveProperty("failedAt");
  });

  it("stops when nobody wants it any more, when it was refused for good, and before it runs out", async () => {
    const again = { stillWanted: async () => true };
    const busy = setup(() => 503);
    await busy.push.add("ada", device().subscription, "Phone");
    await busy.push.send("ada", MESSAGE, { stillWanted: async () => false });
    expect(busy.posts).toHaveLength(1);
    await busy.push.send("ada", MESSAGE, again);
    expect(busy.posts).toHaveLength(4);
    const refused = setup(() => 403);
    await refused.push.add("ada", device().subscription, "Phone");
    expect((await refused.push.send("ada", MESSAGE, again)).reasons).toEqual(["403"]);
    expect(refused.posts).toHaveLength(1);
    const late = setup(() => new Response(null, { status: 429, headers: { "retry-after": "60" } }));
    await late.push.add("ada", device().subscription, "Phone");
    await late.push.send("ada", { ...MESSAGE, ttlSeconds: 60 }, again);
    expect(late.posts).toHaveLength(1);
  });

  it("asks devices again when the server key was lost, and goes along with a changed one", async () => {
    const { push, store, key } = setup();
    await push.add("ada", device().subscription, "Phone");
    const before = await push.publicKey();
    const kind = pushKeyKind(store.settings);
    expect(await kind.list()).toHaveLength(1);
    expect(JSON.stringify(await store.settings.get("push.vapid"))).toContain("v1.");
    key.fill(7);
    expect(await push.publicKey()).not.toBe(before);
    expect(await push.devices("ada")).toEqual([]);
    expect(await push.lost("ada")).toMatchObject([{ userAgent: "Phone" }]);
  });

  it("serves the web app manifest and the worker without a session", async () => {
    const handler = webAppRoutes({
      name: "Shelf",
      start: "/workbench",
      icons: { 192: new Uint8Array([1]) },
      background: "#ffffff",
    });
    const get = (path: string) =>
      handler(new Request(`https://home.example.org${path}`), {} as never);
    expect(await (await get(WEB_APP_MANIFEST))!.json()).toMatchObject({
      display: "standalone",
      start_url: "/workbench",
      icons: [{ src: "/app-icon-192.png", sizes: "192x192" }],
    });
    expect((await get(PUSH_WORKER))!.headers.get("content-type")).toContain("javascript");
    expect((await get("/app-icon-192.png"))!.headers.get("content-type")).toBe("image/png");
    expect(await get("/other")).toBeNull();
  });
});

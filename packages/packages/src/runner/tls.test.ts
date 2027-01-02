import { execFileSync } from "node:child_process";
import { X509Certificate } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Server, type TLSSocket, createServer } from "node:tls";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { packageNetwork } from "./network.js";

/**
 * TLS snapshots of packages (`net_tls`): a made-up home device in the test speaks a small binary protocol over
 * TLS with a self-signed certificate made by openssl for the test; nothing is kept in the repository.
 */
function selfSigned(dir: string, name: string) {
  const key = join(dir, `${name}.key`);
  const cert = join(dir, `${name}.crt`);
  execFileSync(
    "openssl",
    ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-nodes"].concat([
      "-keyout",
      key,
      "-out",
      cert,
      "-days",
      "2",
      "-subj",
      `/CN=${name}.home.example`,
    ]),
    { stdio: "ignore" },
  );
  const pem = readFileSync(cert);
  return {
    key: readFileSync(key),
    cert: pem,
    fingerprint: new X509Certificate(pem).fingerprint256,
  };
}

const bytes = (b: Uint8Array) => Buffer.from(b).toString();

describe("TLS snapshots", () => {
  let dir: string;
  let server: Server;
  let tv: ReturnType<typeof selfSigned>;
  let other: ReturnType<typeof selfSigned>;
  let address: string;
  let origin: string;
  const sockets = new Set<TLSSocket>();

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "basis-tls-"));
    tv = selfSigned(dir, "tv");
    other = selfSigned(dir, "other");
    server = createServer({ key: tv.key, cert: tv.cert }, (socket) => {
      sockets.add(socket);
      socket.on("error", () => {});
      socket.on("close", () => sockets.delete(socket));
      // Answers each piece with its echo, a second piece a little later, and stays open.
      socket.on("data", (d: Buffer) => {
        const t = d.toString();
        if (t === "close") return socket.end("bye");
        if (t === "big") return socket.write(Buffer.alloc(11 * 1048576));
        socket.write(`echo ${t};`);
        setTimeout(() => socket.write("later;"), 30);
      });
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const port = (server.address() as AddressInfo).port;
    address = `tls://127.0.0.1:${port}`;
    origin = `https://127.0.0.1:${port}`;
  });
  afterAll(async () => {
    for (const s of sockets) s.destroy();
    await new Promise<void>((done) => server.close(() => done()));
    rmSync(dir, { recursive: true, force: true });
  });

  const net = (grant: Parameters<typeof packageNetwork>[0]["grant"]) =>
    packageNetwork({ grant, callMs: 10_000 });
  const ask = (x: object) => JSON.stringify(x);
  const body = (s: string) => new TextEncoder().encode(s);

  it("sends the body once and collects bytes until the device is quiet", async () => {
    const n = net({ manifest: [], confirmed: [origin] });
    const r = await n.tls(ask({ url: address, certificate: "any" }), body("status"));
    expect(r.status).toBe(200);
    expect(bytes(r.body)).toBe("echo status;later;");
    const [entry] = n.log.list();
    expect(entry).toMatchObject({ method: "TLS", host: origin.slice(8), status: 200, sent: 6 });
    expect(entry!.received).toBe(18);
  });

  it("ends when the device closes", async () => {
    const r = await net({ manifest: [], confirmed: [origin] }).tls(
      ask({ url: address, certificate: "any", quiet_ms: 5000 }),
      body("close"),
    );
    expect(r.status).toBe(200);
    expect(bytes(r.body)).toBe("bye");
  });

  it("accepts the pinned certificate and refuses another one", async () => {
    const ok = await net({
      manifest: [],
      confirmed: [origin],
      pinned: { [origin]: tv.fingerprint },
    }).tls(ask({ url: address }), body("x"));
    expect(ok.status).toBe(200);
    const n = net({ manifest: [], confirmed: [origin], pinned: { [origin]: other.fingerprint } });
    const no = await n.tls(ask({ url: address }), body("x"));
    expect(no.status).toBe(-2);
    expect(bytes(no.body)).toMatch(/certificate .* changed/);
    expect(n.log.list()[0]).toMatchObject({ refused: true, sent: 0 });
  });

  it("refuses a self-signed certificate without pin or any", async () => {
    const r = await net({ manifest: [], confirmed: [origin] }).tls(
      ask({ url: address }),
      body("x"),
    );
    expect(r.status).toBe(-4);
  });

  it("allows any certificate only for confirmed addresses", async () => {
    const r = await net({ manifest: [origin] }).tls(
      ask({ url: address, certificate: "any" }),
      body("x"),
    );
    expect(r.status).toBe(-2);
  });

  it("refuses addresses neither confirmed nor in the manifest, and bad requests", async () => {
    const n = net({ manifest: [], confirmed: ["https://192.0.2.9:8009"] });
    expect((await n.tls(ask({ url: address, certificate: "any" }), undefined)).status).toBe(-2);
    expect((await n.tls(ask({ url: `${origin}/` }), undefined)).status).toBe(-2);
    expect((await n.tls(ask({ url: "tls://127.0.0.1" }), undefined)).status).toBe(-2);
    expect((await n.tls(ask({ url: `${address}/path` }), undefined)).status).toBe(-2);
    expect((await n.tls("{", undefined)).status).toBe(-1);
    const c = net({ manifest: [], confirmed: [origin] });
    expect((await c.tls(ask({ url: address, certificate: "none" }), undefined)).status).toBe(-1);
    // A public address from the manifest never reaches the home network.
    const m = net({ manifest: ["https://127.0.0.1:1"] });
    expect((await m.tls(ask({ url: "tls://127.0.0.1:1" }), undefined)).status).toBe(-2);
  });

  it("refuses answers larger than 10 MB", async () => {
    const r = await net({ manifest: [], confirmed: [origin] }).tls(
      ask({ url: address, certificate: "any", quiet_ms: 2000 }),
      body("big"),
    );
    expect(r.status).toBe(-3);
  });

  it("ends after max_ms", async () => {
    const started = Date.now();
    const r = await net({ manifest: [], confirmed: [origin] }).tls(
      ask({ url: address, certificate: "any", quiet_ms: 5000, max_ms: 200 }),
      body("x"),
    );
    expect(r.status).toBe(200);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("holds a TLS connection open, with the same rules for its certificate", async () => {
    const n = net({ manifest: [], confirmed: [origin], pinned: { [origin]: tv.fingerprint } });
    expect((await n.open(ask({ url: address }))).status).toBe(200);
    await n.send(body("one"));
    expect(bytes((await n.receive(2000)).body)).toMatch(/^echo one;/);
    n.close();
    const wrong = net({
      manifest: [],
      confirmed: [origin],
      pinned: { [origin]: other.fingerprint },
    });
    const no = await wrong.open(ask({ url: address }));
    expect(no.status).toBe(-2);
    expect(bytes(no.body)).toMatch(/certificate .* changed/);
    expect(wrong.log.list()).toMatchObject([{ method: "TLS", refused: true }]);
    expect(
      (await net({ manifest: [], confirmed: [origin] }).open(ask({ url: address }))).status,
    ).toBe(-4);
  });
});

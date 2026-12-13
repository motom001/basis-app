import { execFileSync } from "node:child_process";
import { X509Certificate } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { type Server, createServer } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Resolve } from "./addresses.js";
import { certificateNames, namesCover, packageNetwork, probeCertificate } from "./network.js";

/**
 * One certificate trusted for every address it names (#277): a made-up wildcard certificate for `*.home.example`,
 * made with openssl for the test; nothing is kept in the repository. Every name resolves to 127.0.0.1.
 */
function wildcard(dir: string, name: string, names: string) {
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
      `/CN=${name}`,
      "-addext",
      `subjectAltName=${names}`,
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

const dec = (b: Uint8Array) => new TextDecoder().decode(b);
const local: Resolve = (_host, cb) => cb(null, [{ address: "127.0.0.1", family: 4 }]);

describe("trusted certificates", () => {
  let dir: string;
  let server: Server;
  let port: number;
  let home: ReturnType<typeof wildcard>;
  let other: ReturnType<typeof wildcard>;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "basis-trust-"));
    home = wildcard(dir, "home.example", "DNS:*.home.example,DNS:home.example");
    other = wildcard(dir, "other.example", "DNS:*.other.example");
    server = createServer({ key: home.key, cert: home.cert }, (_req, res) =>
      res.end("home answers"),
    );
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(async () => {
    await new Promise<void>((done) => server.close(() => done()));
    rmSync(dir, { recursive: true, force: true });
  });

  const call = (
    host: string,
    grant: {
      pinned?: Record<string, string>;
      trusted?: { fingerprint: string; names: string[] }[];
    },
  ) => {
    const origin = `https://${host}:${port}`;
    return packageNetwork({
      grant: { manifest: [], confirmed: [`${origin}/`], ...grant },
      callMs: 10_000,
      resolve: local,
    }).net(JSON.stringify({ url: `${origin}/api/info` }), undefined, false);
  };
  const trusted = () => [
    { fingerprint: home.fingerprint, names: ["*.home.example", "home.example"] },
  ];

  it("reads the names a certificate covers", async () => {
    const info = await probeCertificate(`https://127.0.0.1:${port}`);
    expect(info.fingerprint).toBe(home.fingerprint);
    expect(info.names).toEqual(["*.home.example", "home.example"]);
    expect(certificateNames({ subject: { CN: "NAS.home.example" } } as never)).toEqual([
      "nas.home.example",
    ]);
  });

  it("covers a host by its exact name or one label of a wildcard", () => {
    const names = ["*.home.example", "home.example", "192.168.1.10"];
    expect(namesCover(names, "nas.home.example")).toBe(true);
    expect(namesCover(names, "NAS.Home.Example.")).toBe(true);
    expect(namesCover(names, "home.example")).toBe(true);
    expect(namesCover(names, "192.168.1.10")).toBe(true);
    expect(namesCover(names, "a.nas.home.example")).toBe(false);
    expect(namesCover(names, "nashome.example")).toBe(false);
    expect(namesCover(names, "home.example.evil")).toBe(false);
    expect(namesCover(["*.example"], "home.example")).toBe(false);
    expect(namesCover(["*.home.example"], "")).toBe(false);
  });

  it("reaches every confirmed address the trusted certificate names, without a pin", async () => {
    for (const host of ["nas.home.example", "proxy.home.example", "home.example"]) {
      const r = await call(host, { trusted: trusted() });
      expect(r.status).toBe(200);
      expect(dec(r.body)).toBe("home answers");
    }
  });

  it("does not count at an address the certificate does not name", async () => {
    expect((await call("nas.other.example", { trusted: trusted() })).status).toBe(-4);
    expect((await call("127.0.0.1", { trusted: trusted() })).status).toBe(-4);
  });

  it("refuses when only another certificate is trusted for the host", async () => {
    const r = await call("nas.other.example", {
      trusted: [{ fingerprint: other.fingerprint, names: ["*.other.example"] }],
    });
    expect(r.status).toBe(-2);
    expect(dec(r.body)).toContain(home.fingerprint);
  });

  it("counts next to an older pin of the address, so a renewed certificate is trusted once", async () => {
    const origin = `https://nas.home.example:${port}`;
    const r = await call("nas.home.example", {
      pinned: { [origin]: other.fingerprint },
      trusted: trusted(),
    });
    expect(r.status).toBe(200);
    expect(
      (await call("nas.home.example", { pinned: { [origin]: other.fingerprint } })).status,
    ).toBe(-2);
  });
});

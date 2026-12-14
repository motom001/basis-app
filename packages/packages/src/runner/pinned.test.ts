import { execFileSync } from "node:child_process";
import { X509Certificate } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { type Server, createServer } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { errorText, normalFingerprint, packageNetwork, probeCertificate } from "./network.js";

/**
 * Pinned certificates of home services (#193). A made-up self-signed certificate is made for the test with
 * openssl; nothing is kept in the repository.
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

const dec = (b: Uint8Array) => new TextDecoder().decode(b);

describe("pinned certificates", () => {
  let dir: string;
  let server: Server;
  let origin: string;
  let nas: ReturnType<typeof selfSigned>;
  let other: ReturnType<typeof selfSigned>;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "basis-pin-"));
    nas = selfSigned(dir, "nas");
    other = selfSigned(dir, "other");
    server = createServer({ key: nas.key, cert: nas.cert }, (_req, res) => res.end("nas answers"));
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    origin = `https://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    await new Promise<void>((done) => server.close(() => done()));
    rmSync(dir, { recursive: true, force: true });
  });

  const call = (pinned?: Record<string, string>) =>
    packageNetwork({
      grant: { manifest: [], confirmed: [`${origin}/`], ...(pinned ? { pinned } : {}) },
      callMs: 10_000,
    }).net(JSON.stringify({ url: `${origin}/api/info` }), undefined, false);

  it("shows the certificate for the admin to confirm", async () => {
    const info = await probeCertificate(origin);
    expect(info.fingerprint).toBe(nas.fingerprint);
    expect(info.selfSigned).toBe(true);
    expect(info.trusted).toBe(false);
    expect(info.subject).toContain("nas.home.example");
  });

  it("refuses a self-signed certificate without a pin", async () => {
    const r = await call();
    expect(r.status).toBe(-4);
    // The reason reaches the package (custoshome#83), not only "fetch failed".
    expect(dec(r.body)).toMatch(/self-signed certificate.*DEPTH_ZERO_SELF_SIGNED_CERT/);
  });

  it("accepts exactly the pinned certificate, in any spelling of the fingerprint", async () => {
    const r = await call({ [origin]: nas.fingerprint.replace(/:/g, "").toLowerCase() });
    expect(r.status).toBe(200);
    expect(dec(r.body)).toBe("nas answers");
  });

  it("refuses a changed certificate and names the new fingerprint", async () => {
    const r = await call({ [origin]: other.fingerprint });
    expect(r.status).toBe(-2);
    expect(dec(r.body)).toContain("certificate");
    expect(dec(r.body)).toContain(nas.fingerprint);
  });

  it("keeps the pin to its own origin", async () => {
    const r = await call({ "https://127.0.0.1:1": nas.fingerprint });
    expect(r.status).toBe(-4);
  });

  it("reads fingerprints only when they are some", () => {
    expect(normalFingerprint("ab".repeat(32))).toBe(Array(32).fill("AB").join(":"));
    expect(normalFingerprint("abc")).toBeNull();
    expect(normalFingerprint(42)).toBeNull();
  });

  it("probes only https and never-addresses not at all", async () => {
    await expect(probeCertificate("http://127.0.0.1:1")).rejects.toThrow(/https/);
    await expect(probeCertificate("https://169.254.169.254")).rejects.toThrow(/not allowed/);
  });
});

describe("errorText", () => {
  it("adds the cause of a failed fetch, its message and code", () => {
    const cert = Object.assign(new Error("self-signed certificate"), {
      code: "DEPTH_ZERO_SELF_SIGNED_CERT",
    });
    expect(errorText(new TypeError("fetch failed", { cause: cert }))).toBe(
      "fetch failed: self-signed certificate (DEPTH_ZERO_SELF_SIGNED_CERT)",
    );
    const refused = Object.assign(new Error("connect ECONNREFUSED 192.0.2.1:49443"), {
      code: "ECONNREFUSED",
    });
    expect(errorText(new TypeError("fetch failed", { cause: refused }))).toBe(
      "fetch failed: connect ECONNREFUSED 192.0.2.1:49443",
    );
    const all = Object.assign(
      new AggregateError(
        [Object.assign(new Error("connect EHOSTUNREACH"), { code: "EHOSTUNREACH" })],
        "",
      ),
      { code: "EHOSTUNREACH" },
    );
    expect(errorText(new TypeError("fetch failed", { cause: all }))).toBe(
      "fetch failed: connect EHOSTUNREACH",
    );
    expect(errorText(new Error("time limit reached"))).toBe("time limit reached");
  });
});

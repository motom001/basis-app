import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { admin, setup } from "./test-fixtures.js";
import { readPairing } from "../runner/pairing.js";

/**
 * Pairing by a button (#563) against a made-up device over HTTPS. Its maker's authority and all certificates are made
 * by openssl for the test; nothing is kept in the repository.
 */
const NUMBER = "aabbccfffe00d3e0";
const KEY = "made-up-key-0123456789abcdef";
let dir: string;
const file = (n: string) => join(dir, n);
const ssl = (...args: string[]) => execFileSync("openssl", args, { stdio: "ignore" });
const read = (n: string) => readFileSync(file(n));

function authority(name: string) {
  ssl(
    ..."req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 2".split(" "),
    ...["-keyout", file(`${name}.key`), "-out", file(`${name}.crt`), "-subj", `/CN=${name}`],
  );
}
function signed(name: string, by: string) {
  ssl(
    ..."req -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes".split(" "),
    ...["-keyout", file(`${name}.key`), "-out", file(`${name}.csr`)],
    ...["-subj", `/O=Demo Lights/CN=${NUMBER}`],
  );
  writeFileSync(file("leaf.ext"), "basicConstraints=CA:FALSE\n");
  ssl(
    ...["x509", "-req", "-in", file(`${name}.csr`), "-CA", file(`${by}.crt`)],
    ...["-CAkey", file(`${by}.key`), "-CAcreateserial", "-days", "2"],
    ...["-extfile", file("leaf.ext"), "-out", file(`${name}.crt`)],
  );
}

let server: Server;
let address: string;
let pressed = false;
let answer: unknown;
const requests: { method?: string | undefined; url?: string | undefined; body: string }[] = [];
const show = (name: string) =>
  server.setSecureContext({ key: read(`${name}.key`), cert: read(`${name}.crt`) });

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "basis-pairing-"));
  authority("maker");
  authority("stranger");
  signed("lamp", "maker");
  signed("copy", "stranger");
  server = createServer({ key: read("lamp.key"), cert: read("lamp.crt") }, (req, res) => {
    let body = "";
    req.on("data", (d) => (body += String(d)));
    req.on("end", () => {
      requests.push({ method: req.method, url: req.url, body });
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify(
          answer ??
            (pressed
              ? [{ success: { username: KEY } }]
              : [{ error: { type: 101, description: "button not pressed" } }]),
        ),
      );
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  address = `127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  pressed = false;
  answer = undefined;
  requests.length = 0;
  show("lamp");
});

async function installed(extra = "") {
  const pem = read("maker.crt").toString().trim().split("\n");
  const s = setup({
    secrets: { seal: (x) => `sealed:${x}`, unseal: (x) => x.slice(7) },
    runner: { load: async () => {}, useSettings: () => {} } as never,
  });
  const code = [
    "code:",
    "  module: code/package.wasm",
    "  actions: true",
    "  addresses: [address]",
    "  settings:",
    "    - { key: address, name: Address, type: address, required: true }",
    "    - { key: app_key, name: Key, type: secret, required: true }",
    ...(extra ? [extra] : []),
    "  pairing:",
    "    address: address",
    "    key: app_key",
    "    press: Press the button on top.",
    "    de: { press: Drück den Knopf oben. }",
    "    authorities: |",
    ...pem.map((l) => `      ${l}`),
    '    request: { path: /api, body: { devicetype: "demo#app" } }',
    "    answer:",
    "      key: /0/success/username",
    "      waiting: { pointer: /0/error/type, equals: 101 }",
  ].join("\n");
  s.publish([{ id: "lights", version: "1.0.0", code }]);
  const plan = await s.manager.planInstall([{ id: "lights" }], admin);
  const run = await s.manager.run(plan.id, { rights: true }, admin);
  expect(run.packages[0]).toMatchObject({ ok: true });
  return s;
}

describe("pairing by a button on the device (#563)", () => {
  it("fetches the key once the button was pressed, and trusts the device its maker signed", async () => {
    const { manager, logger } = await installed();
    const info = (await manager.settings("lights")).pairing;
    expect(info).toMatchObject({ key: "app_key", pressDe: "Drück den Knopf oben." });
    expect(info).not.toHaveProperty("request");

    const device = await manager.pairingDevice("lights", address);
    expect(device).toMatchObject({
      address: `https://${address}`,
      device: NUMBER,
      verified: true,
      confirm: false,
    });
    expect(requests).toEqual([]);

    const input = { address, fingerprint: device.fingerprint };
    expect(await manager.pair("lights", input, admin)).toEqual({ paired: false, waiting: true });
    expect((await manager.settings("lights")).saved).toBeNull();

    pressed = true;
    const done = await manager.pair("lights", input, admin);
    expect(done).toMatchObject({
      paired: true,
      settings: {
        values: { address: `https://${address}` },
        secretsSet: ["app_key"],
        pins: { address: device.fingerprint },
      },
    });
    expect(await manager.settingValues("lights")).toMatchObject({ app_key: KEY });
    expect(requests.at(-1)).toEqual({
      method: "POST",
      url: "/api",
      body: '{"devicetype":"demo#app"}',
    });
    expect(JSON.stringify([done, logger])).not.toContain(KEY);
    expect(JSON.stringify(await manager.history("lights"))).not.toContain(KEY);
  });

  it("asks before it trusts a device its maker did not sign, also one with the same number", async () => {
    const { manager } = await installed();
    show("copy");
    pressed = true;
    const device = await manager.pairingDevice("lights", address);
    expect(device).toMatchObject({ device: NUMBER, verified: false, confirm: true });
    const input = { address, fingerprint: device.fingerprint };
    await expect(manager.pair("lights", input, admin)).rejects.toMatchObject({ status: 409 });
    expect(requests).toEqual([]);
    expect(await manager.pair("lights", { ...input, confirmed: true }, admin)).toMatchObject({
      paired: true,
      settings: { pins: { address: device.fingerprint } },
    });
    // Trusted now: no second question.
    expect(await manager.pairingDevice("lights", address)).toMatchObject({ confirm: false });
  });

  it("stops when another device answers than the one shown", async () => {
    const { manager } = await installed();
    const { fingerprint } = await manager.pairingDevice("lights", address);
    show("copy");
    pressed = true;
    await expect(
      manager.pair("lights", { address, fingerprint, confirmed: true }, admin),
    ).rejects.toMatchObject({ status: 409 });
    expect(requests).toEqual([]);
  });

  it("asks for no key while other settings are missing, and says when the device gives none", async () => {
    const { manager } = await installed(
      "    - { key: room, name: Room, type: text, required: true }",
    );
    const { fingerprint } = await manager.pairingDevice("lights", address);
    const input = { address, fingerprint };
    pressed = true;
    await expect(manager.pair("lights", input, admin)).rejects.toMatchObject({
      status: 422,
      details: { fields: { room: expect.any(String) } },
    });
    expect(requests).toEqual([]);
    const full = { ...input, values: { room: "Hall", address: "http://other.example" } };
    answer = [{ success: { username: "x".repeat(5000) } }];
    await expect(manager.pair("lights", full, admin)).rejects.toMatchObject({ status: 502 });
    answer = { hello: "world" };
    await expect(manager.pair("lights", full, admin)).rejects.toMatchObject({ status: 502 });
    answer = undefined;
    expect(await manager.pair("lights", full, admin)).toMatchObject({
      paired: true,
      settings: { values: { room: "Hall", address: `https://${address}` } },
    });
  });

  it("says what is wrong with an address, and that a package has no pairing", async () => {
    const { manager } = await installed();
    await expect(manager.pairingDevice("lights", "not an address")).rejects.toMatchObject({
      status: 422,
      details: { fields: { address: expect.any(String) } },
    });
    await expect(manager.pairingDevice("lights", "127.0.0.1:1")).rejects.toMatchObject({
      status: 502,
    });
    await expect(manager.pairingDevice("nothing", address)).rejects.toMatchObject({ status: 404 });
  });
});

describe("code.pairing of a manifest (#563)", () => {
  const fields = [
    { key: "address", name: "Address", type: "address" as const },
    { key: "token", name: "Token", type: "secret" as const },
  ];
  const good = {
    address: "address",
    key: "token",
    press: "Press it.",
    de: { press: "Drück ihn." },
    request: { path: "/api/v1/new" },
    answer: { key: "/auth_token", waiting: { status: 403 } },
  };
  const read = (x: unknown) => {
    const problems: { key: string; values: Record<string, string> }[] = [];
    return [readPairing(x, fields, ["address"], problems), problems[0]?.values.part] as const;
  };

  it("reads a pairing with a status for 'not pressed yet'", () => {
    expect(read(good)[0]).toMatchObject({
      request: { method: "POST", path: "/api/v1/new" },
      answer: { waiting: { status: 403 } },
    });
  });

  it.each([
    ["address", { address: "token" }],
    ["key", { key: "address" }],
    ["press", { de: {} }],
    ["device", { device: "On its bottom." }],
    ["authorities", { authorities: "no certificate" }],
    ["request.method", { request: { path: "/api", method: "DELETE" } }],
    ["request.path", { request: { path: "//other.example/x?y" } }],
    ["answer.key", { answer: { key: "auth_token", waiting: { status: 403 } } }],
    ["answer.waiting", { answer: { key: "/auth_token" } }],
  ])("refuses a wrong %s", (part, change) => {
    expect(read({ ...good, ...change })).toEqual([null, part]);
  });
});

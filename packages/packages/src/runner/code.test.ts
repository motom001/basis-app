import { describe, expect, it } from "vitest";
import { packageTexts } from "../texts.js";
import { hasNetwork, needsConfirmation, readCode, rightsPoints } from "./code.js";

const app = {
  events: { "door.opened": "Door opened", "alarm.armed": "Alarm armed" },
  rights: { "devices.read": "Read devices", "devices.write": "Switch devices" },
};
const t = packageTexts("en");
const base = {
  module: "code/main.wasm",
  events: ["door.opened"],
  rights: ["devices.read"],
  network: ["https://api.example.org/v1/"],
};

describe("code section", () => {
  it("reads a valid section", () => {
    const r = readCode(base, app, [{ name: "code/main.wasm", size: 1000 }]);
    expect(r.problems).toEqual([]);
    expect(r.code).toEqual({ ...base, actions: false, addresses: [] });
  });

  it("names what is wrong", () => {
    const r = readCode(
      {
        module: "../main.wasm",
        events: ["made.up"],
        rights: ["root"],
        network: ["http://x.example/", "https://u:p@x.example/"],
        addresses: ["Bad Name"],
      },
      app,
    );
    expect(r.code).toBeNull();
    expect(r.problems.map((p) => p.key)).toEqual([
      "code.module",
      "code.unknownEvent",
      "code.unknownRight",
      "code.networkAddress",
      "code.networkAddress",
      "code.addressSetting",
    ]);
    expect(
      readCode(base, app, [{ name: "code/main.wasm", size: 65 * 1048576 }]).problems[0]?.key,
    ).toBe("code.tooLarge");
    expect(readCode(base, app, [{ name: "code/other.wasm", size: 1 }]).problems[0]?.key).toBe(
      "code.moduleMissing",
    );
  });

  it("shows rights points and marks new ones", () => {
    const before = readCode(base, app).code!;
    const after = readCode({ ...base, rights: ["devices.read", "devices.write"] }, app).code!;
    const points = rightsPoints(after, app, t, before);
    expect(points.map((p) => [p.text, p.new])).toEqual([
      ["Reacts to: Door opened", false],
      ["Read devices", false],
      ["Switch devices", true],
      ["Reaches on the internet: https://api.example.org/v1/", false],
    ]);
  });

  it("names an address setting by its name in both languages", () => {
    const code = readCode(
      {
        module: "code/main.wasm",
        actions: true,
        addresses: ["server"],
        settings: [
          {
            key: "server",
            name: "Server address",
            de: { name: "Server-Adresse" },
            type: "address",
          },
        ],
      },
      app,
    ).code!;
    const point = rightsPoints(code, app, t).find((p) => p.kind === "address");
    expect(point).toMatchObject({
      text: "Reaches the address you enter in the setting “Server address”",
      name: "Server address",
      nameDe: "Server-Adresse",
    });
    expect(rightsPoints(code, app, packageTexts("de"))[1]?.text).toBe(
      "Erreicht die Adresse, die du in der Einstellung „Server address“ einträgst",
    );
  });

  it("needs a new confirmation only when the package may do more", () => {
    const before = readCode(base, app).code!;
    expect(needsConfirmation(null, before)).toBe(true);
    expect(needsConfirmation(before, before)).toBe(false);
    expect(
      needsConfirmation(
        before,
        readCode({ ...base, events: ["door.opened", "alarm.armed"] }, app).code,
      ),
    ).toBe(false);
    expect(
      needsConfirmation(
        before,
        readCode({ ...base, network: [...base.network, "https://b.example/"] }, app).code,
      ),
    ).toBe(true);
    expect(hasNetwork(before)).toBe(true);
  });

  it("reads code.test and refuses wrong ones (#178)", () => {
    const ok = readCode(
      {
        ...base,
        test: { event: base.events[0], fileTypes: ["image/*", "image/*"], de: { help: "Hilfe" } },
      },
      app,
    );
    expect(ok.code?.test).toEqual({
      event: base.events[0],
      fileTypes: ["image/*"],
      helpDe: "Hilfe",
    });
    const keys = (test: unknown) => readCode({ ...base, test }, app).problems.map((p) => p.key);
    expect(keys("yes")).toEqual(["code.test"]);
    expect(keys({ fileTypes: ["image/png"] })).toEqual(["code.testTarget"]);
    expect(keys({ event: "made.up", fileTypes: ["image/png"] })).toEqual(["code.testEvent"]);
    expect(keys({ action: "clean", fileTypes: ["image/png"] })).toEqual(["code.testAction"]);
    expect(keys({ event: base.events[0], fileTypes: ["pdf"] })).toEqual(["code.testTypes"]);
    expect(keys({ event: base.events[0], fileTypes: [] })).toEqual(["code.testTypes"]);
  });
});

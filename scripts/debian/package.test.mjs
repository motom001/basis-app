import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { debianVersion, made, readConfig } from "./package.mjs";

const example = JSON.parse(
  readFileSync(new URL("./example/.github/debian.json", import.meta.url), "utf8"),
);
const read = (changes) => readConfig(JSON.stringify({ ...example, ...changes }));
const files = (config, more) =>
  made(config, { version: "1.2.0", architecture: "amd64", size: 10, summary: "A demo.", ...more });

describe("debian.json", () => {
  it("is complete with the few fields an app gives", () => {
    expect(read()).toEqual({ ...example, environment: {}, depends: [] });
  });

  it.each([
    ["package", "Demo Pantry"],
    ["package", "../demo"],
    ["name", 'Demo"\nUser=root'],
    ["name", "100% demo"],
    ["prefix", "demo"],
    ["manual", "http://example.org"],
    ["start", "/etc/demo.js"],
    ["start", "../demo.js"],
    ["port", 80],
    ["port", "8080"],
    ["files", []],
    ["files", ["../other"]],
    ["files", [".data"]],
    ["files", [".env.local"]],
    ["files", ["."]],
    ["environment", { DEMO_A: "x\nUser=root" }],
    ["depends", ["a, b"]],
    ["prot", 1],
  ])("refuses %s: %j and names it", (key, value) => {
    expect(() => read({ [key]: value })).toThrow(`"${key}"`);
  });

  it("names every mistake at once", () => {
    expect(() => readConfig("{}")).toThrow(/"package".*"name".*"prefix".*"port".*"files"/u);
  });
});

it("puts a prerelease before its release", () => {
  expect(debianVersion("v1.2.0")).toBe("1.2.0");
  expect(debianVersion("1.2.0-next.202701011200")).toBe("1.2.0~next.202701011200");
  expect(() => debianVersion("latest")).toThrow("latest");
});

describe("the files of the package", () => {
  const config = read({ environment: { DEBIAN_EXAMPLE_BACKUP_DIR: "/var/lib/debian-example/b" } });
  const all = files(config, { commit: "1a2b3c4" });

  it("leave no blank open", () => {
    for (const [path, text] of Object.entries(all)) expect(text, path).not.toMatch(/@[A-Z]+@/u);
  });

  it("tell the app port, data folder and version, and what the app adds", () => {
    const service = all["usr/lib/systemd/system/debian-example.service"];
    for (const line of [
      "DEBIAN_EXAMPLE_PORT=8099",
      "DEBIAN_EXAMPLE_DATA_DIR=/var/lib/debian-example",
      "DEBIAN_EXAMPLE_VERSION=1.2.0",
      "DEBIAN_EXAMPLE_COMMIT=1a2b3c4",
      "DEBIAN_EXAMPLE_BACKUP_DIR=/var/lib/debian-example/b",
    ])
      expect(service).toContain(`Environment="${line}"`);
    expect(service).toContain("User=debian-example\n");
  });

  it("name what the app needs besides Node.js", () => {
    const control = files(read({ depends: ["qpdf", "poppler-utils (>= 22)"] }))["DEBIAN/control"];
    expect(control).toMatch(/^Depends: .*libatomic1, qpdf, poppler-utils \(>= 22\)$/mu);
    expect(control).toMatch(/^Description: A demo$/mu);
  });

  it.each(["postinst", "prerm", "postrm"])("bring a %s the shell can read", (name) => {
    const { status, stderr } = spawnSync("sh", ["-n"], {
      input: all[`DEBIAN/${name}`],
      encoding: "utf8",
    });
    expect({ status, stderr }).toEqual({ status: 0, stderr: "" });
  });
});

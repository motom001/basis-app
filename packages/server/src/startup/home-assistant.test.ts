import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { takeHomeAssistantOptions } from "./home-assistant.js";

let dir: string;
let file: string;
const lines: string[] = [];
const take = (env: Record<string, string | undefined>) =>
  takeHomeAssistantOptions({ prefix: "APP", file, env, log: (m) => lines.push(m) });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "basis-ha-"));
  file = join(dir, "options.json");
  lines.length = 0;
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("settings from Home Assistant", () => {
  it("fills in what the environment does not say", () => {
    writeFileSync(
      file,
      JSON.stringify({
        public_url: " https://app.example.org ",
        demo: true,
        push: false,
        days: 7,
        names: ["a", "b"],
      }),
    );
    const env = {};
    take(env);
    expect(env).toEqual({
      APP_PUBLIC_URL: "https://app.example.org",
      APP_DEMO: "1",
      APP_PUSH: "0",
      APP_DAYS: "7",
      APP_NAMES: "a,b",
    });
  });

  it("lets a variable win that is set, and not one that is empty", () => {
    writeFileSync(file, JSON.stringify({ public_url: "https://b.example.org", email: "b" }));
    const env = { APP_PUBLIC_URL: "https://a.example.org", APP_EMAIL: "" };
    expect(take(env)).toEqual(["APP_EMAIL"]);
    expect(env).toEqual({ APP_PUBLIC_URL: "https://a.example.org", APP_EMAIL: "b" });
  });

  it("leaves out empty answers, groups and names no variable can have", () => {
    writeFileSync(
      file,
      JSON.stringify({ a: "", b: null, c: { d: 1 }, e: [], f: [{ g: 1 }], "h=i": "x" }),
    );
    const env = {};
    expect(take(env)).toEqual([]);
    expect(env).toEqual({});
  });

  it("does nothing outside Home Assistant", () => {
    expect(take({})).toEqual([]);
    expect(lines).toEqual([]);
  });

  it("starts with a broken file, and never logs what is in it", () => {
    writeFileSync(file, '{"password": "geheim');
    expect(take({})).toEqual([]);
    writeFileSync(file, '{"password": "geheim"}');
    take({});
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("not JSON");
    expect(lines[1]).toContain("APP_PASSWORD");
    expect(lines.join()).not.toContain("geheim");
  });
});

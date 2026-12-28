/**
 * The code kit (kit/) inside the runner. CI builds its test modules in the workflow "Runner modules" and sets
 * WASI_TEST_MODULES; without it only the comparison of kit.h with the ABI runs.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DMS_HOST_FUNCTIONS, EXPORTS, HOST_FUNCTIONS, loadModule } from "./module.js";
import { runInWorker, type RunnerHost } from "./run.js";

const header = readFileSync(new URL("../../kit/kit.h", import.meta.url), "utf8");
const pairs = (macro: string): string[][] =>
  [...header.matchAll(new RegExp(`${macro}\\("(\\w+)", "(\\w*)"\\)`, "g"))].map((m) => [
    m[1]!,
    m[2]!,
  ]);

describe("kit.h", () => {
  it("names every function of the ABI, with Ablago's name where there is one", () => {
    const dms = new Map(Object.entries(DMS_HOST_FUNCTIONS).map(([name, fn]) => [fn, name]));
    expect(pairs("KIT_HOST").sort()).toEqual(
      HOST_FUNCTIONS.map((fn) => [fn, dms.get(fn) ?? ""]).sort(),
    );
  });

  it("exports the event and the action under the names the runner looks for", () => {
    expect(pairs("KIT_EXPORT")).toEqual([[...EXPORTS.event], [...EXPORTS.action]]);
  });
});

const dir = process.env.WASI_TEST_MODULES;

describe.skipIf(!dir)("the code kit, built with the WASI SDK", () => {
  const load = (name: string) =>
    loadModule(new Uint8Array(readFileSync(join(dir ?? "", `${name}.wasm`))));

  async function call(
    name: string,
    input: unknown,
    { kind = "event", host }: { kind?: "event" | "action"; host?: RunnerHost } = {},
  ) {
    const lines: Array<[number, string]> = [];
    const r = await runInWorker({
      ...load(name),
      input: { kind, json: JSON.stringify(input) },
      host: host ?? (async () => ({ status: 404, body: new Uint8Array() })),
      log: (level, text) => lines.push([level, text]),
    });
    return { ...r, lines };
  }

  /** What the kit writes for each text it read; null when it refused the text. */
  async function readAndWrite(texts: string[]): Promise<Array<string | null>> {
    const r = await call("kit", { do: "json", texts });
    expect(r).toMatchObject({ ok: true, rc: 0 });
    return JSON.parse(r.result) as Array<string | null>;
  }

  it.each([
    ["kit", "basis"],
    ["kit-dms", "dms"],
  ] as const)("%s speaks only the ABI %s and imports only what it calls", async (name, abi) => {
    const { check } = load(name);
    expect(new Set(check.host.map((h) => h.module))).toEqual(new Set([abi]));
    expect(check.host.map((h) => h.fn).sort()).toEqual([
      "answer_length",
      "answer_read",
      "api",
      "log",
      "result",
    ]);
    expect(await call(name, { any: "thing" }, { kind: "action" })).toMatchObject({
      rc: 0,
      result: '{"any":"thing"}',
    });
  });

  it("reads JSON and writes the same again", async () => {
    const texts = [
      "{}",
      "[]",
      ' { "a" : [ 1 , -2.5e+3 , true , false , null , "" ] } ',
      '"\\"\\\\\\/\\b\\f\\n\\r\\t\\u00e4\\u20AC\\ud83c\\udf3b ä € 🌻"',
      "0",
      '{"":{"":[[],{}]}}',
      `${"[".repeat(64)}${"]".repeat(64)}`,
    ];
    const written = await readAndWrite(texts);
    expect(written.map((w) => JSON.parse(w ?? "") as unknown)).toEqual(
      texts.map((t) => JSON.parse(t) as unknown),
    );
  });

  it("keeps every digit of a long number", async () => {
    expect(await readAndWrite(["[12345678901234567890, 1.10, 1E5]"])).toEqual([
      "[12345678901234567890,1.10,1E5]",
    ]);
  });

  it("refuses broken and deeply nested JSON", async () => {
    const broken = [
      ..."{ } [ ] , : \" - + . \\ tru nul falsey 01 1. .5 1e 1e+ -a +1 NaN Infinity 'a'".split(" "),
      ...["", " ", "[1,]", "[,1]", "[1 2]", "{,}", '{"a"}', '{"a":}', '{"a":1,}', "{a:1}", "{1:1}"],
      ...["[1]]", "{} {}", '"a', '"a\\"', '"\\x"', '"\\u12"', '"\\u12g4"', '"\\', '["a"', "[1}"],
      `${"[".repeat(65)}${"]".repeat(65)}`,
      "[".repeat(20_000),
      '{"a":'.repeat(20_000),
    ];
    expect(await readAndWrite(broken)).toEqual(broken.map(() => null));
  });

  it("takes line breaks in a text and never lets a text end early", async () => {
    const written = await readAndWrite(['"a\nb\tc"', '"a\\u0000b"', '"\\ud83c-\\udf3b"']);
    expect(written.map((w) => JSON.parse(w ?? "") as unknown)).toEqual([
      "a\nb\tc",
      "a\ufffdb",
      "\ufffd-\ufffd",
    ]);
  });

  it("agrees with JSON.parse on changed documents", async () => {
    // Fixed seed, so a failure can be repeated.
    let seed = 491;
    const random = (n: number) => {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      return (seed >>> 8) % n;
    };
    const base =
      '{"a":[1,-2.5e3,true,null,"x\\n\\u00e4\\\\"],"b":{"c":"ä€","d":[]},"e":0.10,"f":false}';
    const pieces = [...'{}[],:"\\0123.-+eEtu ', "true", "null", "\\u0041", '"k":'];
    const texts = Array.from({ length: 3000 }, () => {
      let t = base;
      for (let i = random(3); i >= 0; i--) {
        const at = random(t.length);
        t =
          t.slice(0, at) +
          (random(2) ? pieces[random(pieces.length)] : "") +
          t.slice(at + random(3));
      }
      return t;
    });
    const parse = (t: string | null): unknown => {
      try {
        return { value: JSON.parse(t ?? "") as unknown };
      } catch {
        return "broken";
      }
    };
    let good = 0;
    for (let i = 0; i < texts.length; i += 300) {
      const some = texts.slice(i, i + 300);
      const written = await readAndWrite(some);
      some.forEach((t, k) => expect(parse(written[k]!), t).toEqual(parse(t)));
      good += written.filter((w) => w !== null).length;
    }
    // Both kinds must really occur.
    expect(good).toBeGreaterThan(300);
    expect(good).toBeLessThan(2700);
  });

  it("looks values up and falls back for missing ones and other kinds", async () => {
    const value = `{"name":"Lamp","size":2.5,"huge":1e999,"on":true,"list":[1,[2,3],4],"twice":"a","twice":"b"}`;
    const r = await runInWorker({
      ...load("kit"),
      input: { kind: "event", json: `{"do":"look","value":${value}}` },
      host: async () => ({ status: 404, body: new Uint8Array() }),
    });
    expect(JSON.parse(r.result)).toEqual({
      name: "Lamp",
      missing: "?",
      wrong: "?",
      size: 2.5,
      huge: -1,
      on: 1,
      notOn: 7,
      of: ["Lamp", "?", 2.5, -1, 1, 7],
      count: 3,
      last: "b",
      keys: "name size huge on list twice twice ",
    });
  });

  it.each([
    [100, "ab", "ababab", 0],
    [6, "ab", "ababab", 0],
    [5, "ab", "ababa", 1],
    [0, "ab", "", 1],
    [0, "", "", 0],
    [7, "🌻", "🌻", 1],
    [8, "🌻", "🌻🌻", 1],
    [3, "€", "€", 1],
  ])("a text of at most %i bytes from 3 × %j", async (max, text, expected, cut) => {
    const r = await call("kit", { do: "limit", max, text });
    expect(JSON.parse(r.result)).toEqual({
      text: expected,
      len: Buffer.byteLength(expected),
      cut,
    });
  });

  it.each([
    [6, "ab", "…", "ababab", 0],
    [5, "ab", "…", "ab…", 1],
    [7, "€", "...", "€...", 1],
    [8, "🌻", "…", "🌻…", 1],
    [6, "🌻", "…", "…", 1],
    [3, "ab", "…", "…", 1],
    [2, "ab", "…", "ab", 1],
    [5, "ab", "", "ababa", 1],
    [100, "a".repeat(60), "…", `${"a".repeat(97)}…`, 1],
  ])(
    "ends a cut text of at most %i bytes from 3 × %j with %j",
    async (max, text, ending, expected, cut) => {
      for (const name of ["kit", "kit-dms"]) {
        const r = await call(name, { do: "limit", max, text, ending });
        expect(JSON.parse(r.result)).toEqual({
          text: expected,
          len: Buffer.byteLength(expected),
          cut,
        });
      }
    },
  );

  it.each([
    ["short", 'HTTP 502 "Bad\nGateway" 100 % %s', 'HTTP 502 "Bad\nGateway" 100 % %s'],
    ["empty", "", ""],
    ["too long", "€".repeat(5000), `${"€".repeat(3332)}…`],
    ["too long and all escaped", "\u001f".repeat(20_000), `${"\u001f".repeat(9997)}…`],
  ])("an answer marked as failed, %s", async (_, text, expected) => {
    const r = await call("kit", { do: "failed", text });
    expect(r).toMatchObject({ rc: 0, lines: [] });
    expect(JSON.parse(r.result)).toEqual({ text: expected, failed: true });
  });

  it("logs foreign text as it is and cuts long lines between characters", async () => {
    expect((await call("kit", { do: "log", text: "100 % %s %n" })).lines).toEqual([
      [2, "100 % %s %n"],
    ]);
    const long = `a${"€".repeat(1000)}`;
    expect((await call("kit", { do: "log", text: long })).lines).toEqual([
      [2, `a${"€".repeat(666)}`],
    ]);
  });

  it("a failure never counts as success", async () => {
    const r = await call("kit", { do: "nonsense" });
    expect(r.rc).toBe(1);
    expect(r.lines).toEqual([[3, "unknown: nonsense"]]);
  });

  it.each([
    ['{"a": [1, "ä"]}', '200 {"a":[1,"ä"]}'],
    ["", "200 no JSON"],
    ["<html>", "200 no JSON"],
  ])("reads the answer %j", async (body, expected) => {
    const host: RunnerHost = async () => ({ status: 200, body: new TextEncoder().encode(body) });
    expect((await call("kit", { do: "answer" }, { host })).result).toBe(expected);
    expect((await call("kit-dms", { do: "answer" }, { host })).result).toBe(expected);
  });

  it("works from C++", async () => {
    expect((await call("kit-cpp", { name: "Mo" })).result).toBe("Hello Mo");
  });

  it("runs the example", async () => {
    const devices = [{ name: 'Lamp "left"' }, { name: "Heating" }, {}];
    const host: RunnerHost = async () => ({
      status: 200,
      body: new TextEncoder().encode(JSON.stringify(devices)),
    });
    const r = await call(
      "kit-example",
      { action: "tool", tool: "devices.list", input: {} },
      { kind: "action", host },
    );
    expect(JSON.parse(r.result)).toEqual({
      text: '- Lamp "left"\n- Heating\n- (no name)\n',
      data: { count: 3 },
    });
    const refused = await call(
      "kit-example",
      { action: "tool", tool: "devices.list", input: {} },
      { kind: "action" },
    );
    expect(refused.rc).toBe(0);
    expect(JSON.parse(refused.result)).toEqual({
      text: "The devices could not be read (HTTP 404).",
      failed: true,
    });
  });
});

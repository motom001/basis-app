import { describe, expect, it } from "vitest";
import { memoryLogger, memoryStore } from "../memory.js";
import type { ServiceAccounts } from "../ports.js";
import { needsConfirmation, readCode, rightsPoints } from "./code.js";
import { PackageRunner, type PackageToolHandle, type RunnablePackage } from "./manager.js";
import { readTools, toolAnswer, ToolFailed, toolRightsProblems, toolSync } from "./tools.js";
import { buildModule, I, memoryImport, op } from "./wasm-builder.js";
import type { CodeProblem } from "./code.js";

/** Packages bring MCP tools (#192). A made-up Docker package; no real data. */
const app = { events: {}, rights: {} };
const LIST = {
  name: "containers.list",
  title: "List containers",
  de: { title: "Container auflisten" },
  description: "Lists the containers with name, image and state.",
  kind: "read",
};
const RESTART = {
  name: "containers.restart",
  title: "Restart a container",
  de: { title: "Container neu starten" },
  description: "Restarts one container.",
  kind: "write",
  input: {
    type: "object",
    properties: { name: { type: "string" } },
    required: ["name"],
  },
};

const read = (tools: unknown) => {
  const problems: CodeProblem[] = [];
  return { tools: readTools(tools, problems), problems: problems.map((p) => p.key) };
};

describe("tools in the manifest", () => {
  it("reads tools with titles, kind and input", () => {
    const { tools, problems } = read([LIST, RESTART]);
    expect(problems).toEqual([]);
    expect(tools.map((t) => [t.name, t.kind, t.titleDe])).toEqual([
      ["containers.list", "read", "Container auflisten"],
      ["containers.restart", "write", "Container neu starten"],
    ]);
    expect(tools[1]!.input?.required).toEqual(["name"]);
  });

  it("takes the German description for people, and does without it", () => {
    const german = { ...LIST, de: { ...LIST.de, description: "Listet die Container." } };
    const { tools, problems } = read([german, RESTART]);
    expect(problems).toEqual([]);
    expect(tools.map((t) => t.descriptionDe)).toEqual(["Listet die Container.", undefined]);
  });

  it("reads a default level for AI assistants and shows it in the preview (#344)", () => {
    const scan = { ...LIST, name: "network.scan", assistant: "none" };
    const { tools, problems } = read([scan, LIST]);
    expect(problems).toEqual([]);
    expect(tools.map((t) => t.assistant)).toEqual(["none", undefined]);
    const code = readCode({ module: "code/main.wasm", tools: [scan, LIST] }, app).code!;
    expect(rightsPoints(code, app, (k) => k).map((p) => p.assistant)).toEqual(["none", undefined]);
  });

  it("refuses names, texts, kinds, inputs and a confirmation input that do not fit", () => {
    expect(read([{ ...LIST, name: "Other.Package" }]).problems).toEqual(["code.toolName"]);
    expect(read([{ ...LIST, name: "a.b.c.d" }]).problems).toEqual(["code.toolName"]);
    expect(read([LIST, LIST]).problems).toEqual(["code.toolTwice"]);
    expect(read([{ ...LIST, de: {} }]).problems).toEqual(["code.toolTexts"]);
    expect(read([{ ...LIST, kind: "admin" }]).problems).toEqual(["code.toolKind"]);
    expect(read([{ ...LIST, level: "all" }]).problems).toEqual(["code.toolLevel"]);
    expect(read([{ ...LIST, assistant: "write" }]).problems).toEqual(["code.toolAssistant"]);
    expect(read([{ ...LIST, input: { type: "array" } }]).problems).toEqual(["code.toolInput"]);
    expect(
      read([{ ...RESTART, input: { type: "object", properties: { confirmation: {} } } }]).problems,
    ).toEqual(["code.toolConfirmation"]);
    expect(read("nope").problems).toEqual(["code.listExpected"]);
  });

  it("reads the rights a call needs, also by an input (#481)", () => {
    const CHANGE = {
      ...RESTART,
      name: "containers.change",
      input: {
        type: "object",
        properties: { action: { type: "string", enum: ["rename", "remove"] } },
        required: ["action"],
      },
      rights: { by: "action", values: { rename: ["U"], remove: ["D"] } },
    };
    const given = [{ ...RESTART, rights: ["X"] }, { ...LIST, rights: ["R"] }, CHANGE];
    const { tools, problems } = read(given);
    expect(problems).toEqual([]);
    expect(toolRightsProblems(given)).toEqual([]);
    expect(tools.map((t) => t.rights)).toEqual([["X"], undefined, CHANGE.rights]);
  });

  it("is strict where the rights are not clear, and says so only in the check (#481)", () => {
    const input = {
      type: "object",
      properties: { action: { enum: ["rename", "remove"] }, name: { type: "string" } },
      required: ["action"],
    };
    const of = (tool: object) => {
      const { tools, problems } = read([tool]);
      expect(problems).toEqual([]);
      return [tools[0]!.rights, toolRightsProblems([tool]).map((p) => p.key)];
    };
    const write = (rights: unknown, more: object = {}) =>
      of({ ...RESTART, input, rights, ...more });
    const all = ["C", "U", "D", "X"];
    expect(of(RESTART)).toEqual([undefined, []]);
    for (const wrong of ["X", [], ["Z"], ["X", "Z"], null, 5, { by: "action" }])
      expect(write(wrong)).toEqual([undefined, ["code.toolRights"]]);
    expect(write(["R"])).toEqual([undefined, ["code.toolRightsOnlyRead"]]);
    expect(of({ ...LIST, rights: ["U"] })).toEqual([undefined, ["code.toolRightsRead"]]);
    const by = (values: object, name = "action") => ({ by: name, values });
    expect(write(by({ rename: ["U"] }))).toEqual([
      by({ rename: ["U"], remove: all }),
      ["code.toolRightsValue"],
    ]);
    expect(write(by({ rename: ["U"], remove: ["D"], wipe: ["X"] }))).toEqual([
      by({ rename: ["U"], remove: ["D"] }),
      ["code.toolRightsUnknown"],
    ]);
    for (const name of ["name", "other", "constructor"])
      expect(write(by({}, name))).toEqual([undefined, ["code.toolRightsBy"]]);
    expect(write(by({}), { input: { ...input, required: [] } })[1]).toEqual(["code.toolRightsBy"]);
  });

  it("asks again when a write tool turns into a read tool (#481)", () => {
    const code = (tool: object) => readCode({ module: "code/main.wasm", tools: [tool] }, app).code!;
    const { input: _, ...rest } = RESTART;
    expect(needsConfirmation(code(RESTART), code({ ...rest, kind: "read" }))).toBe(true);
  });

  it("counts tools as something to do, lists them in the preview and asks again for a new write tool", () => {
    const base = { module: "code/main.wasm" };
    const only = readCode({ ...base, tools: [LIST] }, app);
    expect(only.problems).toEqual([]);
    const both = readCode({ ...base, tools: [LIST, RESTART] }, app).code!;
    const t = (key: string, v?: Record<string, string | number>) =>
      `${key} ${v?.tool ?? ""}`.trim();
    const points = rightsPoints(both, app, t, only.code);
    expect(points.map((p) => [p.text, p.new])).toEqual([
      ["code.point.toolRead List containers", false],
      ["code.point.toolWrite Restart a container", true],
    ]);
    expect(points.map((p) => [p.tool, p.name, p.nameDe])).toEqual([
      ["read", LIST.title, LIST.de.title],
      ["write", RESTART.title, RESTART.de.title],
    ]);
    expect(needsConfirmation(only.code, both)).toBe(true);
    expect(needsConfirmation(both, both)).toBe(false);
    expect(needsConfirmation(both, only.code)).toBe(false);
  });

  it("reads a tool's answer as JSON with text and data, else as text", () => {
    expect(toolAnswer('{"text":"2 containers","data":{"count":2}}')).toEqual({
      text: "2 containers",
      data: { count: 2 },
    });
    expect(toolAnswer("plain")).toEqual({ text: "plain" });
    // A package says the tool could not do its job (#399).
    expect(toolAnswer('{"text":"Refused.","data":null,"failed":true}')).toEqual({
      text: "Refused.",
      failed: true,
    });
    expect(toolAnswer('{"text":"Fine.","failed":"yes"}')).toEqual({ text: "Fine." });
    expect(toolAnswer('{"other":1}')).toEqual({ text: '{"other":1}' });
  });
});

/** A module whose action answers with its own input, so the test sees what the app sent. */
const echoAction = () =>
  buildModule({
    imports: [memoryImport(), { module: "basis", name: "result", kind: "func", type: I(2) }],
    funcs: [
      { type: I(1), body: op.i32(1024), export: "buffer" },
      {
        type: I(2),
        body: [...op.get(0), ...op.get(1), ...op.call(0), ...op.drop, ...op.i32(0)],
        export: "action",
      },
      // Every module exports event (ABI 1), even one that only answers tools.
      { type: I(2), body: op.i32(0), export: "event" },
    ],
  });

const docker = (tools = [LIST, RESTART]): RunnablePackage => ({
  id: "docker",
  name: "Docker",
  version: "1.0.0",
  module: echoAction(),
  code: readCode({ module: "code/main.wasm", tools }, app).code!,
});

function setup() {
  const accounts: ServiceAccounts = {
    ensure: async (p) => ({ id: `svc-${p.id}` }),
    remove: async () => {},
    paused: async () => false,
    call: async () => ({ status: 200, body: new Uint8Array() }),
  };
  const runner = new PackageRunner({
    app,
    accounts,
    store: memoryStore(),
    logger: memoryLogger(),
    limits: { seconds: 5 },
  });
  runner.useSettings(async () => ({ address: "http://socket-proxy:2375" }));
  return runner;
}

describe("tools of loaded packages", () => {
  it("offers the tools under the package's name and calls them as the action tool", async () => {
    const runner = setup();
    const seen: string[][] = [];
    runner.onTools((list) => seen.push(list.map((t) => t.name)));
    await runner.load([docker()]);
    expect(seen.at(-1)).toEqual(["docker.containers.list", "docker.containers.restart"]);
    const [list, restart] = runner.tools() as [PackageToolHandle, PackageToolHandle];
    expect(list.title).toEqual({ en: "List containers", de: "Container auflisten" });
    expect(list.preview).toBeUndefined();

    const answer = JSON.parse((await list.run({})).text) as Record<string, unknown>;
    expect(answer).toMatchObject({
      action: "tool",
      tool: "containers.list",
      input: {},
      preview: false,
      settings: { address: "http://socket-proxy:2375" },
    });
    const preview = JSON.parse(await restart.preview!({ name: "web" })) as Record<string, unknown>;
    expect(preview).toMatchObject({
      tool: "containers.restart",
      input: { name: "web" },
      preview: true,
    });
    expect(runner.states()[0]!.calls).toBe(2);
  });

  it("keeps a tool list in step and leaves the app's own tools alone", async () => {
    const runner = setup();
    const target = new Map<string, unknown>([["app.own", {}]]);
    runner.onTools(
      toolSync({
        add: (t: { name: string }) => target.set(t.name, t),
        remove: (name) => target.delete(name),
      }),
    );
    await runner.load([docker()]);
    expect([...target.keys()]).toEqual([
      "app.own",
      "docker.containers.list",
      "docker.containers.restart",
    ]);
    await runner.load([docker([LIST])]);
    // Same version: the code stays loaded, but the manifest of the new load counts.
    expect([...target.keys()]).toEqual(["app.own", "docker.containers.list"]);
    await runner.unload("docker");
    expect([...target.keys()]).toEqual(["app.own"]);
  });

  it("throws ToolFailed when the package is gone", async () => {
    const runner = setup();
    await runner.load([docker()]);
    const [list] = runner.tools();
    await runner.unload("docker");
    await expect(list!.run({})).rejects.toThrow(ToolFailed);
  });
});

/** Several instances of one package (ADR 0004): a made-up wallbox package with two instances. */
describe("tools of a package with several instances", () => {
  const SETTINGS = [{ key: "address", name: "Address", type: "address" }];
  const wallbox = (instances: RunnablePackage["instances"]): RunnablePackage => ({
    id: "wallbox",
    name: "Wallbox",
    version: "1.0.0",
    module: echoAction(),
    code: readCode(
      { module: "code/main.wasm", tools: [LIST], settings: SETTINGS, instances: "many" },
      app,
    ).code!,
    ...(instances ? { instances } : {}),
  });
  const TWO = [
    { id: "garage", name: "Garage", confirmed: ["http://192.0.2.21"] },
    { id: "carport", name: "Carport", confirmed: ["http://192.0.2.22"] },
  ];

  function withInstances() {
    const runner = setup();
    const asked: Array<string | undefined> = [];
    runner.useSettings(async (_id, instance) => {
      asked.push(instance);
      return { address: instance === "carport" ? "http://192.0.2.22" : "http://192.0.2.21" };
    });
    return { runner, asked };
  }

  it("reads instances: many only with settings", () => {
    const keys = (x: unknown) => readCode(x, app).problems.map((p) => p.key);
    expect(keys({ module: "code/main.wasm", tools: [LIST], instances: "many" })).toEqual([
      "instances.noSettings",
    ]);
    expect(
      keys({ module: "code/main.wasm", tools: [LIST], settings: SETTINGS, instances: "some" }),
    ).toEqual(["instances.kind"]);
    expect(wallbox(undefined).code.instances).toBe("many");
  });

  it("adds instance to the input schema and names the instances", async () => {
    const { runner } = withInstances();
    await runner.load([wallbox(TWO)]);
    const [tool] = runner.tools();
    expect(tool!.name).toBe("wallbox.containers.list");
    expect(tool!.instances).toEqual([
      { id: "garage", name: "Garage" },
      { id: "carport", name: "Carport" },
    ]);
    expect(tool!.inputSchema).toMatchObject({
      properties: { instance: { type: "string", enum: ["garage", "carport"] } },
      required: ["instance"],
    });
  });

  it("calls the named instance with its settings and without instance in the input", async () => {
    const { runner, asked } = withInstances();
    await runner.load([wallbox(TWO)]);
    const [tool] = runner.tools();
    const answer = JSON.parse((await tool!.run({ instance: "carport" })).text) as Record<
      string,
      unknown
    >;
    expect(answer).toMatchObject({
      input: {},
      settings: { address: "http://192.0.2.22" },
      instance: { id: "carport", name: "Carport" },
    });
    expect(asked).toEqual(["carport"]);
    expect(runner.states()[0]!.history.at(-1)).toMatchObject({ kind: "call", instance: "carport" });
  });

  it("refuses a missing or unknown instance when there are several", async () => {
    const { runner } = withInstances();
    await runner.load([wallbox(TWO)]);
    const [tool] = runner.tools();
    await expect(tool!.run({})).rejects.toThrow(/instance missing/);
    await expect(tool!.run({ instance: "attic" })).rejects.toThrow(/no instance attic/);
  });

  it("tests a connection with the first read tool without input, logged as a call", async () => {
    const { runner, asked } = withInstances();
    await runner.load([wallbox(TWO)]);
    const r = await runner.checkConnection("wallbox", "carport");
    expect(r).toMatchObject({ ok: true, tool: "containers.list", input: { instance: "carport" } });
    // What came back is shown too: the tool's text, not only that it answered.
    expect(r.answer).toContain("http://192.0.2.22");
    expect(asked).toEqual(["carport"]);
    expect(runner.states()[0]!.history.at(-1)).toMatchObject({ kind: "call", instance: "carport" });
    expect(await runner.checkConnection("wallbox", "attic")).toMatchObject({
      ok: false,
      tool: "containers.list",
      error: "no instance attic",
    });
  });

  it("tests red when the tool answers that it failed (#399)", async () => {
    const said =
      '{"text":"Not a valid question: targets not valid.\\nName fewer addresses.","data":null,"failed":true}';
    const answers = buildModule({
      imports: [memoryImport(), { module: "basis", name: "result", kind: "func", type: I(2) }],
      funcs: [
        { type: I(1), body: op.i32(4096), export: "buffer" },
        {
          type: I(2),
          body: [...op.i32(1024), ...op.i32(said.length), ...op.call(0), ...op.drop, ...op.i32(0)],
          export: "action",
        },
        { type: I(2), body: op.i32(0), export: "event" },
      ],
      data: [{ at: 1024, bytes: [...new TextEncoder().encode(said)] }],
    });
    const runner = setup();
    await runner.load([
      {
        id: "scan",
        name: "Scan",
        version: "1.0.0",
        module: answers,
        code: readCode({ module: "code/main.wasm", tools: [LIST, RESTART] }, app).code!,
      },
    ]);
    // A preview that failed is no preview: nobody has to be asked.
    await expect(runner.tools()[1]!.preview!({ name: "web" })).rejects.toMatchObject({
      name: "PreviewRefused",
      text: "Not a valid question: targets not valid.\nName fewer addresses.",
    });
    const r = await runner.checkConnection("scan");
    expect(r).toMatchObject({
      ok: false,
      tool: "containers.list",
      error: "Not a valid question: targets not valid.",
      answer: "Not a valid question: targets not valid.\nName fewer addresses.",
    });
    // The assistant still reads why, marked as failed.
    expect(await runner.tools()[0]!.run({})).toEqual({
      text: "Not a valid question: targets not valid.\nName fewer addresses.",
      failed: true,
    });
    // The history says so too (#657): without an input it is the connection, else only that it was not done.
    await runner.tools()[0]!.run({ query: "secret words" });
    const calls = runner.states()[0]!.history.filter((h) => h.kind === "call");
    expect(calls.at(-2)).toMatchObject({
      ok: false,
      error: "Not a valid question: targets not valid.",
    });
    expect(calls.at(-1)).toMatchObject({ ok: true, refused: true });
    expect(calls.at(-1)).not.toHaveProperty("error");
  });

  it("says when a package has no tool to test the connection with", async () => {
    const runner = setup();
    await runner.load([
      {
        id: "writer",
        name: "Writer",
        version: "1.0.0",
        module: echoAction(),
        code: readCode({ module: "code/main.wasm", tools: [RESTART] }, app).code!,
      },
    ]);
    expect(await runner.checkConnection("writer")).toEqual({
      ok: false,
      ms: 0,
      tool: null,
      error: "no tool to test with",
    });
  });

  it("offers no tools and calls nothing without a connection (#657)", async () => {
    const { runner } = withInstances();
    await runner.load([wallbox([])]);
    expect(runner.tools()).toEqual([]);
    expect(await runner.checkConnection("wallbox")).toMatchObject({ ok: false });
    expect(runner.states()[0]!.history.filter((h) => h.kind === "call")).toEqual([]);
  });

  it("takes the only instance when there is one, without requiring the parameter", async () => {
    const { runner } = withInstances();
    await runner.load([wallbox([TWO[0]!])]);
    const [tool] = runner.tools();
    expect(tool!.inputSchema?.required).toBeUndefined();
    const answer = JSON.parse((await tool!.run({})).text) as Record<string, unknown>;
    expect(answer).toMatchObject({ instance: { id: "garage" } });
  });

  it("offers no tool of a disabled instance, calls none and sends it no events (#653)", async () => {
    const { runner, asked } = withInstances();
    const listed: number[] = [];
    runner.onTools((list) => listed.push(list.length));
    await runner.load([wallbox([TWO[0]!, { ...TWO[1]!, disabled: true }])]);
    const [tool] = runner.tools();
    expect(tool!.instances).toEqual([{ id: "garage", name: "Garage" }]);
    // One left: nobody has to name it.
    expect(tool!.inputSchema?.required).toBeUndefined();
    const answer = JSON.parse((await tool!.run({})).text) as Record<string, unknown>;
    expect(answer).toMatchObject({ instance: { id: "garage" } });
    await expect(tool!.run({ instance: "carport" })).rejects.toThrow(/carport .*is disabled/);
    expect(asked).toEqual(["garage"]);
    // All disabled: no tools. Enabled again: as before.
    await runner.load([wallbox(TWO.map((i) => ({ ...i, disabled: true })))]);
    expect(runner.tools()).toEqual([]);
    await runner.load([wallbox(TWO)]);
    expect(runner.tools()[0]!.instances).toHaveLength(2);
    expect(listed).toEqual([1, 0, 1]);
  });

  it("offers nothing while the only connection of a package is disabled (#653)", async () => {
    const runner = setup();
    await runner.load([{ ...docker(), disabled: true }]);
    expect(runner.tools()).toEqual([]);
    await runner.load([docker()]);
    expect(runner.tools()).toHaveLength(2);
  });
});

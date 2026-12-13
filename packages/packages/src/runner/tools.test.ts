import { describe, expect, it } from "vitest";
import { memoryLogger, memoryStore } from "../memory.js";
import type { ServiceAccounts } from "../ports.js";
import { needsConfirmation, readCode, rightsPoints } from "./code.js";
import { PackageRunner, type PackageToolHandle, type RunnablePackage } from "./manager.js";
import { readTools, toolAnswer, ToolFailed, toolSync } from "./tools.js";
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

  it("refuses names, texts, kinds, inputs and a confirmation input that do not fit", () => {
    expect(read([{ ...LIST, name: "Other.Package" }]).problems).toEqual(["code.toolName"]);
    expect(read([{ ...LIST, name: "a.b.c.d" }]).problems).toEqual(["code.toolName"]);
    expect(read([LIST, LIST]).problems).toEqual(["code.toolTwice"]);
    expect(read([{ ...LIST, de: {} }]).problems).toEqual(["code.toolTexts"]);
    expect(read([{ ...LIST, kind: "admin" }]).problems).toEqual(["code.toolKind"]);
    expect(read([{ ...LIST, level: "all" }]).problems).toEqual(["code.toolLevel"]);
    expect(read([{ ...LIST, input: { type: "array" } }]).problems).toEqual(["code.toolInput"]);
    expect(
      read([{ ...RESTART, input: { type: "object", properties: { confirmation: {} } } }]).problems,
    ).toEqual(["code.toolConfirmation"]);
    expect(read("nope").problems).toEqual(["code.listExpected"]);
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

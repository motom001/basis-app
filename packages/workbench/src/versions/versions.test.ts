// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  baseImageCycle,
  checkApp,
  checkCycle,
  checkForUpdates,
  checkNpm,
  type FetchJson,
} from "./check.js";
import { DEMO_COMPONENTS, DEMO_COMPONENTS_BEFORE, DEMO_VERSIONS } from "./demo.js";
import { createVersionsServer, readRuntime } from "./server.js";
import {
  checkLicences,
  compareComponents,
  componentGraph,
  compareVersions,
  componentsFromCsv,
  componentsToCsv,
  shortVersion,
  summarise,
  supportSummary,
  type Comparison,
  type VersionsAnswer,
} from "./versions.js";

const answers =
  (map: Record<string, unknown>): FetchJson =>
  async (url) => {
    if (!(url in map)) throw new Error(`503 for ${url}`);
    return map[url];
  };

describe("versions", () => {
  it("shortens only a long commit behind the version", () => {
    expect(shortVersion("0.0.1+0123456789abcdef0123456789abcdef01234567")).toBe("0.0.1+0123456");
    expect(shortVersion("1.2.0-beta.1")).toBe("1.2.0-beta.1");
  });

  it("compares versions with a v, a build mark and different lengths", () => {
    expect(compareVersions("v1.10.0", "1.9.9")).toBeGreaterThan(0);
    expect(compareVersions("1.2", "1.2.0")).toBe(0);
    expect(compareVersions("0.42.0+abc1234", "0.42.0")).toBe(0);
    expect(compareVersions("2.0.0", "10.0.0")).toBeLessThan(0);
  });

  it("puts licence changes first and lists new, removed and updated components", () => {
    const changes = compareComponents(DEMO_COMPONENTS_BEFORE, DEMO_COMPONENTS);
    expect(changes.licence).toEqual([
      { name: "demo-mail", kind: "npm", before: "MIT", after: "MIT-0" },
    ]);
    expect(changes.added.map((c) => c.name)).toEqual(["demo-charts", "demo-legacy"]);
    expect(changes.removed.map((c) => c.name)).toEqual(["demo-colours"]);
    expect(changes.updated).toEqual([
      { name: "demo-router", kind: "npm", before: "2.3.0", after: "2.4.1" },
    ]);
    const summary = summarise(DEMO_COMPONENTS, {
      version: "0.41.0",
      components: DEMO_COMPONENTS_BEFORE,
    });
    expect(summary.count).toBe(13);
    expect(summary.parts.map((p) => [p.part, p.count, p.licences[0]])).toEqual([
      ["app", 8, { licence: "Apache-2.0", count: 2 }],
      ["system", 5, { licence: "MIT", count: 3 }],
    ]);
    expect(summary.previous).toBe("0.41.0");
    expect(summarise(DEMO_COMPONENTS).changes).toBeNull();
  });

  it("writes and reads the CSV, with quotes and no formulas", () => {
    const list = [
      ...DEMO_COMPONENTS,
      { kind: "npm", name: "=cmd", version: "1", licence: 'A, "B"' },
    ];
    const csv = componentsToCsv(list);
    expect(csv.split("\n")[0]).toBe(
      "kind,name,version,licence,level,source,origin,commit,required-by",
    );
    expect(csv).toContain("'=cmd");
    expect(componentsFromCsv(csv)).toEqual(list);
  });

  it("reads the list of an older build, without what needs what", () => {
    const old = componentsFromCsv("kind,name,version,licence,level,source\nnpm,a,1,MIT,1,");
    expect(old).toEqual([{ kind: "npm", name: "a", version: "1", licence: "MIT", level: 1 }]);
    expect(componentGraph(old).waysTo("npm:a@1")).toEqual([]);
  });

  it("finds the shortest way through each component that needs one", () => {
    const graph = componentGraph(DEMO_COMPONENTS);
    expect(graph.waysTo("npm:demo-legacy@0.1.0")).toEqual([
      ["app", "npm:demo-router@2.4.1", "npm:demo-legacy@0.1.0"],
      ["app", "npm:demo-charts@0.8.0", "npm:demo-shapes@3.10.0", "npm:demo-legacy@0.1.0"],
    ]);
    expect(graph.waysTo("runtime:node@22.21.0")).toEqual([["image", "runtime:node@22.21.0"]]);
    expect(graph.broughtBy("npm:demo-router@2.4.1")).toEqual([
      "npm:demo-legacy@0.1.0",
      "bundled:demo-uri@3.1.0",
    ]);
  });

  it("does not run in circles, and names the parent when no way leads to it", () => {
    const part = (name: string, requiredBy?: string[]) => ({
      kind: "npm",
      name,
      version: "1",
      licence: "MIT",
      ...(requiredBy ? { requiredBy } : {}),
    });
    const graph = componentGraph([
      part("a", ["app", "npm:b@1"]),
      part("b", ["npm:a@1"]),
      part("lost"),
      part("child", ["npm:lost@1"]),
    ]);
    expect(graph.waysTo("npm:a@1")).toEqual([["app", "npm:a@1"]]);
    expect(graph.waysTo("npm:b@1")).toEqual([["app", "npm:a@1", "npm:b@1"]]);
    expect(graph.waysTo("npm:child@1")).toEqual([["npm:lost@1", "npm:child@1"]]);
  });

  it("checks licences against the policy, with OR, AND, standalone kinds and exceptions", () => {
    const policy = {
      allowed: ["MIT", "ISC", "BSD-3-Clause", "Apache-2.0", "MIT-0"],
      standalone: ["GPL-2.0-only"],
      blocked: ["AGPL-3.0-or-later"],
      standaloneKinds: ["apk"],
      exceptions: { "demo-dual": { licence: "MIT", reason: "dual licence, MIT chosen" } },
    };
    const problems = checkLicences(
      [
        ...DEMO_COMPONENTS,
        { kind: "npm", name: "demo-gpl", version: "1", licence: "GPL-2.0-only" },
        { kind: "npm", name: "demo-agpl", version: "1", licence: "AGPL-3.0-or-later" },
        { kind: "npm", name: "demo-or", version: "1", licence: "(AGPL-3.0-or-later OR MIT)" },
        { kind: "npm", name: "demo-and", version: "1", licence: "MIT AND WTFPL" },
        { kind: "npm", name: "demo-dual", version: "1", licence: "GPL-3.0-only OR Commercial" },
      ],
      policy,
    );
    expect(problems.map((p) => [p.name, p.problem])).toEqual([
      ["demo-legacy", "none"],
      ["demo-gpl", "not-standalone"],
      ["demo-agpl", "blocked"],
      ["demo-and", "unknown"],
    ]);
  });

  it("gives a summary for support with versions only", () => {
    const text = supportSummary(DEMO_VERSIONS);
    expect(text).toContain("**Demo House** 0.42.0 (0a1b2c3)");
    expect(text).toContain("image amd64: `sha256:1111");
    expect(text).toContain("packages: demo.weather 1.3.0, demo.rooms-de 0.9.2");
    expect(text).not.toMatch(/password|token|secret/iu);
  });
});

describe("check for newer versions", () => {
  const releases = {
    "https://api.github.com/repos/demo/demo-house/releases/latest": {
      tag_name: "v0.44.0",
      html_url: "https://github.com/demo/demo-house/releases/tag/v0.44.0",
    },
    "https://api.github.com/repos/demo/demo-house/releases?per_page=100": [
      { tag_name: "v0.45.0", prerelease: true },
      { tag_name: "v0.44.0" },
      { tag_name: "v0.43.0" },
      { tag_name: "v0.42.0" },
    ],
  };
  const eol = {
    "https://endoflife.date/api/nodejs.json": [
      { cycle: "24", latest: "24.11.0", eol: "2028-04-30", lts: "2025-10-28" },
      { cycle: "22", latest: "22.21.1", eol: "2027-04-30", lts: "2024-10-29" },
      { cycle: "18", latest: "18.20.8", eol: "2025-04-30", lts: "2022-10-25" },
    ],
  };

  it("finds a newer release and counts the ones in between", async () => {
    const result = await checkApp(answers(releases), DEMO_VERSIONS.build);
    expect(result).toMatchObject({
      status: "newer",
      latest: "0.44.0",
      installed: "0.42.0 (0a1b2c3)",
      group: "self",
    });
    expect(result.note).toEqual({
      key: "workbench.versions.note.releases-between",
      values: { count: 2, version: "0.44.0" },
    });
    expect(
      (await checkApp(answers(releases), { ...DEMO_VERSIONS.build, version: "0.45.0+abc" })).status,
    ).toBe("current");
    expect((await checkApp(answers({}), { name: "x", version: "1" })).note?.key).toBe(
      "workbench.versions.note.no-repository",
    );
  });

  it("knows supported, newer and ended runtimes from endoflife.date", async () => {
    const now = new Date("2026-12-12T00:00:00Z");
    const get = answers(eol);
    expect(await checkCycle(get, "nodejs", "Node.js", "22.21.0", "app", now)).toMatchObject({
      status: "newer",
      latest: "22.21.1",
      note: { key: "workbench.versions.note.newest-cycle", values: { cycle: "24" } },
    });
    expect((await checkCycle(get, "nodejs", "Node.js", "18.20.8", "app", now)).status).toBe(
      "outdated",
    );
    expect((await checkCycle(get, "nodejs", "Node.js", "99.0.0", "app", now)).note?.key).toBe(
      "workbench.versions.note.not-listed",
    );
    expect((await checkCycle(answers({}), "nodejs", "Node.js", "22.0.0", "app", now)).status).toBe(
      "unknown",
    );
  });

  it("asks npm per library and finds the base image's product", async () => {
    const get = answers({ "https://registry.npmjs.org/demo-router/latest": { version: "2.5.0" } });
    expect((await checkNpm(get, "demo-router", "2.4.1")).status).toBe("newer");
    expect((await checkNpm(get, "demo-mail", "1.0.0")).note?.key).toBe(
      "workbench.versions.note.failed",
    );
    expect(baseImageCycle("Alpine Linux v3.22")).toEqual({
      product: "alpine-linux",
      version: "3.22",
    });
    expect(baseImageCycle("Debian GNU/Linux 13 (trixie)")).toEqual({
      product: "debian",
      version: "13",
    });
    expect(baseImageCycle(null)).toBeNull();
  });

  it("checks every line on its own, so one failure never stops the rest", async () => {
    const list = await checkForUpdates(
      answers({ ...releases, ...eol }),
      DEMO_VERSIONS.build,
      DEMO_VERSIONS.runtime,
      DEMO_VERSIONS.libraries,
    );
    expect(list.map((c) => [c.component, c.status])).toEqual([
      ["app", "newer"],
      ["nodejs", "newer"],
      ["alpine-linux", "unknown"],
      ["demo-router", "unknown"],
      ["demo-mail", "unknown"],
    ]);
  });
});

describe("versions on the server", () => {
  const server = createVersionsServer({
    build: DEMO_VERSIONS.build,
    libraries: DEMO_VERSIONS.libraries,
    packages: async () => DEMO_VERSIONS.packages,
    components: async () => ({
      current: DEMO_COMPONENTS,
      previous: { version: "0.41.0", components: DEMO_COMPONENTS_BEFORE },
    }),
    runtime: () => DEMO_VERSIONS.runtime,
    fetchJson: answers({}),
  });
  const request = (method: string, path: string) =>
    new Request(`http://demo.invalid${path}`, { method });

  it("answers versions, the check on POST only, and the CSV", async () => {
    expect(server.rules).toEqual([["*", "/api/workbench/versions*", ["versions"]]]);
    const body = (await (
      await server.handle(request("GET", "/api/workbench/versions"))
    )?.json()) as VersionsAnswer;
    expect(body.components?.changes?.licence).toHaveLength(1);
    expect(body.packages).toHaveLength(2);
    expect((await server.handle(request("GET", "/api/workbench/versions/check")))?.status).toBe(
      405,
    );
    const check = (await (
      await server.handle(request("POST", "/api/workbench/versions/check"))
    )?.json()) as Comparison[];
    expect(check[0]?.component).toBe("app");
    const list = await server.handle(request("GET", "/api/workbench/versions/components"));
    expect(await list?.json()).toEqual(DEMO_COMPONENTS);
    const csv = await server.handle(request("GET", "/api/workbench/versions/components.csv"));
    expect(csv?.headers.get("content-disposition")).toBe(
      'attachment; filename="demo-house-0.42.0-components.csv"',
    );
    expect(componentsFromCsv(await csv!.text())).toEqual(DEMO_COMPONENTS);
    expect(await server.handle(request("GET", "/api/workbench/other"))).toBeNull();
  });

  it("says when the build has no component list", async () => {
    const bare = createVersionsServer({
      build: { name: "x", version: "1" },
      runtime: () => DEMO_VERSIONS.runtime,
    });
    const body = (await (
      await bare.handle(request("GET", "/api/workbench/versions"))
    )?.json()) as VersionsAnswer;
    expect(body.components).toBeNull();
    expect(
      (await bare.handle(request("GET", "/api/workbench/versions/components.csv")))?.status,
    ).toBe(404);
  });

  it("reads the runtime from what the process sees", () => {
    const runtime = readRuntime((path) =>
      path === "/etc/os-release"
        ? 'NAME="Alpine Linux"\nPRETTY_NAME="Alpine Linux v3.22"\n'
        : path === "/.dockerenv"
          ? ""
          : null,
    );
    expect(runtime.baseImage).toBe("Alpine Linux v3.22");
    expect(runtime.container).toBe(true);
    expect(runtime.node).toBe(process.version);
  });
});

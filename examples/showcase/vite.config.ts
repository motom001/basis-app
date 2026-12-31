/**
 * The showcase as a static site (#166): built from the sources of the packages, so no package needs
 * a build first. `BASE` is the path the site is served under, e.g. "/basis-app/showcase/" on GitHub Pages.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { licenceNotices } from "../../packages/licenses/src/vite.ts";
import { defineConfig } from "vitest/config";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const version = (name: string) =>
  JSON.parse(readFileSync(at(`../../node_modules/${name}/package.json`), "utf8")) as {
    version: string;
    license?: string;
    dependencies?: Record<string, string>;
  };

// The components of this build, for "Versions" (the same list an app keeps as CSV in its image).
const direct = [
  "@basis-app/ui",
  "@basis-app/rules",
  "@basis-app/workbench",
  "@basis-app/packages",
  "react",
  "react-dom",
];
const inside = [...direct, "yaml", "scheduler"].map((name) => ({ name, ...version(name) }));
const components = [
  { kind: "app", name: "@basis-app/showcase", version: "0.0.0", licence: "Apache-2.0", level: 0 },
  ...inside.map(({ name, version: installed, license }) => ({
    kind: "npm",
    name,
    version: installed,
    licence: license ?? "",
    level: direct.includes(name) ? 1 : 2,
    requiredBy: [
      ...(direct.includes(name) ? ["app"] : []),
      ...inside
        .filter((other) => other.dependencies?.[name])
        .map((other) => `npm:${other.name}@${other.version}`),
    ],
  })),
];

export default defineConfig({
  base: process.env.BASE ?? "/",
  plugins: [licenceNotices({ app: "The basis-app showcase" })],
  define: {
    // The log asks for its process id (one process here: the tab).
    "process.pid": "1",
    __SHOWCASE_BUILD__: JSON.stringify({
      version: version("@basis-app/workbench").version,
      built: new Date().toISOString(),
      commit: process.env.GITHUB_SHA ?? null,
      components,
    }),
  },
  resolve: {
    alias: [
      { find: /^@basis-app\/ui$/u, replacement: at("../../packages/ui/src/index.ts") },
      { find: /^@basis-app\/rules$/u, replacement: at("../../packages/rules/src/index.ts") },
      {
        find: /^@basis-app\/workbench$/u,
        replacement: at("../../packages/workbench/src/index.ts"),
      },
      {
        find: /^@basis-app\/workbench\/server$/u,
        replacement: at("../../packages/workbench/src/server.ts"),
      },
      {
        find: /^@basis-app\/workbench\/demo$/u,
        replacement: at("../../packages/workbench/src/demo.ts"),
      },
      { find: /^@basis-app\/packages$/u, replacement: at("../../packages/packages/src/index.ts") },
      {
        find: /^@basis-app\/packages\/ranges$/u,
        replacement: at("../../packages/packages/src/runner/ranges.ts"),
      },
      {
        find: /^@basis-app\/packages\/registry$/u,
        replacement: at("../../packages/packages/src/registry/index.ts"),
      },
      // The server parts run in the browser; their few Node.js imports get stand-ins.
      { find: /^node:.*$/u, replacement: at("src/browser/node.ts") },
    ],
  },
  build: { outDir: "dist", chunkSizeWarningLimit: 2000 },
  test: {
    name: "showcase",
    globals: true,
    environment: "jsdom",
    include: ["src/**/*.test.ts?(x)"],
  },
});

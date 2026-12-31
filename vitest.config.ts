import { fileURLToPath } from "node:url";
import { project } from "@basis-app/tooling/vitest";
import { defineConfig } from "vitest/config";

const source = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  test: {
    projects: [
      project("ui", {
        test: { environment: "jsdom", include: ["packages/ui/src/**/*.test.ts?(x)"] },
      }),
      project("rules", { test: { include: ["packages/rules/src/**/*.test.ts"] } }),
      project("licenses", { test: { include: ["packages/licenses/src/**/*.test.ts"] } }),
      project("postgres", {
        test: {
          include: ["packages/postgres/src/**/*.test.ts"],
          globalSetup: ["packages/postgres/test/server.ts"],
        },
      }),
      project("server", {
        resolve: { alias: { "@basis-app/rules": source("packages/rules/src/index.ts") } },
        test: { include: ["packages/server/src/**/*.test.ts"] },
      }),
      project("create", { test: { include: ["packages/create/src/**/*.test.ts"] } }),
      project("packages", { test: { include: ["packages/packages/src/**/*.test.ts"] } }),
      // The Workbench tests against the sources of @basis-app/ui, so no build is needed first.
      project("workbench", {
        resolve: {
          alias: {
            "@basis-app/ui": source("packages/ui/src/index.ts"),
            "@basis-app/rules": source("packages/rules/src/index.ts"),
            "@basis-app/packages/registry": source("packages/packages/src/registry/index.ts"),
            "@basis-app/packages/ranges": source("packages/packages/src/runner/ranges.ts"),
          },
        },
        test: { environment: "jsdom", include: ["packages/workbench/src/**/*.test.ts?(x)"] },
      }),
      project("demo", {
        resolve: {
          alias: {
            "@basis-app/server": source("./packages/server/src/index.ts"),
            "@basis-app/rules": source("packages/rules/src/index.ts"),
          },
        },
        test: { include: ["examples/demo/src/**/*.test.ts"] },
      }),
      project("scripts", { test: { include: ["scripts/**/*.test.mjs"] } }),
      project("website", { test: { include: ["website/**/*.test.mjs"] } }),
      project("tooling", { test: { include: ["packages/tooling/test/**/*.test.mjs"] } }),
      // The showcase brings its own config: sources of the packages, stand-ins for node:*.
      "examples/showcase/vite.config.ts",
    ],
  },
});

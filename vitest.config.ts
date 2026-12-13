import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "ui",
          globals: true,
          environment: "jsdom",
          include: ["packages/ui/src/**/*.test.ts?(x)"],
        },
      },
      {
        test: {
          name: "rules",
          globals: true,
          environment: "node",
          include: ["packages/rules/src/**/*.test.ts"],
        },
      },
      {
        resolve: {
          alias: {
            "@basis-app/rules": fileURLToPath(
              new URL("packages/rules/src/index.ts", import.meta.url),
            ),
          },
        },
        test: {
          name: "server",
          globals: true,
          environment: "node",
          include: ["packages/server/src/**/*.test.ts"],
        },
      },
      {
        test: {
          name: "packages",
          globals: true,
          environment: "node",
          include: ["packages/packages/src/**/*.test.ts"],
        },
      },
      {
        // The Workbench tests against the sources of @basis-app/ui, so no build is needed first.
        resolve: {
          alias: {
            "@basis-app/ui": fileURLToPath(new URL("packages/ui/src/index.ts", import.meta.url)),
            "@basis-app/rules": fileURLToPath(
              new URL("packages/rules/src/index.ts", import.meta.url),
            ),
            "@basis-app/packages/registry": fileURLToPath(
              new URL("packages/packages/src/registry/index.ts", import.meta.url),
            ),
          },
        },
        test: {
          name: "workbench",
          globals: true,
          environment: "jsdom",
          include: ["packages/workbench/src/**/*.test.ts?(x)"],
        },
      },
      {
        resolve: {
          alias: {
            "@basis-app/server": fileURLToPath(
              new URL("./packages/server/src/index.ts", import.meta.url),
            ),
            "@basis-app/rules": fileURLToPath(
              new URL("packages/rules/src/index.ts", import.meta.url),
            ),
          },
        },
        test: {
          name: "demo",
          globals: true,
          environment: "node",
          include: ["examples/demo/src/**/*.test.ts"],
        },
      },
      {
        test: {
          name: "scripts",
          globals: true,
          environment: "node",
          include: ["scripts/**/*.test.mjs"],
        },
      },
      // The showcase brings its own config: sources of the packages, stand-ins for node:*.
      "examples/showcase/vite.config.ts",
    ],
  },
});

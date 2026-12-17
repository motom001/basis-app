// The family's Vitest settings. An app spreads them into its own config:
//
//   import { defineConfig } from "vitest/config";
//   import { project, testDefaults } from "@basis-app/tooling/vitest";
//   export default defineConfig({ test: { ...testDefaults, include: ["src/**/*.test.ts"] } });
//
// or, with several projects (as basis-app does):
//
//   export default defineConfig({
//     test: { projects: [project("server", { test: { include: ["server/**/*.test.ts"] } })] },
//   });

/** What every test of the family shares: `describe`, `it` and `expect` without imports, Node by default. */
export const testDefaults = Object.freeze({
  globals: true,
  environment: "node",
});

/**
 * One Vitest project with the family's defaults and the given name. Settings in `test` win over the
 * defaults; everything besides `test` (for example `resolve`) is passed on as it is.
 */
export function project(name, config = {}) {
  const { test = {}, ...rest } = config;
  return { ...rest, test: { ...testDefaults, name, ...test } };
}

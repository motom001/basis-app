import type { TestProjectInlineConfiguration } from "vitest/config";

/** What every test of the family shares: `describe`, `it` and `expect` without imports, Node by default. */
export declare const testDefaults: Readonly<{ globals: true; environment: "node" }>;

/**
 * One Vitest project with the family's defaults and the given name. Settings in `test` win over the
 * defaults; everything besides `test` (for example `resolve`) is passed on as it is.
 */
export declare function project(
  name: string,
  config?: TestProjectInlineConfiguration,
): TestProjectInlineConfiguration;

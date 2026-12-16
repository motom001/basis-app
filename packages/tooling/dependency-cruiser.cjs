// The family's base rules for dependency-cruiser (optional: switched on when an app grows).
// An app's .dependency-cruiser.cjs:
//
//   module.exports = {
//     extends: "@basis-app/tooling/dependency-cruiser",
//     forbidden: [
//       // the app's own layers, for example: only the folder's index.ts is its door
//     ],
//     options: { tsConfig: { fileName: "tsconfig.json" } },
//   };

/** @type {import("dependency-cruiser").IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "A cycle between modules makes both hard to change and to test on their own.",
      from: {},
      to: { circular: true },
    },
    {
      name: "not-to-unresolvable",
      severity: "error",
      comment: "An import that cannot be resolved fails at run time.",
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: "not-to-dev-dep",
      severity: "error",
      comment: "Code that ships must not need a package that is only installed for development.",
      from: { path: "^(src|packages/[^/]+/src)", pathNot: "\\.test\\.[cm]?[jt]sx?$" },
      to: { dependencyTypes: ["npm-dev"], dependencyTypesNot: ["type-only"] },
    },
    {
      name: "not-to-test",
      severity: "error",
      comment: "Code that ships must not import a test.",
      from: { pathNot: "\\.test\\.[cm]?[jt]sx?$" },
      to: { path: "\\.test\\.[cm]?[jt]sx?$" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "(^|/)(dist|coverage)/" },
  },
};

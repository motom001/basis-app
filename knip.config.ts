/**
 * Dead code and unused packages (#365), checked by the job "Knip" of node-ci.yml; locally `npm run knip`.
 * The entries are what others call: the exports of a package.json point to dist/, knip reads the sources.
 */
import base from "@basis-app/tooling/knip.json" with { type: "json" };

const tests = "src/**/*.test.{ts,tsx}";

export default {
  ...base,
  ignoreBinaries: [
    // Brought by the system: the tests make certificates with it.
    "openssl",
    // Alpine's package list, read only inside a container.
    "apk",
  ],
  ignoreIssues: {
    // Stands in for node:path as well, where the two names are two functions.
    "examples/showcase/src/browser/node.ts": ["duplicates"],
  },
  workspaces: {
    // The scripts are started by workflows and by hand.
    ".": {
      entry: [
        "scripts/*.mjs",
        "scripts/debian/package.mjs",
        "scripts/videos/{record,cut,feed,plan}.mjs",
        "scripts/videos/site/{build.mjs,site.js}",
        // The app the tool for Debian packages is tried with.
        "scripts/debian/example/server/main.mjs",
        "website/**/*.test.mjs",
        // Read by website/handbook/examples.mjs, which writes the entries that load them.
        "website/handbook/controls/*.tsx",
      ],
      project: ["scripts/**/*.{js,mjs}", "website/**/*.{mjs,ts,tsx}"],
      // Has a lock file of its own in scripts/videos, so that nobody else downloads it.
      ignoreDependencies: ["playwright"],
    },
    "packages/create": {
      entry: ["src/cli.ts", "src/logo/{index,cli}.ts", tests],
      project: ["src/**"],
      // The versions a new app gets, read from package.json by src/create.ts.
      ignoreDependencies: [".*"],
    },
    "packages/packages": {
      entry: [
        "src/index.ts",
        "src/registry/{index,cli}.ts",
        "src/runner/{ranges,addresses,public-suffix,worker}.ts",
        // Read as files and served as they are, never imported.
        "site/*.js",
        tests,
      ],
      project: ["src/**", "site/**/*.js"],
    },
    "packages/licenses": { entry: ["src/{index,vite,cli,image}.ts", tests], project: ["src/**"] },
    "packages/postgres": {
      entry: ["src/index.ts", tests],
      project: ["{src,test}/**"],
    },
    "packages/rules": { entry: ["src/index.ts", tests], project: ["src/**"] },
    "packages/server": {
      entry: [
        "src/index.ts",
        "src/backup/index.ts",
        "src/setup/index.ts",
        "src/sign-in/index.ts",
        tests,
      ],
      project: ["src/**"],
      // A test reads its tokens.css through createRequire, which knip does not see.
      ignoreDependencies: ["@basis-app/ui"],
    },
    "packages/tooling": {
      // start.mjs is read as text by website/layout.mjs, which writes it beside the manual.
      entry: ["*.{js,cjs,mjs}", "website/browser/start.mjs", "test/**/*.test.mjs"],
      project: ["**/*.{js,cjs,mjs}"],
      // Only named in a type comment; an app that uses the rules brings the tool itself.
      ignoreDependencies: ["dependency-cruiser"],
    },
    "packages/ui": {
      entry: ["src/index.ts", tests],
      project: ["src/**/*.{ts,tsx}"],
      // Optional peer: only an app that uses the React parts needs it.
      ignoreDependencies: ["react", "react-dom"],
    },
    "packages/workbench": {
      entry: ["src/{index,server,demo}.ts", "src/versions/components-cli.ts", tests],
      project: ["src/**/*.{ts,tsx}"],
      // Optional peer: only an app that uses the React parts needs it.
      ignoreDependencies: ["react"],
    },
    "examples/demo": { entry: ["src/main.ts", tests], project: ["src/**"] },
    "examples/showcase": {
      entry: [
        "src/main.tsx",
        "server/main.ts",
        // Loaded by scripts/videos/record.mjs.
        "videos/script.mjs",
        // The stand-in for node:*, set as an alias in vite.config.ts.
        "src/browser/node.ts",
        "**/*.test.{ts,tsx}",
      ],
      project: ["src/**/*.{ts,tsx}", "server/**"],
    },
  },
};

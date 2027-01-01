/**
 * Writes a new app (#355): the files of `template/` with the app's name, prefix and colour filled in, its
 * `package.json`, and a placeholder logo. Nothing is copied from another app; everything the apps share
 * comes from the packages, in the versions this starter was built and tested with.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { inkOn, isColour, logoFiles, onDark } from "./logo/index.js";

export interface NewApp {
  /** As people read it: "Demo pantry". */
  readonly name: string;
  /** Start of the app's settings in the environment: "PANTRY". */
  readonly prefix: string;
  /** "#rrggbb" */
  readonly colour: string;
  /** "owner/name" on GitHub. */
  readonly repository: string;
}

export const DEFAULT_COLOUR = "#2f6f4f";
export const NAME_MAX = 40;

/** The name for folder, package and repository: "Demo pantry" becomes "demo-pantry". */
export const idOf = (name: string) =>
  name
    .replaceAll("ß", "ss")
    .replace(/[äöü]/giu, (c) => `${c}e`)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "") || "new-app";

/** A prefix from the name: "Demo pantry" becomes "DEMO_PANTRY". */
export const prefixOf = (name: string) =>
  idOf(name).toUpperCase().replaceAll("-", "_").replace(/^\d/u, "APP_$&");

/**
 * What the app is called in the label `de.basis-app.id` of its image (docs/guides/container-labels.md): a lower
 * case letter, then lower case letters, digits and "_", 2 to 40 characters. "Demo pantry" becomes "demo_pantry".
 */
export const labelIdOf = (name: string) => {
  const id = idOf(name)
    .replaceAll("-", "_")
    .replace(/^\d/u, "app_$&")
    .slice(0, 40)
    .replace(/_$/u, "");
  return id.length < 2 ? `${id}_app` : id;
};

/** What is wrong with an answer, in words, or `null`. */
export const problems = {
  name: (name: string) =>
    /^[\p{L}\p{N}][\p{L}\p{M}\p{N} .'-]*$/u.test(name) && name.length <= NAME_MAX
      ? null
      : `A name has 1 to ${NAME_MAX} letters, digits, spaces, dots, dashes or apostrophes.`,
  prefix: (prefix: string) =>
    /^[A-Z][A-Z0-9_]{0,30}[A-Z0-9]$/u.test(prefix)
      ? null
      : "A prefix has 2 to 32 capital letters, digits or underscores, such as PANTRY.",
  colour: (colour: string) => (isColour(colour) ? null : "A colour looks like #2f6f4f."),
  repository: (repository: string) =>
    /^[\w-]+\/[\w.-]+$/u.test(repository) ? null : "A repository looks like owner/name.",
};

/** People who take support for their apps, and where; an app of anybody else starts without the link. */
const SPONSORS: Readonly<Record<string, string>> = {
  motom001: "https://github.com/sponsors/motom001",
};

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const TEMPLATE = join(ROOT, "template");

/** The packages of a new app; their versions stand in this package's own `devDependencies`. */
const RUNTIME = [
  "@basis-app/server",
  "@basis-app/ui",
  "@basis-app/workbench",
  "react",
  "react-dom",
];
const BUILD = [
  "@basis-app/licenses",
  "@basis-app/tooling",
  "@testing-library/react",
  "@types/node",
  "@types/react",
  "@types/react-dom",
  "jsdom",
  "oxlint",
  "prettier",
  "typescript",
  "vite",
  "vitest",
];

function packageJson(app: NewApp): string {
  const own = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
    devDependencies: Record<string, string>;
  };
  const versions = (names: readonly string[]) =>
    Object.fromEntries(
      names.map((name) => {
        const version = own.devDependencies[name];
        if (!version) throw new Error(`No version for ${name}`);
        return [name, version];
      }),
    );
  const content = {
    name: idOf(app.name),
    version: "0.1.0",
    private: true,
    description: app.name,
    license: "Apache-2.0",
    type: "module",
    repository: app.repository,
    // From this version on Node runs TypeScript as it is.
    engines: { node: ">=22.18" },
    scripts: {
      dev: "vite",
      build: "vite build",
      start: "node server/main.ts",
      test: "vitest run",
      typecheck: "tsc --noEmit",
      lint: "oxlint --deny-warnings",
      format: "prettier --write .",
      "format:check": "prettier --check .",
      check:
        "npm run format:check && npm run lint && npm run typecheck && npm test && npm run build",
    },
    dependencies: versions(RUNTIME),
    devDependencies: versions(BUILD),
  };
  return `${JSON.stringify(content, null, 2)}\n`;
}

const walk = (folder: string): string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });

/** Every file of the new app by its path, without writing anything. */
export function appFiles(app: NewApp): ReadonlyMap<string, string | Buffer> {
  for (const key of ["name", "prefix", "colour", "repository"] as const) {
    const problem = problems[key](app[key]);
    if (problem) throw new TypeError(problem);
  }
  const colour = app.colour.toLowerCase();
  // Names of images are lower case.
  const owner = (app.repository.split("/")[0] ?? "").toLowerCase();
  const sponsor = SPONSORS[owner] ?? "";
  const values: Record<string, string> = {
    ...app,
    id: labelIdOf(app.name),
    image: idOf(app.name),
    owner,
    sponsor,
    badgeEn:
      sponsor &&
      `\n[![Support the project](https://img.shields.io/badge/Support-GitHub_Sponsors-ea4aaa?logo=githubsponsors&logoColor=white)](${sponsor})`,
    badgeDe:
      sponsor &&
      `\n[![Projekt unterstützen](https://img.shields.io/badge/Unterst%C3%BCtzen-GitHub_Sponsors-ea4aaa?logo=githubsponsors&logoColor=white)](${sponsor})`,
    supportEn: sponsor && ` · [Support the project](${sponsor})`,
    supportDe: sponsor && ` · [Projekt unterstützen](${sponsor})`,
    colour,
    colourInk: inkOn(colour),
    colourDark: onDark(colour),
    colourDarkInk: inkOn(onDark(colour)),
  };
  const files = new Map<string, string | Buffer>([["package.json", packageJson(app)]]);
  for (const path of walk(TEMPLATE)) {
    // npm leaves out files such as .gitignore, so the template keeps them with "_" in front.
    const target = relative(TEMPLATE, path).replaceAll("\\", "/").replace(/^_/u, ".");
    const content = readFileSync(path, "utf8").replace(/\{\{(\w+)\}\}/gu, (all, key: string) => {
      const value = values[key];
      if (value === undefined) throw new Error(`${target}: ${all} is unknown`);
      return value;
    });
    files.set(target, content);
  }
  // The button "Sponsor" at the top of the repository.
  if (sponsor) files.set(".github/FUNDING.yml", `github: ${owner}\n`);
  for (const [path, content] of logoFiles(app)) files.set(`public/${path}`, content);
  return files;
}

/** Writes the app into a new or empty folder; an existing `.git` may be there. */
export function writeApp(folder: string, app: NewApp): void {
  const files = appFiles(app);
  if (existsSync(folder) && readdirSync(folder).some((name) => name !== ".git"))
    throw new Error(`The folder ${folder} is not empty.`);
  for (const [path, content] of files) {
    const target = join(folder, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
}

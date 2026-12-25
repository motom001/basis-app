#!/usr/bin/env node
/** `npm create @basis-app [folder]`: asks for name, prefix and colour, and writes a running app. */
import { spawnSync } from "node:child_process";
import { relative, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { DEFAULT_COLOUR, idOf, prefixOf, problems, writeApp } from "./create.js";

const USAGE = `Starts a new app on basis-app.

  npm create @basis-app -- [folder] [--name "Demo pantry"] [--prefix PANTRY] [--colour "#2f6f4f"]

folder        where to write the app; default: the name in lower case
--name        the app's name
--prefix      start of the app's settings in the environment, such as PANTRY_PORT
--colour      the app's one colour, for buttons, links and the placeholder logo
--repository  owner/name on GitHub; default OWNER/<name>, to be replaced later
--yes         take the defaults instead of asking (the name is needed)
--no-install  do not run "npm install"`;

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    allowNegative: true,
    options: {
      name: { type: "string" },
      prefix: { type: "string" },
      colour: { type: "string" },
      color: { type: "string" },
      repository: { type: "string" },
      yes: { type: "boolean", short: "y", default: false },
      install: { type: "boolean", default: true },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help) return console.log(USAGE);

  const ask = !values.yes && process.stdin.isTTY === true;
  const terminal = ask ? createInterface({ input: process.stdin, output: process.stdout }) : null;
  /** The value given on the command line, else the answer, else the default. */
  const get = async (
    key: keyof typeof problems,
    question: string,
    given: string | undefined,
    fallback: string,
  ): Promise<string> => {
    if (given !== undefined || !terminal) {
      const value = (given ?? fallback).trim();
      const problem = value ? problems[key](value) : `--${key} is missing.\n\n${USAGE}`;
      if (problem) throw new TypeError(problem);
      return value;
    }
    for (;;) {
      const hint = fallback ? ` (${fallback})` : "";
      const value = (await terminal.question(`${question}${hint}: `)).trim() || fallback;
      const problem = problems[key](value);
      if (!problem) return value;
      console.log(problem);
    }
  };

  try {
    const name = await get("name", "Name of the app", values.name, "");
    const prefix = await get("prefix", "Prefix of its settings", values.prefix, prefixOf(name));
    const colour = await get("colour", "Its colour", values.colour ?? values.color, DEFAULT_COLOUR);
    const repository = values.repository ?? `OWNER/${idOf(name)}`;
    const folder = resolve(positionals[0] ?? idOf(name));
    writeApp(folder, { name, prefix, colour, repository });
    console.log(`\n${name} is in ${folder}`);

    let installed = false;
    if (values.install) {
      console.log("Installing its packages …");
      const npm = process.platform === "win32" ? "npm.cmd" : "npm";
      const result = spawnSync(npm, ["install", "--no-audit", "--no-fund"], {
        cwd: folder,
        stdio: "inherit",
        shell: process.platform === "win32",
      });
      installed = result.status === 0;
      if (!installed) console.error("npm install did not work; try it again in the folder.");
    }
    const cd = relative(process.cwd(), folder);
    console.log(
      [
        "\nNext:",
        ...(cd ? [`  cd ${/\s/u.test(cd) ? JSON.stringify(cd) : cd}`] : []),
        ...(installed ? [] : ["  npm install"]),
        "  npm run dev      the app with made-up data; the terminal shows how to sign in",
        "  npm run check    format, types, tests and build, as in CI",
        "\nREADME.md says what is where, and what to do first on GitHub.",
      ].join("\n"),
    );
  } finally {
    terminal?.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

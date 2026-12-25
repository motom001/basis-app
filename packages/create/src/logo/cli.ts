#!/usr/bin/env node
/** `basis-logo --name "Demo pantry" --colour "#2f6f4f" [--out public]` */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { logoFiles } from "./index.js";

const USAGE = `Makes a placeholder logo from an app's name and one colour.

  basis-logo --name "Demo pantry" --colour "#2f6f4f" [--out public] [--force]

--out    the folder for the files, default "public"
--force  replace files that are there already`;

try {
  const { values } = parseArgs({
    options: {
      name: { type: "string" },
      colour: { type: "string" },
      color: { type: "string" },
      out: { type: "string", default: "public" },
      force: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const colour = values.colour ?? values.color;
  if (values.help) console.log(USAGE);
  else if (!values.name || !colour) throw new TypeError(`Name and colour are needed.\n\n${USAGE}`);
  else {
    const files = [...logoFiles({ name: values.name, colour })].map(
      ([path, content]) => [join(values.out, path), content] as const,
    );
    const there = files.map(([path]) => path).filter((path) => existsSync(path));
    if (there.length && !values.force)
      throw new Error(`Already there (replace with --force): ${there.join(", ")}`);
    for (const [path, content] of files) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
      console.log(path);
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}

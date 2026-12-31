#!/usr/bin/env node
/**
 * basis-notices: writes the notices of the npm packages installed with an app.
 *
 *   basis-notices --app-name CustosHome [--app /app] [--out THIRD-PARTY-NOTICES.txt]
 *
 * Run it after `npm prune --omit=dev`, so the file names what is passed on. Without --out it goes to
 * standard output.
 */
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { incomplete, installedNotices, writeNotices } from "./notices.ts";

const { values } = parseArgs({
  options: {
    app: { type: "string", default: process.cwd() },
    "app-name": { type: "string", default: "This app" },
    out: { type: "string" },
  },
});
const notices = installedNotices(values.app);
const text = writeNotices(notices, values["app-name"]);
if (values.out) writeFileSync(values.out, text);
else process.stdout.write(text);
for (const { name, version } of incomplete(notices))
  process.stderr.write(`basis-notices: ${name} ${version} brings no licence or no licence text\n`);

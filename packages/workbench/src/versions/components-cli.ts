#!/usr/bin/env node
/**
 * basis-components: writes the component list of an image while it is built (#67).
 *
 *   basis-components --app /app/gateway [--root /app] [--bundled license-bundled.json]
 *                    [--apk] [--out /app/components.csv]
 *
 * Run it in the final stage of the Dockerfile, after the runtime packages are in place, so the
 * list names what the image really holds. Without --out the CSV goes to standard output.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  apkComponents,
  bundledComponents,
  installedComponents,
  runtimeComponent,
  type BundledEntry,
} from "./inventory.js";
import { componentsToCsv } from "./versions.js";

const { values } = parseArgs({
  options: {
    app: { type: "string", default: process.cwd() },
    root: { type: "string" },
    bundled: { type: "string" },
    apk: { type: "boolean", default: false },
    out: { type: "string" },
  },
});

const installed = installedComponents({
  app: values.app,
  ...(values.root ? { root: values.root } : {}),
});
const bundled = values.bundled
  ? bundledComponents(installed, JSON.parse(readFileSync(values.bundled, "utf8")) as BundledEntry[])
  : [];
const list = [...installed, ...bundled, runtimeComponent(), ...(values.apk ? apkComponents() : [])];
const csv = `${componentsToCsv(list)}\n`;
if (values.out) {
  writeFileSync(values.out, csv);
  const missing = list.filter((c) => !c.licence).map((c) => `${c.name}@${c.version}`);
  process.stderr.write(
    `basis-components: ${list.length} components in ${values.out}${missing.length ? `; without licence: ${missing.join(", ")}` : ""}\n`,
  );
} else process.stdout.write(csv);

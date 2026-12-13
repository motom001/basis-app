#!/usr/bin/env node
/**
 * basis-components: writes the component list of an image while it is built (#67).
 *
 *   basis-components --app /app/gateway [--root /app] [--bundled license-bundled.json]
 *                    [--apk] [--name CustosHome] [--version 1.2.0] [--out /app/components.csv]
 *
 * Run it in the final stage of the Dockerfile, after the runtime packages are in place, so the
 * list names what the image really holds. --name and --version name the app's own row when its
 * package.json does not (a private workspace at 0.0.0); empty values keep the package.json's.
 * Without --out the CSV goes to standard output.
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
    name: { type: "string" },
    version: { type: "string" },
  },
});

const found = installedComponents({
  app: values.app,
  ...(values.root ? { root: values.root } : {}),
});
const installed = found.map((c) =>
  c.kind === "app"
    ? { ...c, name: values.name || c.name, version: values.version || c.version }
    : c,
);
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

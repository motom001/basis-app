// Writes packages/ui/src/parts/icons.ts: the shapes of the family's icons (#415), taken from
// lucide-static (https://lucide.dev, ISC licence). Nothing is loaded from the net at run time.
//
//   npm pack lucide-static@<version> && tar xzf lucide-static-<version>.tgz
//   node scripts/icons.mjs package
//
// A new icon: add its Lucide name to NAMES and run the script again with the same version.
// A new version of lucide-static also goes into packages/ui/THIRD-PARTY-NOTICES.txt.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const NAMES = [
  "activity",
  "archive",
  "book-open",
  "calendar",
  "check",
  "chevron-down",
  "chevron-left",
  "chevron-right",
  "copy",
  "door-open",
  "ellipsis",
  "eye",
  "eye-off",
  "flag",
  "database",
  "globe",
  "grip-vertical",
  "hammer",
  "info",
  "house",
  "languages",
  "layout-dashboard",
  "lightbulb",
  "lock",
  "lock-open",
  "log-in",
  "log-out",
  "map",
  "package",
  "palette",
  "pencil",
  "plug",
  "rotate-cw",
  "scroll-text",
  "settings",
  "shield",
  "star",
  "trash-2",
  "triangle-alert",
  "user",
  "users",
  "wrench",
  "x",
];

const dir = process.argv[2];
if (!dir) {
  console.error("Usage: node scripts/icons.mjs <unpacked lucide-static folder>");
  process.exit(1);
}
const version = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).version;
const out = [];
for (const name of NAMES) {
  const svg = readFileSync(join(dir, "icons", `${name}.svg`), "utf8");
  const parts = [
    ...svg.matchAll(/<(path|circle|rect|line|polyline|polygon|ellipse)\s([^>]*?)\/>/gu),
  ].map(([, tag, attrs]) => {
    const props = Object.fromEntries(
      [...attrs.matchAll(/([a-z-]+)="([^"]*)"/gu)].map(([, key, value]) => [key, value]),
    );
    return `[${JSON.stringify(tag)}, ${JSON.stringify(props)}]`;
  });
  out.push(`  ${JSON.stringify(name)}: [${parts.join(", ")}],`);
}
writeFileSync(
  "packages/ui/src/parts/icons.ts",
  `/**
 * Shapes of the family's icons (#415), made by scripts/icons.mjs from lucide-static ${version}
 * (https://lucide.dev) – do not change by hand. ISC licence:
 * Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT).
 * All other copyright (c) for Lucide are held by Lucide Contributors 2022.
 * Permission to use, copy, modify, and/or distribute this software for any purpose with or without
 * fee is hereby granted, provided that the above copyright notice and this permission notice appear
 * in all copies. THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES.
 */
export type IconShape = readonly (readonly [string, Readonly<Record<string, string>>])[];

export const ICON_SHAPES = {
${out.join("\n")}
} as const satisfies Record<string, IconShape>;

export type IconName = keyof typeof ICON_SHAPES;
`,
);
console.log(`${String(NAMES.length)} icons from lucide-static ${version}`);

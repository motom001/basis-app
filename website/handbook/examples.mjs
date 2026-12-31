/**
 * The examples of the handbook (#604): the real components of @basis-app/ui from their sources. Each file in
 * controls/ is drawn while the website is built, so it shows without scripts, and comes to life in the
 * browser. The code beside it is the same file, in the words of the language.
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { format } from "prettier";
import { rolldown } from "rolldown";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));

export const exampleNames = readdirSync(at("controls"))
  .filter((file) => file.endsWith(".tsx"))
  .map((file) => file.slice(0, -4))
  .sort();

const list = exampleNames
  .map((name, index) => `import e${index} from ${JSON.stringify(at(`controls/${name}.tsx`))};`)
  .concat(
    `const examples = {${exampleNames.map((name, index) => `"${name}": e${index}`).join(",")}};`,
  )
  .join("\n");

const say = "const say = lang === 'de' ? (de) => de : (de, en) => en;";
const BROWSER = `import { createElement } from "react";
import { hydrateRoot } from "react-dom/client";
${list}
const lang = document.documentElement.lang;
${say}
for (const place of document.querySelectorAll("[data-example]"))
  hydrateRoot(place, createElement(examples[place.dataset.example], { say }), { identifierPrefix: place.dataset.example });`;
const PAGE = `import { createElement } from "react";
import { renderToString } from "react-dom/server";
${list}
export const draw = (name, lang) => { ${say} return renderToString(createElement(examples[name], { say }), { identifierPrefix: name }); };`;

async function bundle(source, options, output) {
  const made = await rolldown({
    input: "handbook:start",
    // A mistake in an example stops the build of the website instead of showing on it.
    onwarn: (warning) => {
      throw new Error(warning.message);
    },
    resolve: {
      alias: {
        "@basis-app/rules": at("../../packages/rules/src/index.ts"),
        "@basis-app/ui": at("../../packages/ui/src/index.ts"),
      },
    },
    plugins: [
      {
        name: "handbook",
        resolveId: (id) => (id === "handbook:start" ? `${at("start")}.mjs` : null),
        load: (id) => (id === `${at("start")}.mjs` ? source : null),
      },
    ],
    ...options,
  });
  try {
    return await made.write(output);
  } finally {
    await made.close();
  }
}

/** The script that brings the examples to life. */
export const writeExamples = (file) =>
  bundle(
    BROWSER,
    { platform: "browser", transform: { define: { "process.env.NODE_ENV": '"production"' } } },
    { file, format: "iife", minify: true },
  );

/** The search and the marks of the navigation. */
export const writeSearch = (file) =>
  bundle(
    `import ${JSON.stringify(at("browser/start.mjs"))};`,
    { platform: "browser" },
    { file, format: "iife", minify: true },
  );

/** draw(name, lang): the HTML of an example. */
export async function drawer() {
  const folder = mkdtempSync(join(tmpdir(), "handbook-"));
  try {
    const file = join(folder, "draw.mjs");
    await bundle(
      PAGE,
      { platform: "node", transform: { define: { "process.env.NODE_ENV": '"production"' } } },
      { file, format: "esm" },
    );
    return (await import(pathToFileURL(file).href)).draw;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** Reads say(<German>, <English>) from `start`: both parts and where it ends. */
function readSay(code, start) {
  const parts = [""];
  let depth = 0;
  let quote = "";
  for (let i = start; i < code.length; i++) {
    const char = code[i];
    if (quote) {
      if (char === "\\") parts[parts.length - 1] += code[i++];
      else if (char === quote) quote = "";
    } else if (`"'\``.includes(char)) quote = char;
    else if ("([{".includes(char)) depth++;
    else if (")]}".includes(char)) {
      if (depth === 0)
        return { parts: parts.map((part) => part.trim()).filter(Boolean), end: i + 1 };
      depth--;
    } else if (char === "," && depth === 0) {
      parts.push("");
      continue;
    }
    parts[parts.length - 1] += code[i];
  }
  throw new Error("say( without an end");
}

/** The code of an example as somebody would write it in an app: in one language, without `say`. */
export async function codeOf(name, lang) {
  let code = readFileSync(at(`controls/${name}.tsx`), "utf8")
    .replace(/^import type \{ Say \}.*\n/mu, "")
    .replace("{ say }: { readonly say: Say }", "");
  for (let found = code.indexOf("say("); found >= 0; found = code.indexOf("say(", found + 1)) {
    if (/\w/u.test(code[found - 1])) continue;
    const { parts, end } = readSay(code, found + 4);
    code = code.slice(0, found) + parts[lang === "de" ? 0 : 1] + code.slice(end);
  }
  // name={"Words"} is written as name="Words", {"Words"} between tags as words.
  code = code.replace(/=\{\s*"([^"{}]*)"\s*\}/gu, '="$1"');
  code = code.replace(/(?<!=\s*)\{\s*"([^"{}<>]*)"\s*\}/gu, "$1");
  // Names that only the other language needs.
  code = code.replace(/import \{([^}]*)\} from/gu, (_, names) => {
    const used = names
      .split(",")
      .map((one) => one.trim())
      .filter((one) => one && code.split(new RegExp(`\\b${one}\\b`, "u")).length > 2);
    return `import { ${used.join(", ")} } from`;
  });
  return format(code, { parser: "typescript", printWidth: 88 });
}

/**
 * Settings from Home Assistant. Home Assistant shows the options of an app as a form and writes the answers to
 * `/data/options.json` before every start of the container. Our apps take their settings from the environment, so this
 * fills in what the environment does not say: `public_url` becomes `DOMUSPAGINA_PUBLIC_URL`.
 *
 * Call it first in the image's start file, before anything reads a setting and while the process may still be root:
 *
 *     import { startContainer, takeHomeAssistantOptions } from "@basis-app/server";
 *     takeHomeAssistantOptions({ prefix: "DOMUSPAGINA" });
 *     const { dataDir, port } = await import("./settings.js");
 *     await startContainer({ app: "DomusPagina", dir: dataDir, port });
 *
 * Outside Home Assistant the file is missing and nothing happens.
 */
import { readFileSync } from "node:fs";

export interface HomeAssistantOptions {
  /** What every variable of the app starts with, without the underscore: `DOMUSPAGINA`. */
  prefix: string;
  /** Default `/data/options.json`, where Home Assistant always writes it. */
  file?: string;
  /** Default `process.env`. */
  env?: Record<string, string | undefined>;
  /** Gets the names of the variables, never their values: an option can be a password. */
  log?: (message: string) => void;
}

/** What a variable can hold: text, numbers, yes and no as `1` and `0`, a list of these with commas. */
function asText(value: unknown): string | undefined {
  if (typeof value === "string") return value.trim() || undefined;
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "1" : "0";
  if (Array.isArray(value)) {
    const parts = value.map((v) => (Array.isArray(v) ? undefined : asText(v)));
    return parts.every((p) => p !== undefined) ? parts.join(",") || undefined : undefined;
  }
  return undefined;
}

/**
 * Fills the environment from the options of Home Assistant and returns the names of the variables it set. A variable
 * that is set wins; an empty one counts as not set, as does an empty option. A file that cannot be read stops nothing.
 */
export function takeHomeAssistantOptions(o: HomeAssistantOptions): string[] {
  const file = o.file ?? "/data/options.json";
  const env = o.env ?? process.env;
  const log = o.log ?? ((m: string) => console.log(m));
  let options: unknown;
  try {
    options = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    // The message of a JSON error quotes the file, which can hold a password.
    if (code !== "ENOENT" && code !== "ENOTDIR")
      log(`The options of Home Assistant in ${file} cannot be read (${code ?? "not JSON"}).`);
    return [];
  }
  if (typeof options !== "object" || options === null || Array.isArray(options)) return [];
  const names: string[] = [];
  for (const [key, value] of Object.entries(options)) {
    if (!/^[a-z][a-z0-9_]*$/iu.test(key)) continue;
    const name = `${o.prefix}_${key.toUpperCase()}`;
    const text = asText(value);
    if (text === undefined || env[name]?.trim()) continue;
    env[name] = text;
    names.push(name);
  }
  if (names.length) log(`Settings from Home Assistant: ${names.join(", ")}.`);
  return names;
}

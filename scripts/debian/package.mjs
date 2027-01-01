#!/usr/bin/env node
/**
 * Makes the Debian package of an app from its built repository (docs/guides/debian-package.md):
 *
 *     npm ci && npm run build
 *     node <basis-app>/scripts/debian/package.mjs --out <folder>
 *
 * Options: --app <folder> (default: this one), --version, --commit, --built (default: package.json, none, none).
 * The Node.js that runs this script goes into the package, for the architecture of this computer.
 *
 *     /usr/lib/<package>/app       the app: what `files` names, and its packages from npm
 *     /usr/lib/<package>/node      Node.js of its own, so that the one of the system does not matter
 *     /usr/lib/systemd/system      the service
 *     /etc/<package>/<package>.env settings of the admin, kept on update
 *     /var/lib/<package>           data, made by the service, never removed by the package
 */
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const CONFIG = ".github/debian.json";
const fields = {
  package: /^[a-z][a-z0-9-]{1,30}$/u,
  name: /^[^\r\n"%\\$]{1,60}$/u,
  prefix: /^[A-Z][A-Z0-9_]*$/u,
  manual: /^https:\/\/[^\s"%\\$]+$/u,
  start: /^[\w./-]+\.[cm]?[jt]s$/u,
};
const optional = ["files", "port", "environment", "depends"];
/** What never belongs into a package: data and secrets of a try on this computer, and what the tool adds itself. */
const forbidden = /^(?:\.\.?|\.git|\.env.*|\.data|data|node_modules|package(?:-lock)?\.json)$/u;
const inside = (path) =>
  /^[\w.][\w./-]*$/u.test(path) && !path.split("/").some((part) => part === ".." || part === "");

/** Checks `.github/debian.json` and gives it back complete; every mistake at once, in plain words. */
export function readConfig(text) {
  const given = JSON.parse(text);
  const wrong = [];
  for (const [key, form] of Object.entries(fields))
    if (typeof given[key] !== "string" || !form.test(given[key]))
      wrong.push(`"${key}" is missing or has a character that does not work`);
  for (const key of Object.keys(given))
    if (!(key in fields) && !optional.includes(key)) wrong.push(`"${key}" is not known`);
  if (!Number.isInteger(given.port) || given.port < 1024 || given.port > 65535)
    wrong.push('"port" is a number from 1024 to 65535');
  const files = given.files;
  if (!Array.isArray(files) || files.length === 0) wrong.push('"files" names what the app needs');
  else
    for (const file of files)
      if (typeof file !== "string" || !inside(file) || forbidden.test(file.split("/")[0]))
        wrong.push(`"files" may not name ${JSON.stringify(file)}`);
  if (typeof given.start === "string" && !inside(given.start))
    wrong.push('"start" lies in the app');
  for (const [key, value] of Object.entries(given.environment ?? {}))
    if (!/^[A-Z][A-Z0-9_]*$/u.test(key) || !/^[^\r\n"%\\$]*$/u.test(String(value)))
      wrong.push(`"environment" has a name or value that does not work: ${key}`);
  for (const needed of given.depends ?? [])
    if (!/^[a-z0-9][a-z0-9+.-]+(?: \([<>=]+ [\w.+~:-]+\))?$/u.test(needed))
      wrong.push(`"depends" has a name that does not work: ${needed}`);
  if (wrong.length) throw new Error(`${CONFIG}: ${wrong.join("; ")}`);
  return { environment: {}, depends: [], ...given };
}

/** `1.2.0-rc.1` becomes `1.2.0~rc.1`, which apt puts before `1.2.0`. */
export function debianVersion(version) {
  const plain = version.replace(/^v/u, "");
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?$/u.test(plain))
    throw new Error(`"${version}" is no version such as 1.2.0 or 1.2.0-rc.1`);
  return plain.replace("-", "~");
}

const fill = (text, values) =>
  text.replace(/@([A-Z]+)@/gu, (_, key) => {
    if (!(key in values)) throw new Error(`No value for @${key}@`);
    return values[key];
  });

/** The files made from `template/`, by their path in the package. */
export function made(config, { version, architecture, size, summary, commit = "", built = "" }) {
  const id = config.package;
  const p = config.prefix;
  const environment = {
    NODE_ENV: "production",
    HOME: `/var/lib/${id}`,
    [`${p}_PORT`]: config.port,
    [`${p}_DATA_DIR`]: `/var/lib/${id}`,
    [`${p}_VERSION`]: version.replace(/^v/u, ""),
    ...(commit && { [`${p}_COMMIT`]: commit }),
    ...(built && { [`${p}_BUILT`]: built }),
    ...config.environment,
  };
  const values = {
    PACKAGE: id,
    NAME: config.name,
    PREFIX: p,
    PORT: String(config.port),
    MANUAL: config.manual,
    START: config.start,
    VERSION: debianVersion(version),
    ARCHITECTURE: architecture,
    SIZE: String(size),
    SUMMARY: summary.replace(/\s+/gu, " ").replace(/\.$/u, ""),
    DEPENDS: config.depends.map((needed) => `, ${needed}`).join(""),
    ENVIRONMENT: Object.entries(environment)
      .map(([key, value]) => `Environment="${key}=${value}"`)
      .join("\n"),
  };
  const template = (name) =>
    fill(readFileSync(new URL(`./template/${name}`, import.meta.url), "utf8"), values);
  return {
    "DEBIAN/control": template("control"),
    "DEBIAN/conffiles": `/etc/${id}/${id}.env\n`,
    "DEBIAN/postinst": template("postinst"),
    "DEBIAN/prerm": template("prerm"),
    "DEBIAN/postrm": template("postrm"),
    [`etc/${id}/${id}.env`]: template("settings.env"),
    [`usr/lib/systemd/system/${id}.service`]: template("service"),
    [`usr/share/doc/${id}/copyright`]: template("copyright"),
  };
}

const run = (program, args, options = {}) =>
  execFileSync(program, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    ...options,
  });

/** Builds the package and gives back its path. */
export function build({ app, out, version, commit, built }) {
  const config = readConfig(readFileSync(join(app, CONFIG), "utf8"));
  const own = JSON.parse(readFileSync(join(app, "package.json"), "utf8"));
  version ??= own.version;
  const architecture = run("dpkg", ["--print-architecture"]).trim();
  const work = mkdtempSync(join(tmpdir(), "debian-package-"));
  try {
    const root = join(work, "root");
    const lib = join(root, "usr/lib", config.package);
    const inApp = join(lib, "app");
    const doc = join(root, "usr/share/doc", config.package);
    for (const folder of [inApp, doc]) mkdirSync(folder, { recursive: true });

    for (const file of ["package.json", "package-lock.json"])
      copyFileSync(join(app, file), join(inApp, file));
    // Without scripts: what one would compile here fits only this computer's system.
    run("npm", ["ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: inApp });
    for (const file of config.files) {
      if (!existsSync(join(app, file))) throw new Error(`${file} is missing; is the app built?`);
      cpSync(join(app, file), join(inApp, file), {
        recursive: true,
        filter: (path) => !/\.test\.[cm]?[jt]sx?$/u.test(path),
      });
    }
    if (!existsSync(join(inApp, config.start)))
      throw new Error(`"start" names ${config.start}, which "files" does not bring`);

    copyFileSync(process.execPath, join(lib, "node"));
    const licences = { LICENSE: join(app, "LICENSE"), NOTICE: join(app, "NOTICE") };
    licences["LICENSE.node"] = join(dirname(dirname(process.execPath)), "LICENSE");
    for (const [name, from] of Object.entries(licences))
      if (existsSync(from)) copyFileSync(from, join(doc, name));
      else if (name !== "NOTICE") throw new Error(`The licence ${from} is missing`);

    const size = Number(run("du", ["-sk", root]).split("\t")[0]);
    const summary = own.description || config.name;
    for (const [path, text] of Object.entries(
      made(config, { version, architecture, size, summary, commit, built }),
    )) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    }
    // The same rights whatever the umask of this computer is.
    run("chmod", ["-R", "u=rwX,go=rX", root]);
    for (const script of ["postinst", "prerm", "postrm"])
      chmodSync(join(root, "DEBIAN", script), 0o755);
    chmodSync(join(lib, "node"), 0o755);

    mkdirSync(out, { recursive: true });
    const file = join(out, `${config.package}_${debianVersion(version)}_${architecture}.deb`);
    run("dpkg-deb", ["--root-owner-group", "-Zxz", "--build", root, file]);
    return file;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const text = { type: "string" };
  const { values } = parseArgs({
    options: {
      app: { ...text, default: "." },
      out: text,
      version: text,
      commit: text,
      built: text,
    },
  });
  if (!values.out) throw new Error("--out names the folder for the package");
  console.log(build({ ...values, app: resolve(values.app), out: resolve(values.out) }));
}

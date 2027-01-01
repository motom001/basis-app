// Tests the starter for new apps as a person would use it (#355): packs the packages of this repository,
// writes an app with `create`, installs it, runs its own checks (`npm run check`) and the licence check of
// its CI, then starts it with `npm start` and `npm run dev`, sets it up and signs in to both.
//
//   npm run starter:check [-- --keep]     --keep leaves the app there and says where
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const work = mkdtempSync(join(tmpdir(), "starter-"));
const app = join(work, "demo-pantry");
const run = (command, args, cwd = root) => {
  console.log(`\n> ${command} ${args.join(" ")}`);
  execFileSync(command, args, { cwd, stdio: "inherit" });
};

/** The packages an app needs, as files npm installs instead of the versions on npm. */
function packed() {
  const names = ["rules", "ui", "packages", "server", "workbench", "licenses", "create"];
  const spaces = [...names, "tooling"].flatMap((n) => ["-w", `packages/${n}`]);
  for (const n of names) run("npm", ["run", "build", "--silent", "-w", `packages/${n}`]);
  const list = JSON.parse(
    execFileSync("npm", ["pack", "--json", "--pack-destination", work, ...spaces], { cwd: root }),
  );
  const entries = Array.isArray(list) ? list : Object.values(list);
  return Object.fromEntries(entries.map((p) => [p.name, join(work, p.filename)]));
}

const freePort = () =>
  new Promise((done) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });

/** Starts the app, sets it up, signs in with that account and opens page, Workbench and notes. */
async function signIn(script, page) {
  console.log(`\n> npm run ${script}`);
  const port = await freePort();
  const base = `http://localhost:${port}`;
  const env = { ...process.env, PANTRY_PORT: String(port), PANTRY_DATA_DIR: join(work, script) };
  const child = spawn("npm", ["run", script], { cwd: app, env, detached: true });
  let output = "";
  child.stdout.on("data", (d) => (output += d));
  child.stderr.on("data", (d) => (output += d));
  const until = async (what, find) => {
    for (let i = 0; i < 150; i++) {
      const found = await find();
      if (found) return found;
      if (child.exitCode !== null) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(`${script}: no ${what}.\n${output}`);
  };
  const expect = (what, ok) => {
    if (!ok) throw new Error(`${script}: ${what} failed.\n${output}`);
    console.log(`  ok: ${what}`);
  };
  try {
    await until("answer", () =>
      fetch(`${base}/api/status`).then(
        (r) => r.ok,
        () => false,
      ),
    );
    // The first start: every page leads to the setup, which makes the admin and signs in.
    const first = await fetch(`${base}/`, { redirect: "manual", headers: { accept: "text/html" } });
    expect("setup first", first.headers.get("location") === "/setup");
    const assistant = await fetch(`${base}/setup`, { headers: { accept: "text/html" } });
    expect("setup page", (await assistant.text()).includes('id="root"'));
    const [email, password] = ["ada@example.org", "a made-up password 42"];
    const made = await fetch(`${base}/api/setup`, {
      method: "POST",
      headers: { origin: base, "content-type": "application/json" },
      body: JSON.stringify({ name: "Ada", email, password, locale: "en" }),
    });
    expect("setup", made.status === 201 && made.headers.get("set-cookie"));
    const again = await fetch(`${base}/setup`, { redirect: "manual" });
    expect("setup closed for good", again.headers.get("location") === "/notes");
    // The log names what happened ("password.set"), never a password.
    expect("no password in the log", !output.includes(password) && !/password(?!\.)/i.test(output));
    const closed = await fetch(`${base}/workbench`, { redirect: "manual" });
    expect("sign-in first", closed.headers.get("location")?.startsWith("/signin"));
    const signedIn = await fetch(`${base}/signin`, {
      method: "POST",
      redirect: "manual",
      headers: { origin: base },
      body: new URLSearchParams({ email, password }),
    });
    const cookie = signedIn.headers.get("set-cookie")?.split(";")[0] ?? "";
    expect("sign-in", signedIn.status === 303 && cookie);
    const get = (path) => fetch(`${base}${path}`, { headers: { cookie } });
    const html = await (await get("/notes")).text();
    expect("page", html.includes('id="root"') && html.includes("<title>Demo pantry</title>"));
    const source = /src="(\/(?:assets|src)\/[^"]+)"/.exec(html)?.[1];
    expect("script of the page", source?.startsWith(page) && (await get(source)).ok);
    const { version } = await (await fetch(`${base}/api/status`)).json();
    expect("version", /^0\.1\.0(\+[0-9a-f]{7})?$/.test(version));
    expect("logo", (await (await get("/logo.svg")).text()).includes("<svg"));
    if (script === "start") {
      const notices = await (await get("/third-party-notices.txt")).text();
      expect("notices", notices.includes("react-dom ") && notices.includes("Lucide icons"));
    }
    expect("passkeys", (await get("/api/passkeys")).ok);
    expect("Workbench", (await (await get("/api/workbench/frame")).json()).managed === null);
    const { notes } = await (await get("/api/notes")).json();
    expect("notes", notes.length === (script === "dev" ? 3 : 0));
  } finally {
    await stop(child.pid);
  }
}

/** Ends the app with everything it started and waits for it: until then it still writes files. */
async function stop(group) {
  const send = (signal) => {
    try {
      return process.kill(-group, signal);
    } catch (error) {
      if (error.code === "ESRCH") return false; // nobody left
      throw error;
    }
  };
  for (const signal of ["SIGTERM", "SIGKILL"]) {
    send(signal);
    for (let i = 0; i < 50; i++) {
      if (!send(0)) return;
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  throw new Error("The app does not stop.");
}

try {
  const files = packed();
  const create = ["exec", "--yes", `file:${files["@basis-app/create"]}`, "--"];
  const answers = ["--name", "Demo pantry", "--prefix", "PANTRY", "--colour", "#2f6f4f"];
  run("npm", [...create, "demo-pantry", ...answers, "--no-install"], work);

  // This repository's packages instead of the ones on npm, also where a package needs another one.
  const file = join(app, "package.json");
  const original = readFileSync(file, "utf8");
  const pkg = JSON.parse(original);
  const local = Object.entries(files).filter(([name]) => name !== "@basis-app/create");
  for (const [name, path] of local)
    for (const group of [pkg.dependencies, pkg.devDependencies])
      if (group[name]) group[name] = `file:${path}`;
  pkg.overrides = Object.fromEntries(
    local.map(([name, path]) => [
      name,
      (pkg.dependencies[name] ?? pkg.devDependencies[name]) ? `$${name}` : `file:${path}`,
    ]),
  );
  writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
  run("npm", ["install", "--no-audit", "--no-fund"], app);
  run("npm", ["run", "check"], app);
  run("node", [join(root, "scripts/licenses.mjs")], app);
  await Promise.all([signIn("start", "/assets/"), signIn("dev", "/src/")]);
  console.log("\nThe starter writes an app that runs.");
} finally {
  if (process.argv.includes("--keep")) console.log(`The app is in ${app}`);
  else rmSync(work, { recursive: true, force: true });
}

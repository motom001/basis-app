import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    /** Address of a PostgreSQL whose user may create databases; empty when there is none. */
    postgres: string;
  }
}

/**
 * A PostgreSQL for the tests: the one in TEST_DATABASE_URL, or a fresh one in a temporary folder made with the
 * programs installed here (GitHub's Linux runners bring them). Without either the tests that need it are skipped,
 * but never in CI.
 */
export default function setup(project: TestProject): (() => void) | undefined {
  const given = process.env.TEST_DATABASE_URL;
  if (given) {
    project.provide("postgres", given);
    return undefined;
  }
  const programs = findPrograms();
  // initdb refuses to run as root.
  if (!programs || process.getuid?.() === 0) {
    if (process.env.CI)
      throw new Error("The tests of @basis-app/postgres need a PostgreSQL in CI.");
    console.warn("No PostgreSQL for the tests: set TEST_DATABASE_URL to run all of them.");
    project.provide("postgres", "");
    return undefined;
  }
  const folder = mkdtempSync(join(tmpdir(), "basis-pg-"));
  const data = join(folder, "data");
  const port = 40_000 + (process.pid % 10_000);
  const run = (program: string, args: string[]) =>
    execFileSync(join(programs, program), args, { stdio: "ignore" });
  run("initdb", ["-D", data, "-U", "postgres", "-A", "trust", "--no-sync"]);
  const options = `-p ${port} -h 127.0.0.1 -k ${folder} -c fsync=off`;
  run("pg_ctl", ["-D", data, "-l", join(folder, "log"), "-w", "-o", options, "start"]);
  project.provide("postgres", `postgres://postgres@127.0.0.1:${port}/postgres`);
  return () => {
    run("pg_ctl", ["-D", data, "-m", "immediate", "-w", "stop"]);
    rmSync(folder, { recursive: true, force: true });
  };
}

/** The newest version under Debian's and Ubuntu's folder. */
function findPrograms(): string | null {
  const root = "/usr/lib/postgresql";
  if (!existsSync(root)) return null;
  const newest = readdirSync(root).sort((a, b) => Number(b) - Number(a))[0];
  return newest ? join(root, newest, "bin") : null;
}

/**
 * The version of this build (rules of the family, "Releases"): a release is "0.4.0", a build between two
 * releases "0.4.0+1a2b3c4", so every build is told apart and nobody reads a whole commit.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

/** The last release; the release pull request raises it, nobody else does. */
export const released = (
  JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
    version: string;
  }
).version;

const git = (...args: string[]) =>
  execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

/** For `npm run build`. `APP_VERSION` wins: an image is built without the history of git. */
export function versionOfBuild(run = git, given = process.env.APP_VERSION): string {
  if (given) return given;
  try {
    if (run("tag", "--points-at", "HEAD").split("\n").includes(`v${released}`)) return released;
    return `${released}+${run("rev-parse", "HEAD").slice(0, 7)}`;
  } catch {
    return released; // no git here
  }
}

/** For `npm start`: what the build has written beside the page. */
export function versionOfPage(): string {
  try {
    return readFileSync(new URL("../dist/version.txt", import.meta.url), "utf8").trim();
  } catch {
    return released;
  }
}

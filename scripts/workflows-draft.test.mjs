import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";

const read = (file) => parse(readFileSync(`.github/workflows/${file}`, "utf8")).jobs;
const jobs = read("node-ci.yml");

let folder;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "node-ci-"));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

/** Runs the script of a step as GitHub does, with a stand-in for gh that gives `answer` or fails without one. */
function run(job, name, answer, from = jobs) {
  const step = from[job].steps.find((s) => s.name === name);
  const put = (file, text) => {
    writeFileSync(join(folder, file), text);
    chmodSync(join(folder, file), 0o755);
  };
  put("gh", `#!/bin/sh\n${answer === undefined ? "exit 1" : `echo ${answer}`}\n`);
  put("sleep", "#!/bin/sh\n");
  const output = join(folder, "output");
  writeFileSync(output, "");
  const { status, stdout } = spawnSync("bash", ["-e", "-c", step.run], {
    encoding: "utf8",
    env: {
      PATH: `${folder}${delimiter}${process.env.PATH}`,
      GITHUB_OUTPUT: output,
      REPO: "demo/demo-house",
      PR: "1",
    },
  });
  return { status, stdout, output: readFileSync(output, "utf8") };
}

describe("node-ci.yml: a run made for a draft (#635)", () => {
  it.each([
    ["still a draft", "true", "draft=true\n"],
    ["ready by now", "false", "draft=false\n"],
    ["no answer: the checks run", undefined, "draft=false\n"],
  ])("Changes: %s", (_, answer, output) => {
    expect(run("changes", "Still a draft?", answer)).toMatchObject({ status: 0, output });
  });

  it.each([
    ["passes while it is a draft", "true", 0],
    ["fails when it is ready by now", "false", 1],
    ["fails without an answer", undefined, 1],
  ])("Gate: %s", (_, answer, status) => {
    const result = run("gate", "Nothing skipped on a ready pull request", answer);
    expect(result.status).toBe(status);
    expect(result.stdout.includes("Re-run all jobs")).toBe(status === 1);
  });

  it("no job decides by the event whether the pull request is a draft", () => {
    for (const [name, job] of Object.entries(jobs))
      expect(String(job.if ?? ""), name).not.toContain("event.pull_request.draft");
  });
});

describe.each([
  ["image.yml", "image"],
  ["debian.yml", "package"],
  ["videos.yml", "record"],
  ["codeql-scan.yml", "analyze"],
  ["website.yml", "site"],
  ["runner-modules.yml", "modules"],
])("%s: a run made for a draft (#636)", (file, job) => {
  const own = read(file);

  it.each([
    ["true", "draft=true\n"],
    ["false", "draft=false\n"],
    [undefined, "draft=false\n"],
  ])("asks GitHub: %s", (answer, output) => {
    expect(run("draft", "Still a draft?", answer, own)).toMatchObject({ status: 0, output });
  });

  it("decides by the answer and also runs when the question was not needed", () => {
    expect(own[job].needs).toBe("draft");
    expect(own[job].if).toContain("!cancelled() && needs.draft.outputs.draft != 'true'");
    expect(own[job].if).not.toContain("event.pull_request.draft");
  });
});

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { files } from "./contributor-picture.mjs";
import {
  agrees,
  commentText,
  contributors,
  contributorTerms,
  GATE_STEP,
  SENTENCES,
} from "./contributor-terms.mjs";

const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const workflow = (file) => parse(readFileSync(`.github/workflows/${file}`, "utf8"));
const settings = json(".github/contributor-terms.json");
const config = { ...settings, repositories: ["demo/house", "demo/garden"] };

const robin = { id: 1, login: "robin", type: "User" };
const kim = { id: 2, login: "kim", type: "User" };
const owner = { id: settings.exempt.accounts[0], login: "owner", type: "User" };
const dependabot = { id: 3, login: "dependabot[bot]", type: "Bot" };
const bot = { id: 4, login: "github-actions[bot]", type: "Bot" };
const by = (author, sha = "abcdef1234") => ({ sha, author });
const says = (user, body, id = 1) => ({
  id,
  user,
  body,
  created_at: "2027-01-01T10:00:00Z",
  html_url: `https://github.example/c/${id}`,
});

/** A stand-in for GitHub with one pull request in demo/house. */
function github({ user = robin, commits = [by(user)], comments = [], signed = {}, ...more } = {}) {
  const files = { ...signed };
  const calls = [];
  const conflicts = [...(more.conflicts ?? [])];
  const api = async (method, path, body) => {
    if (method !== "GET") calls.push(`${method} ${path}`);
    const content = path.match(/^\/repos\/(.+)\/contents\/signatures\.json/);
    if (content) {
      if (more.broken === content[1]) throw new Error("500");
      const list = files[content[1]];
      const text = Buffer.from(JSON.stringify(list ?? [])).toString("base64");
      return list ? { content: text, sha: "file" } : null;
    }
    if (method === "PUT" && path === "/contents/signatures.json") {
      const status = conflicts.shift();
      if (status) throw Object.assign(new Error("conflict"), { status });
      files["demo/house"] = JSON.parse(Buffer.from(body.content, "base64").toString("utf8"));
      return {};
    }
    if (path === "/git/trees") {
      files["demo/house"] = JSON.parse(body.tree[1].content);
      return { sha: "tree" };
    }
    if (path === "/git/commits") return { sha: "commit" };
    if (path === "/pulls/7")
      return { user, state: "open", commits: more.count ?? commits.length, head: { sha: "head" } };
    if (path.startsWith("/actions/runs?")) return { workflow_runs: more.runs ?? [] };
    if (path.includes("/jobs?")) return { jobs: [{ steps: more.steps ?? [] }] };
    if (path.includes("comments")) calls.push(body.body);
    return {};
  };
  const all = async (path) => {
    if (path === "/pulls/7/commits") return commits;
    if (path === "/issues/7/comments") return comments;
    return [];
  };
  const logs = [];
  const tool = contributorTerms({ api, all, repo: "demo/house" }, config, {
    log: (l) => logs.push(l),
    wait: 0,
  });
  return { ...tool, files, calls, logs };
}
const signature = (user, version = config.version) => ({ id: user.id, login: user.login, version });

describe("who has to agree", () => {
  it("the author of the pull request and of each commit, without maintainer and known bots", () => {
    const { people, unknown } = contributors(
      { user: robin },
      [by(kim), by(owner), by(dependabot), by(null, "1234567890"), by({}, "9876543210")],
      config.exempt,
    );
    expect([...people.values()]).toEqual(["robin", "kim"]);
    expect(unknown).toEqual(["1234567", "9876543"]);
  });

  it("a person with the name of a bot is not left out", () => {
    const fake = { id: 9, login: "dependabot[bot]", type: "User" };
    expect(contributors({ user: fake }, [], config.exempt).people.size).toBe(1);
  });
});

describe("the sentence", () => {
  it.each([SENTENCES.en, SENTENCES.de, `  ${SENTENCES.en.toUpperCase()}.\n`])("counts: %s", (s) =>
    expect(agrees(s)).toBe(true),
  );
  it.each([
    `> ${SENTENCES.en}`,
    `I do not agree: ${SENTENCES.en}`,
    "Developer Certificate of Origin",
    "",
    null,
  ])("does not count: %s", (s) => expect(agrees(s)).toBe(false));
});

describe("check", () => {
  it("fails for somebody new and passes for the maintainer", async () => {
    expect(await github().check(7)).toBe(false);
    expect(await github({ user: owner }).check(7)).toBe(true);
  });

  it("an agreement in another repository of the family is enough, one to another version is not", async () => {
    expect(await github({ signed: { "demo/garden": [signature(robin)] } }).check(7)).toBe(true);
    expect(await github({ signed: { "demo/garden": [signature(robin, "0.9")] } }).check(7)).toBe(
      false,
    );
  });

  it("somebody else's commits and commits without an account count", async () => {
    const signed = { "demo/house": [signature(robin)] };
    expect(await github({ signed, commits: [by(kim)] }).check(7)).toBe(false);
    expect(await github({ signed, commits: [by(null)] }).check(7)).toBe(false);
    expect(await github({ user: owner, commits: [by(kim)] }).check(7)).toBe(false);
  });

  it("stops when GitHub does not list every commit", async () => {
    await expect(github({ count: 300 }).check(7)).rejects.toThrow("300 commits");
  });

  it("writes nothing", async () => {
    const gh = github({ comments: [says(robin, SENTENCES.en)] });
    await gh.check(7);
    expect(gh.calls).toEqual([]);
  });

  it("goes on when another repository cannot be read, but not without its own", async () => {
    const signed = { "demo/house": [signature(robin)] };
    expect(await github({ signed, broken: "demo/garden" }).check(7)).toBe(true);
    await expect(github({ broken: "demo/house" }).check(7)).rejects.toThrow();
  });
});

describe("ask", () => {
  it("asks once, in both languages", async () => {
    const gh = github();
    await gh.ask(7);
    expect(gh.calls[0]).toBe("POST /issues/7/comments");
    for (const text of [SENTENCES.en, SENTENCES.de, "@robin"]) expect(gh.calls[1]).toContain(text);

    const again = github({ comments: [says(bot, commentText(config, ["robin"], []))] });
    await again.ask(7);
    expect(again.calls).toEqual([]);
  });

  it("stores an agreement in a new branch, says thanks and starts the waiting gate", async () => {
    const gh = github({
      comments: [says(bot, commentText(config, ["robin"], []), 5), says(robin, SENTENCES.de, 6)],
      runs: [{ id: 11, name: "CI", conclusion: "failure" }],
      steps: [{ name: GATE_STEP, conclusion: "failure" }],
    });
    await gh.ask(7);
    expect(gh.files["demo/house"]).toEqual([
      {
        login: "robin",
        id: 1,
        version: config.version,
        date: "2027-01-01T10:00:00Z",
        repository: "demo/house",
        pull_request: 7,
        comment: "https://github.example/c/6",
      },
    ]);
    expect(gh.calls).toContain("POST /git/refs");
    expect(gh.calls).toContain("PATCH /issues/comments/5");
    expect(gh.calls).toContain("POST /actions/runs/11/rerun-failed-jobs");
  });

  it("keeps the agreements already there, also when somebody stores at the same moment", async () => {
    const gh = github({
      signed: { "demo/house": [signature(kim)] },
      comments: [says(robin, SENTENCES.en)],
      conflicts: [409, 422],
    });
    await gh.ask(7);
    expect(gh.files["demo/house"].map((s) => s.login)).toEqual(["kim", "robin"]);
  });

  it("nobody agrees for somebody else", async () => {
    const gh = github({ comments: [says(kim, SENTENCES.en), says(owner, SENTENCES.en, 2)] });
    await gh.ask(7);
    expect(gh.files["demo/house"]).toBeUndefined();
  });

  it("leaves a run alone that failed for another reason", async () => {
    const gh = github({
      user: owner,
      runs: [{ id: 11, name: "CI", conclusion: "failure" }],
      steps: [{ name: "Results", conclusion: "failure" }],
    });
    await gh.ask(7);
    expect(gh.calls).toEqual([]);
  });
});

describe("the parts fit together", () => {
  it("the gate has the step that contributor-terms.yml looks for", () => {
    const steps = workflow("node-ci.yml").jobs.gate.steps.map((s) => s.name);
    expect(steps.at(-1)).toBe(GATE_STEP);
  });

  it("the workflow listens to the title check by its name", () => {
    expect(workflow("first-contribution.yml").on.workflow_run.workflows).toEqual([
      workflow("title.yml").name,
    ]);
  });

  it.each(["docs/contributor-terms.md", "docs/contributor-terms.de.md"])(
    "%s names both sentences",
    (file) => {
      const text = readFileSync(file, "utf8");
      for (const sentence of Object.values(SENTENCES)) expect(text).toContain(sentence);
    },
  );

  it("the version of the settings is the one of the page", () => {
    expect(readFileSync("docs/contributor-terms.md", "utf8")).toContain(
      `version ${settings.version}`,
    );
  });

  it("the pictures of the steps are drawn from scripts/contributor-picture.mjs", () => {
    for (const { path, svg } of files()) expect(readFileSync(path, "utf8"), path).toBe(svg);
  });
});

// Asks everybody who contributes for the first time to agree once to the contributor terms
// (docs/contributor-terms.md). Settings: .github/contributor-terms.json. Reads a pull request only through the API and never runs its code.
//
// Usage: GITHUB_TOKEN=… GITHUB_REPOSITORY=owner/repo PR=12 node scripts/contributor-terms.mjs check
//          fails while somebody has not agreed; reads only (job Gate of node-ci.yml)
//        … node scripts/contributor-terms.mjs ask
//          stores the agreements given in comments, asks for the missing ones and starts the gate again (contributor-terms.yml).
//          Without PR it looks for the pull request by HEAD_OWNER, HEAD_BRANCH and HEAD_SHA.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { fromEnv } from "./github.mjs";

export const SENTENCES = {
  en: "I submit my contributions under the Apache License 2.0 and certify the Developer Certificate of Origin 1.1.",
  de: "Ich stelle meine Beiträge unter die Apache License 2.0 und bestätige das Developer Certificate of Origin 1.1.",
};
/** The step of node-ci.yml that runs "check"; only a run that failed there is started again. */
export const GATE_STEP = "Contributor terms";
const MARK = "<!-- basis-app-contributor-terms -->";
const BOT = "github-actions[bot]";

const plain = (text) =>
  String(text ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.!]+$/, "");

/** Whether a comment is the sentence and nothing else: a quote or a question about it does not count. */
export const agrees = (text) => Object.values(SENTENCES).some((s) => plain(s) === plain(text));

/** Who has to agree: the author of the pull request and of each commit. Co-authors do not count. */
export function contributors(pull, commits, exempt) {
  const people = new Map();
  const unknown = [];
  const add = (user) => {
    const left = exempt.accounts.includes(user.id);
    const bot = user.type === "Bot" && exempt.bots.includes(user.login);
    if (!left && !bot) people.set(user.id, user.login);
  };
  add(pull.user);
  for (const commit of commits) {
    if (commit.author?.id) add(commit.author);
    else unknown.push(commit.sha.slice(0, 7));
  }
  return { people, unknown };
}

/** The comment that asks, or says thanks once nobody is missing. */
export function commentText(config, missing, unknown) {
  if (!missing.length && !unknown.length)
    return `${MARK}\n**Contributor terms · Bedingungen für Beiträge:** Thank you, everybody has agreed. · Danke, alle haben zugestimmt.`;
  const german = config.document.replace(/\.md$/, ".de.md");
  const lines = [MARK, "**Contributor terms · Bedingungen für Beiträge**", ""];
  if (missing.length)
    lines.push(
      `Thank you for your contribution! Before it can be merged, please confirm once that you submit it under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0) and that you have the right to do so ([Developer Certificate of Origin](https://developercertificate.org/)). You keep your own rights ([in plain words](${config.document})). It holds for every repository of the basis-app family. Post this sentence as a comment of its own:`,
      "",
      "```text",
      SENTENCES.en,
      "```",
      "",
      `Danke für deinen Beitrag! Bevor er übernommen wird, bestätige bitte einmalig, dass du ihn unter die [Apache-Lizenz 2.0](https://www.apache.org/licenses/LICENSE-2.0) stellst und dass du das darfst ([Developer Certificate of Origin](https://developercertificate.org/)). Deine eigenen Rechte behältst du ([einfach erklärt](${german})). Das gilt für alle Repositories der basis-app-Familie. Schreib dazu diesen Satz als eigenen Kommentar:`,
      "",
      "```text",
      SENTENCES.de,
      "```",
      "",
      `Still missing · Noch offen: ${missing.map((login) => `@${login}`).join(", ")}`,
    );
  if (unknown.length)
    lines.push(
      "",
      `These commits belong to no GitHub account: ${unknown.join(", ")}. Add their e-mail address to your account, then comment \`recheck\`. · Diese Commits gehören zu keinem GitHub-Konto. Trag ihre E-Mail-Adresse in deinem Konto ein und schreib danach \`recheck\`.`,
    );
  return lines.join("\n");
}

/** Everything that talks to GitHub; `gh` is the client of github.mjs. */
export function contributorTerms(gh, config, { log = console.log, wait = 1000 } = {}) {
  const { api, all, repo } = gh;

  async function read(from) {
    const path = `/repos/${from}/contents/${config.file}?ref=${config.branch}`;
    const file = await api("GET", path);
    if (!file) return { list: [], sha: undefined };
    return {
      list: JSON.parse(Buffer.from(file.content, "base64").toString("utf8")),
      sha: file.sha,
    };
  }

  /** The accounts that have agreed to this version, in any repository of the family. */
  async function agreed() {
    const lists = await Promise.all(
      [...new Set([repo, ...config.repositories])].map(async (from) => {
        try {
          return (await read(from)).list;
        } catch (error) {
          // Another repository out of reach only means asking once more; the own one has to be readable.
          if (from === repo) throw error;
          log(`::warning::Agreements of ${from} cannot be read: ${error.message}`);
          return [];
        }
      }),
    );
    return new Set(lists.flat().flatMap((s) => (s.version === config.version ? [s.id] : [])));
  }

  async function look(number) {
    const pull = await api("GET", `/pulls/${number}`);
    if (!pull) throw new Error(`Pull request #${number} not found`);
    const commits = await all(`/pulls/${number}/commits`);
    // GitHub lists at most 250 commits, so nobody could say who wrote the others.
    if (pull.commits > commits.length)
      throw new Error(`#${number} has ${pull.commits} commits, GitHub lists ${commits.length}.`);
    const { people, unknown } = contributors(pull, commits, config.exempt);
    return { pull, people, unknown, done: people.size ? await agreed() : new Set() };
  }

  const missing = ({ people, done }) =>
    [...people].filter(([id]) => !done.has(id)).map(([, login]) => login);

  async function store(entry) {
    const message = `docs: ${entry.login} agreed to the contributor terms (#${entry.pull_request})`;
    for (let attempt = 1; ; attempt++) {
      try {
        const { list, sha } = await read(repo);
        if (list.some((s) => s.id === entry.id && s.version === entry.version)) return;
        const content = `${JSON.stringify([...list, entry], null, 2)}\n`;
        if (sha)
          await api("PUT", `/contents/${config.file}`, {
            branch: config.branch,
            sha,
            message,
            content: Buffer.from(content).toString("base64"),
          });
        else await createBranch(content, message);
        return;
      } catch (error) {
        // Somebody else stored at the same moment: read again and repeat.
        if (![409, 422].includes(error.status) || attempt === 4) throw error;
        await new Promise((next) => setTimeout(next, wait * attempt));
      }
    }
  }

  /** A branch without a parent, so it holds nothing of main. */
  async function createBranch(content, message) {
    const readme = `# Contributor terms\n\nWho agreed to the [contributor terms](${config.document}). Written by the workflow \`contributor-terms.yml\`; please do not change it by hand.\n`;
    const file = (path, text) => ({ path, mode: "100644", type: "blob", content: text });
    const tree = await api("POST", "/git/trees", {
      tree: [file("README.md", readme), file(config.file, content)],
    });
    const commit = await api("POST", "/git/commits", { message, tree: tree.sha, parents: [] });
    await api("POST", "/git/refs", { ref: `refs/heads/${config.branch}`, sha: commit.sha });
  }

  /** Starts the failed jobs of the runs that waited for the agreement. */
  async function restartGate(sha) {
    const found = await api("GET", `/actions/runs?head_sha=${sha}&event=pull_request&per_page=100`);
    for (const run of found?.workflow_runs ?? []) {
      if (run.conclusion !== "failure") continue;
      const jobs = await api("GET", `/actions/runs/${run.id}/jobs?per_page=100`);
      const waited = jobs.jobs.some((job) =>
        job.steps?.some((step) => step.name === GATE_STEP && step.conclusion === "failure"),
      );
      if (!waited) continue;
      await api("POST", `/actions/runs/${run.id}/rerun-failed-jobs`);
      log(`Started ${run.name} again.`);
    }
  }

  return {
    /** True when nobody is missing. */
    async check(number) {
      const state = await look(number);
      const open = missing(state);
      if (open.length)
        log(
          `::error::Not agreed to the contributor terms yet: ${open.join(", ")}. Post this as a comment in the pull request: ${SENTENCES.en} (${config.document})`,
        );
      if (state.unknown.length)
        log(
          `::error::Commits without a GitHub account: ${state.unknown.join(", ")}. Add their e-mail address to the account, then comment "recheck".`,
        );
      return !open.length && !state.unknown.length;
    },

    async ask(number) {
      const state = await look(number);
      if (state.pull.state !== "open") return log(`#${number} is closed, nothing to do.`);
      // All comments, not only the one that started this run: a waiting run can be replaced by the next one.
      const comments = await all(`/issues/${number}/comments`);
      for (const { user, body, created_at, html_url } of comments) {
        if (!user || !state.people.has(user.id) || state.done.has(user.id) || !agrees(body))
          continue;
        await store({
          login: user.login,
          id: user.id,
          version: config.version,
          date: created_at,
          repository: repo,
          pull_request: number,
          comment: html_url,
        });
        state.done.add(user.id);
        log(`${user.login} agreed to the contributor terms.`);
      }
      const open = missing(state);
      const complete = !open.length && !state.unknown.length;
      const old = comments.find((c) => c.user?.login === BOT && c.body.startsWith(MARK));
      const body = commentText(config, open, state.unknown);
      if (old && old.body !== body) await api("PATCH", `/issues/comments/${old.id}`, { body });
      if (!old && !complete) await api("POST", `/issues/${number}/comments`, { body });
      if (complete) await restartGate(state.pull.head.sha);
    },

    /** The open pull request of a branch at exactly this commit; a newer one has a run of its own. */
    async find(owner, branch, sha) {
      const head = encodeURIComponent(`${owner}:${branch}`);
      return (await all(`/pulls?state=open&head=${head}`)).find((p) => p.head.sha === sha)?.number;
    },
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { PR, HEAD_OWNER, HEAD_BRANCH, HEAD_SHA } = process.env;
  const config = JSON.parse(
    readFileSync(new URL("../.github/contributor-terms.json", import.meta.url), "utf8"),
  );
  const { check, ask, find } = contributorTerms(fromEnv(), config);
  const number = Number(PR) || (await find(HEAD_OWNER, HEAD_BRANCH, HEAD_SHA));
  const command = process.argv[2];
  if (!["check", "ask"].includes(command)) throw new Error('Say "check" or "ask"');
  if (!number) console.log("No open pull request at this commit, nothing to do.");
  else if (command === "ask") await ask(number);
  else if (!(await check(number))) process.exitCode = 1;
}

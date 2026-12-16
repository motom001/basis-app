// Keeps one label of each exclusive group on an issue or pull request: the label put on last stays, the
// others of its group go. The order comes from the issue's events, so a run that replaced a cancelled
// one still sees every label. Reads the groups from basis-app's file (--shared) and from the repository's
// own .github/labels.yml on its default branch (through the API, never from pull request code).
//
// Usage: GITHUB_TOKEN=… GITHUB_REPOSITORY=owner/repo ISSUE=12 [LABEL=size:M] \
//   node scripts/exclusive-labels.mjs --shared <file>
import { readFileSync } from "node:fs";
import { fromEnv } from "./github.mjs";
import { exclusiveRemovals, mergeLabels, parseLabels } from "./labels.mjs";

const { api, all, repo } = fromEnv();
const issue = process.env.ISSUE;
if (!issue) throw new Error("ISSUE is needed");

const i = process.argv.indexOf("--shared");
const shared = i > 0 ? parseLabels(readFileSync(process.argv[i + 1], "utf8")) : undefined;
const ownFile = await api("GET", "/contents/.github/labels.yml");
const own = parseLabels(ownFile ? Buffer.from(ownFile.content, "base64").toString("utf8") : "");
const { groups } = mergeLabels(own, shared);

const current = (await all(`/issues/${issue}/labels`)).map((l) => l.name);
const order = (await all(`/issues/${issue}/events`))
  .filter((e) => e.event === "labeled")
  .map((e) => e.label.name);
if (process.env.LABEL) order.push(process.env.LABEL);
for (const name of exclusiveRemovals(groups, current, order)) {
  console.log(`#${issue}: remove ${name}`);
  await api("DELETE", `/issues/${issue}/labels/${encodeURIComponent(name)}`);
}
console.log(`${repo}#${issue} done`);

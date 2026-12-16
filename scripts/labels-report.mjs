// Keeps one summary issue per repository listing the open issues that lack a label of a required group
// (persona, type, size) or a milestone. Opened once, then edited; closed when nothing is missing.
//
// Usage: GITHUB_TOKEN=… GITHUB_REPOSITORY=owner/repo \
//   node scripts/labels-report.mjs [--own <file>] [--shared <file>] [--dry-run]
import { readFileSync } from "node:fs";
import { fromEnv } from "./github.mjs";
import { mergeLabels, missingOf, parseLabels, reportBody, REPORT_TITLE } from "./labels.mjs";

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const dryRun = process.argv.includes("--dry-run");
const read = (file) => parseLabels(readFileSync(file, "utf8"));
const sharedFile = arg("--shared");
const { groups } = mergeLabels(
  read(arg("--own") ?? ".github/labels.yml"),
  sharedFile ? read(sharedFile) : undefined,
);

const { api, all } = fromEnv();
const bot = "github-actions[bot]";
const summary = (await all(`/issues?state=all&creator=${encodeURIComponent(bot)}`)).find(
  (i) => i.title === REPORT_TITLE && !i.pull_request,
);
const lacking = (await all("/issues?state=open"))
  .filter((i) => !i.pull_request && i.number !== summary?.number)
  .map((i) => ({
    number: i.number,
    missing: missingOf(groups, { labels: i.labels.map((l) => l.name), milestone: i.milestone }),
  }))
  .filter((i) => i.missing.length)
  .sort((a, b) => a.number - b.number);

const body = reportBody(lacking, groups);
console.log(body);
if (dryRun) process.exit(0);

if (!lacking.length) {
  if (summary?.state === "open") {
    await api("PATCH", `/issues/${summary.number}`, { body, state: "closed" });
    console.log(`#${summary.number} closed: nothing missing`);
  }
} else if (!summary) {
  const created = await api("POST", "/issues", { title: REPORT_TITLE, body });
  console.log(`#${created.number} opened`);
} else {
  await api("PATCH", `/issues/${summary.number}`, { body, state: "open" });
  console.log(`#${summary.number} updated`);
}

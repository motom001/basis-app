// Syncs the labels of a repository: basis-app's shared groups plus the repository's own
// .github/labels.yml. Creates missing labels, updates colour and description, renames labels listed
// under "aliases". Labels in neither file are left alone.
//
// Usage: GITHUB_TOKEN=… GITHUB_REPOSITORY=owner/repo \
//   node scripts/sync-labels.mjs [--own <file>] [--shared <file>] [--dry-run]
// --own defaults to .github/labels.yml of the working directory; without --shared the own file stands
// alone (basis-app itself).
import { readFileSync } from "node:fs";
import { fromEnv } from "./github.mjs";
import { checkLabels, mergeLabels, parseLabels } from "./labels.mjs";

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const dryRun = process.argv.includes("--dry-run");
const read = (file) => parseLabels(readFileSync(file, "utf8"));
const sharedFile = arg("--shared");
const { labels, groups } = mergeLabels(
  read(arg("--own") ?? ".github/labels.yml"),
  sharedFile ? read(sharedFile) : undefined,
);
const problems = checkLabels({ labels, groups });
if (problems.length) throw new Error(`The label files are not in order:\n${problems.join("\n")}`);

const { api, all } = fromEnv();
const existing = new Map((await all("/labels")).map((l) => [l.name, l]));

for (const label of labels) {
  const current =
    existing.get(label.name) ?? label.aliases.map((a) => existing.get(a)).find(Boolean);
  if (!current) {
    console.log(`create ${label.name}`);
    if (!dryRun)
      await api("POST", "/labels", {
        name: label.name,
        color: label.color,
        description: label.description ?? "",
      });
  } else if (
    current.name !== label.name ||
    current.color !== label.color ||
    (current.description ?? "") !== (label.description ?? "")
  ) {
    console.log(`update ${current.name} → ${label.name}`);
    if (!dryRun)
      await api("PATCH", `/labels/${encodeURIComponent(current.name)}`, {
        new_name: label.name,
        color: label.color,
        description: label.description ?? "",
      });
  }
}
console.log(`${labels.length} labels checked${dryRun ? " (dry run)" : ""}`);

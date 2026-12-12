// Syncs .github/labels.yml to the repository labels: creates missing ones, updates colour and
// description, renames labels listed under "aliases". Labels not in the file are left alone.
// No dependencies: the file uses one flow mapping per line, which this reads.
//
// Usage: GITHUB_TOKEN=… GITHUB_REPOSITORY=owner/repo node scripts/sync-labels.mjs [--dry-run]
import { readFileSync } from "node:fs";

const dryRun = process.argv.includes("--dry-run");
const token = process.env.GITHUB_TOKEN;
const repo = process.env.GITHUB_REPOSITORY;
if (!token || !repo) throw new Error("GITHUB_TOKEN and GITHUB_REPOSITORY are needed");

/** One label per line: - {name: "…", color: "…", description: "…", aliases: ["…"]} */
export function parseLabels(text) {
  const labels = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("- {")) continue;
    const field = (key) => trimmed.match(new RegExp(`${key}: "([^"]*)"`))?.[1];
    const aliases = [
      ...(trimmed.match(/aliases: \[([^\]]*)\]/)?.[1] ?? "").matchAll(/"([^"]*)"/g),
    ].map((m) => m[1]);
    const name = field("name");
    const color = field("color");
    if (!name || !color) throw new Error(`Cannot read: ${trimmed}`);
    labels.push({ name, color, description: field("description") ?? "", aliases });
  }
  return labels;
}

async function api(method, path, body) {
  const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/vnd.github+json",
      "user-agent": "basis-app-label-sync",
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok && res.status !== 404)
    throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.status === 404 ? null : res.json();
}

const wanted = parseLabels(readFileSync(new URL("../.github/labels.yml", import.meta.url), "utf8"));
const existing = new Map();
for (let page = 1; ; page++) {
  const batch = await api("GET", `/labels?per_page=100&page=${page}`);
  for (const l of batch) existing.set(l.name, l);
  if (batch.length < 100) break;
}

for (const label of wanted) {
  const current =
    existing.get(label.name) ?? label.aliases.map((a) => existing.get(a)).find(Boolean);
  const body = { new_name: label.name, color: label.color, description: label.description };
  if (!current) {
    console.log(`create ${label.name}`);
    if (!dryRun)
      await api("POST", "/labels", {
        name: label.name,
        color: label.color,
        description: label.description,
      });
  } else if (
    current.name !== label.name ||
    current.color !== label.color ||
    (current.description ?? "") !== label.description
  ) {
    console.log(`update ${current.name} → ${label.name}`);
    if (!dryRun) await api("PATCH", `/labels/${encodeURIComponent(current.name)}`, body);
  }
}

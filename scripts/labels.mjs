// Reads the label files of the family (.github/labels.yml). basis-app's file holds the shared groups
// (type, size, severity, status …); an app's file holds only its own labels (persona:*, package:* and
// groups of its own) and takes the rest from basis-app. No dependencies: one flow mapping per line.
//
//   - {group: "size", exclusive: true, required: true}   a group: once, before its labels
//   - {name: "size:S", color: "…", description: "…", aliases: ["small"]}
//
// A label belongs to the group before its first ":". Group fields:
//   exclusive  an issue keeps only one label of the group (labels-exclusive.yml)
//   required   every open issue needs one label of the group (labels-report.yml)
//   own        each repository lists its own labels of the group; they are not shared

const flag = (line, key) => new RegExp(`\\b${key}: true\\b`).test(line);
const field = (line, key) => line.match(new RegExp(`\\b${key}: "([^"]*)"`))?.[1];

/** Parses one label file into its groups and labels. */
export function parseLabels(text) {
  const groups = [];
  const labels = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line.startsWith("- {")) continue;
    const group = field(line, "group");
    if (group) {
      groups.push({
        group,
        exclusive: flag(line, "exclusive"),
        required: flag(line, "required"),
        own: flag(line, "own"),
      });
      continue;
    }
    const name = field(line, "name");
    if (!name) throw new Error(`Cannot read: ${line}`);
    const aliases = [
      ...(line.match(/aliases: \[([^\]]*)\]/)?.[1] ?? "").matchAll(/"([^"]*)"/g),
    ].map((m) => m[1]);
    labels.push({
      name,
      color: field(line, "color"),
      description: field(line, "description"),
      aliases,
    });
  }
  return { groups, labels };
}

export const groupOf = (name) => (name.includes(":") ? name.slice(0, name.indexOf(":")) : "");

/**
 * The labels of one repository: the shared ones of basis-app (without the groups marked "own") and its
 * own. An own entry that names a shared label only adds aliases, so an app renames its old labels
 * without changing colour or description. Without `shared`, the own file stands alone (basis-app itself).
 */
export function mergeLabels(own, shared) {
  const groups = new Map();
  for (const g of [...(shared?.groups ?? []), ...own.groups]) groups.set(g.group, g);
  const ownGroups = new Set((shared?.groups ?? []).filter((g) => g.own).map((g) => g.group));
  const labels = new Map();
  for (const l of shared?.labels ?? []) {
    if (!ownGroups.has(groupOf(l.name))) labels.set(l.name, { ...l, aliases: [...l.aliases] });
  }
  for (const l of own.labels) {
    const known = labels.get(l.name);
    if (known) known.aliases = [...new Set([...known.aliases, ...l.aliases])];
    else labels.set(l.name, { ...l, aliases: [...l.aliases] });
  }
  return { groups: [...groups.values()], labels: [...labels.values()] };
}

/** What is wrong with a merged label set: missing colours, unknown groups, names given twice. */
export function checkLabels({ groups, labels }) {
  const problems = [];
  const known = new Set(groups.map((g) => g.group));
  const seen = new Map();
  for (const l of labels) {
    if (!/^[0-9a-f]{6}$/.test(l.color ?? "")) problems.push(`${l.name}: colour missing or not hex`);
    const group = groupOf(l.name);
    if (group && !known.has(group)) problems.push(`${l.name}: group "${group}" is not declared`);
    for (const n of [l.name, ...l.aliases]) {
      if (seen.has(n)) problems.push(`${n}: named by ${seen.get(n)} and ${l.name}`);
      seen.set(n, l.name);
    }
  }
  for (const g of groups) {
    if (!g.own && !labels.some((l) => groupOf(l.name) === g.group))
      problems.push(`group "${g.group}" has no labels`);
  }
  return problems;
}

/**
 * The labels to remove so that an issue keeps one label per exclusive group: the one labeled last.
 * `order` names labels in the order they were put on the issue (later is newer); several runs may be
 * cancelled in between, so every group is looked at, not only the label of this run.
 */
export function exclusiveRemovals(groups, current, order) {
  const exclusive = new Set(groups.filter((g) => g.exclusive).map((g) => g.group));
  const newest = (name) => order.lastIndexOf(name);
  const remove = [];
  for (const group of exclusive) {
    const present = current.filter((n) => groupOf(n) === group);
    if (present.length < 2) continue;
    const keep = present.reduce((a, b) => (newest(b) > newest(a) ? b : a));
    remove.push(...present.filter((n) => n !== keep));
  }
  return remove;
}

/** What an issue lacks: one label of each required group, and a milestone. */
export function missingOf(groups, issue) {
  const missing = groups
    .filter((g) => g.required && !issue.labels.some((n) => groupOf(n) === g.group))
    .map((g) => g.group);
  if (!issue.milestone) missing.push("milestone");
  return missing;
}

export const REPORT_TITLE = "Issues with missing labels";

/** The body of the summary issue (labels-report.yml). */
export function reportBody(lacking, groups) {
  const required = groups.filter((g) => g.required).map((g) => g.group);
  const intro =
    `Open issues without a label of each required group (${required.join(", ")}) or without a milestone. ` +
    "Updated weekly by the workflow `labels-report.yml` of basis-app; closed when nothing is missing.";
  if (!lacking.length) return `${intro}\n\nNothing is missing.\n`;
  const lines = lacking.map((i) => `- [ ] #${i.number}: ${i.missing.join(", ")}`);
  return `${intro}\n\n${lacking.length} open issue(s) lack something:\n\n${lines.join("\n")}\n`;
}

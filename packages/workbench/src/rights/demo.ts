/** A made-up home for tests, screenshots and the README of the rights matrix (#198): no real data. */
import type { Level, MatrixCell, MatrixRow, RightsAnswer } from "./matrix.js";

const tool = (
  name: string,
  en: string,
  de: string,
  kind: "read" | "write" = "read",
): Omit<MatrixRow, "parent" | "depth"> => ({
  name,
  kind: "tool",
  title: { en, de },
  toolKind: kind,
  default: kind === "read" ? "read" : "confirm",
});
const group = (name: string, en: string, de = en): Omit<MatrixRow, "parent" | "depth"> => ({
  name,
  kind: "group",
  title: { en, de },
});

const ROWS: MatrixRow[] = [
  group("docker", "Docker"),
  group("docker.containers", "Containers", "Container"),
  tool("docker.containers.list", "List containers", "Container auflisten"),
  tool("docker.containers.logs", "Read logs", "Logs lesen"),
  tool("docker.containers.restart", "Restart a container", "Container neu starten", "write"),
  group("docker.images", "Images"),
  tool("docker.images.list", "List images", "Images auflisten"),
  group("home-assistant", "Home Assistant"),
  group("home-assistant.lights", "Lights", "Licht"),
  tool("home-assistant.lights.state", "See the lights", "Licht ansehen"),
  tool("home-assistant.lights.turn_on", "Turn a light on", "Licht einschalten", "write"),
  group("omada", "Omada network", "Omada-Netzwerk"),
  group("omada.clients", "Devices", "Geräte"),
  tool("omada.clients.list", "List devices", "Geräte auflisten"),
  // Reaches far: locked for AI assistants until allowed (#344); Claude may already.
  {
    ...tool(
      "omada.clients.scan",
      "Search the network for devices",
      "Netzwerk nach Geräten durchsuchen",
    ),
    assistant: "none" as const,
  },
].map((r) => {
  const parts = r.name.split(".");
  return {
    ...r,
    depth: parts.length - 1,
    parent: parts.length > 1 ? parts.slice(0, -1).join(".") : null,
  };
});

const SET: Record<string, Record<string, Level>> = {
  "connection-default": { docker: "read", "home-assistant": "read", omada: "read" },
  "connection:demo-claude": {
    "docker.containers": "confirm",
    omada: "read",
    "omada.clients.scan": "read",
  },
  "connection:demo-other": { docker: "none" },
  "key:demo-dashboard": { omada: "none" },
  "key:demo-script": { docker: "read" },
};

/** What each made-up API key allows before its own cells (#321). */
const KEY_CAP: Record<string, Level> = { "key:demo-dashboard": "read", "key:demo-script": "write" };

/** Cells computed like the server does, so the demo stays consistent. */
function cells(): Record<string, Record<string, MatrixCell>> {
  const look = (column: string, row: string): Level | null => {
    const parts = row.split(".");
    for (let i = parts.length; i > 0; i--) {
      const level = SET[column]?.[parts.slice(0, i).join(".")];
      if (level) return level;
    }
    return null;
  };
  const out: Record<string, Record<string, MatrixCell>> = {};
  const rank = ["none", "read", "confirm", "write"];
  for (const column of Object.keys(SET)) {
    out[column] = {};
    const assistant = column.startsWith("connection");
    for (const row of ROWS) {
      const set = SET[column]?.[row.name] ?? null;
      const own = look(column, row.name);
      const lifted =
        column.startsWith("connection:") && !own && !!SET["connection-default"]?.[row.name];
      const fallback = column.startsWith("connection:")
        ? (look("connection-default", row.name) ?? "read")
        : column === "connection-default"
          ? "read"
          : (KEY_CAP[column] ?? row.default ?? null);
      let effective = own ?? fallback;
      // Locked for AI assistants (#344): their columns inherit at most the tool's level for them.
      if (assistant && !set && !lifted && row.assistant && effective)
        effective =
          rank.indexOf(row.assistant) < rank.indexOf(effective) ? row.assistant : effective;
      out[column][row.name] = { set, effective };
    }
  }
  return out;
}

export const DEMO_RIGHTS: RightsAnswer = {
  levels: ["none", "read", "confirm", "write"],
  connectionDefault: "read",
  rows: ROWS,
  columns: [
    { key: "connection-default", kind: "connection-default", title: "connection-default" },
    {
      key: "connection:demo-claude",
      kind: "connection",
      title: "Claude",
      host: "claude.ai",
      account: { id: "demo-alex", name: "Alex Demo" },
      scopes: ["mcp:read", "mcp:write"],
      createdAt: Date.UTC(2026, 11, 1, 9),
      lastUsedAt: Date.UTC(2026, 11, 12, 18, 30),
    },
    {
      key: "connection:demo-other",
      kind: "connection",
      title: "Demo assistant",
      host: "assistant.example",
      account: { id: "demo-alex", name: "Alex Demo" },
      scopes: ["mcp:read"],
      createdAt: Date.UTC(2026, 11, 10, 9),
      lastUsedAt: null,
    },
    {
      key: "key:demo-dashboard",
      kind: "key",
      title: "Wall dashboard",
      account: { id: "demo-alex", name: "Alex Demo" },
      keyLevel: "read",
      tool: null,
      expiresAt: null,
      createdAt: Date.UTC(2026, 10, 20, 9),
      lastUsedAt: Date.UTC(2026, 11, 12, 19, 5),
      cap: "read",
    },
    {
      key: "key:demo-script",
      kind: "key",
      title: "Backup script",
      account: { id: "demo-alex", name: "Alex Demo" },
      keyLevel: "write",
      tool: null,
      expiresAt: Date.UTC(2027, 2, 1),
      createdAt: Date.UTC(2026, 11, 2, 9),
      lastUsedAt: null,
      cap: "write",
    },
  ],
  cells: cells(),
  keys: [
    {
      id: "key:demo-dashboard",
      title: "Wall dashboard",
      account: { id: "demo-alex", name: "Alex Demo" },
    },
    {
      id: "key:demo-script",
      title: "Backup script",
      account: { id: "demo-alex", name: "Alex Demo" },
    },
  ],
};

type DemoRules = NonNullable<RightsAnswer["rules"]>;

/**
 * Made-up read rules for the demo home (ADR 0003): Docker only for containers, logs only for Claude;
 * Home Assistant for everyone but the demo assistant; Omada devices only for Claude.
 */
export function demoReadRules(de = false): DemoRules {
  const name = (en: string, german: string) => (de ? german : en);
  return {
    docker: {
      standard: { R: false },
      rules: [
        {
          id: "r1",
          name: name("Assistants may see containers", "KI-Assistenten dürfen Container sehen"),
          when: [{ kind: "tool", value: "docker.containers" }],
          does: { R: "grant" },
        },
        {
          id: "r2",
          name: name("Logs only for Claude", "Logs nur für Claude"),
          when: [
            { kind: "tool", value: "docker.containers.logs" },
            { kind: "app", value: "demo-claude", not: true },
          ],
          does: { R: "deny" },
          stop: true,
        },
        {
          id: "r3",
          name: name("Claude may read everything", "Claude darf alles lesen"),
          when: [{ kind: "app", value: "demo-claude" }],
          does: { R: "grant" },
        },
      ],
    },
    "home-assistant": {
      standard: { R: true },
      rules: [
        {
          id: "r4",
          name: name("Demo assistant stays out of the house", "Demo-Assistent nicht ins Haus"),
          when: [{ kind: "app", value: "demo-other" }],
          does: { R: "deny" },
        },
      ],
    },
    omada: {
      standard: { R: false },
      rules: [
        {
          id: "r5",
          name: name("Claude may see devices", "Claude darf Geräte sehen"),
          when: [
            { kind: "app", value: "demo-claude" },
            { kind: "tool", value: "omada.clients" },
          ],
          does: { R: "grant" },
        },
      ],
    },
  };
}

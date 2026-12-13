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
].map((r) => {
  const parts = r.name.split(".");
  return {
    ...r,
    depth: parts.length - 1,
    parent: parts.length > 1 ? parts.slice(0, -1).join(".") : null,
  };
});

const SET: Record<string, Record<string, Level>> = {
  "connection-default": { docker: "read", "home-assistant": "read", omada: "none" },
  "connection:demo-claude": { "docker.containers": "confirm", omada: "read" },
  "connection:demo-other": { docker: "none" },
  "role:person": {},
  "role:admin": {},
};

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
  for (const column of Object.keys(SET)) {
    out[column] = {};
    for (const row of ROWS) {
      const own = look(column, row.name);
      const fallback = column.startsWith("connection:")
        ? (look("connection-default", row.name) ?? "read")
        : column === "connection-default"
          ? "read"
          : (row.default ?? null);
      out[column][row.name] = { set: SET[column]?.[row.name] ?? null, effective: own ?? fallback };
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
    { key: "role:person", kind: "role", title: "person" },
    { key: "role:admin", kind: "role", title: "admin" },
  ],
  cells: cells(),
};

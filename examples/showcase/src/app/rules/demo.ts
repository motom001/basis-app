/** A made-up home for the rules mockup (ADR 0003): no real data. */
import type { HomeRight, RuleSet } from "./engine.js";

export interface Title {
  readonly en: string;
  readonly de: string;
}

export interface DemoApp {
  readonly id: string;
  readonly title: Title;
  readonly host?: string;
}

export interface DemoNode {
  readonly name: string;
  readonly title: Title;
  readonly children?: readonly DemoNode[];
}

/** A system with its groups and read tools, and its own rule set. */
export interface DemoSystem extends DemoNode {
  readonly rules: RuleSet<HomeRight>;
}

type DemoRule = Omit<RuleSet<HomeRight>["rules"][number], "name"> & { readonly name: Title };

export const NEW_APP = "new";

export const DEMO_APPS: readonly DemoApp[] = [
  { id: "demo-claude", title: { en: "Claude", de: "Claude" }, host: "claude.ai" },
  {
    id: "demo-other",
    title: { en: "Demo assistant", de: "Demo-Assistent" },
    host: "assistant.example",
  },
  { id: NEW_APP, title: { en: "New app", de: "Neue App" } },
];

const t = (name: string, en: string, de = en, children?: DemoNode[]): DemoNode =>
  children ? { name, title: { en, de }, children } : { name, title: { en, de } };

const SYSTEMS: readonly (DemoNode & {
  readonly rules: {
    readonly standard: RuleSet<HomeRight>["standard"];
    readonly rules: readonly DemoRule[];
  };
})[] = [
  {
    ...t("docker", "Docker", "Docker", [
      t("docker.containers", "Containers", "Container", [
        t("docker.containers.list", "List containers", "Container auflisten"),
        t("docker.containers.logs", "Read logs", "Logs lesen"),
      ]),
      t("docker.images", "Images", "Images", [
        t("docker.images.list", "List images", "Images auflisten"),
      ]),
    ]),
    rules: {
      standard: { R: false },
      rules: [
        {
          id: "r1",
          name: {
            en: "Assistants may see containers",
            de: "KI-Assistenten dürfen Container sehen",
          },
          when: [{ kind: "tool", value: "docker.containers" }],
          does: { R: "grant" },
        },
        {
          id: "r2",
          name: { en: "Logs only for Claude", de: "Logs nur für Claude" },
          when: [
            { kind: "tool", value: "docker.containers.logs" },
            { kind: "app", value: "demo-claude", not: true },
          ],
          does: { R: "deny" },
          stop: true,
        },
        {
          id: "r3",
          name: { en: "Claude may read everything", de: "Claude darf alles lesen" },
          when: [{ kind: "app", value: "demo-claude" }],
          does: { R: "grant" },
        },
      ],
    },
  },
  {
    ...t("home-assistant", "Home Assistant", "Home Assistant", [
      t("home-assistant.lights", "Lights", "Licht", [
        t("home-assistant.lights.state", "See the lights", "Licht ansehen"),
      ]),
      t("home-assistant.climate", "Climate", "Klima", [
        t("home-assistant.climate.temperature", "Read temperatures", "Temperaturen lesen"),
      ]),
    ]),
    rules: {
      standard: { R: true },
      rules: [
        {
          id: "r4",
          name: {
            en: "Demo assistant stays out of the house",
            de: "Demo-Assistent nicht ins Haus",
          },
          when: [{ kind: "app", value: "demo-other" }],
          does: { R: "deny" },
        },
      ],
    },
  },
  {
    // A package with several instances (ADR 0004): each instance is a group `wallbox.@<id>`.
    ...t("wallbox", "Demo wallbox", "Demo-Wallbox", [
      t("wallbox.@garage", "Instance: Garage", "Instanz: Garage", [
        t("wallbox.@garage.status", "Read the state", "Zustand lesen"),
        t("wallbox.@garage.sessions.list", "List charging sessions", "Ladevorgänge auflisten"),
      ]),
      t("wallbox.@carport", "Instance: Carport", "Instanz: Carport", [
        t("wallbox.@carport.status", "Read the state", "Zustand lesen"),
        t("wallbox.@carport.sessions.list", "List charging sessions", "Ladevorgänge auflisten"),
      ]),
    ]),
    rules: {
      standard: { R: true },
      rules: [
        {
          id: "r6",
          name: {
            en: "Demo assistant only in the garage",
            de: "Demo-Assistent nur in der Garage",
          },
          when: [
            { kind: "app", value: "demo-other" },
            { kind: "tool", value: "wallbox.@carport" },
          ],
          does: { R: "deny" },
        },
        {
          id: "r7",
          name: { en: "New apps see no wallbox", de: "Neue Apps sehen keine Wallbox" },
          when: [{ kind: "app", value: "new" }],
          does: { R: "deny" },
        },
      ],
    },
  },
  {
    ...t("omada", "Omada network", "Omada-Netzwerk", [
      t("omada.clients", "Devices", "Geräte", [
        t("omada.clients.list", "List devices", "Geräte auflisten"),
      ]),
      t("omada.wifi", "Wi-Fi", "WLAN", [
        t("omada.wifi.passwords", "Read Wi-Fi passwords", "WLAN-Passwörter lesen"),
      ]),
    ]),
    rules: {
      standard: { R: false },
      rules: [
        {
          id: "r5",
          name: { en: "Claude may see devices", de: "Claude darf Geräte sehen" },
          when: [
            { kind: "app", value: "demo-claude" },
            { kind: "tool", value: "omada.clients" },
          ],
          does: { R: "grant" },
        },
      ],
    },
  },
];

/** The demo home with the rule names in one language (a real rule has one name, as typed). */
export function demoSystems(de: boolean): DemoSystem[] {
  return SYSTEMS.map((system) => ({
    ...system,
    rules: {
      ...system.rules,
      rules: system.rules.rules.map((r) => ({ ...r, name: de ? r.name.de : r.name.en })),
    },
  }));
}

/** Every tool (leaf) below a node, in order. */
export function toolsOf(node: DemoNode): DemoNode[] {
  return node.children ? node.children.flatMap(toolsOf) : [node];
}

/** Every group and tool below a node, with its depth below the system. */
export function nodesOf(node: DemoNode, depth = 0): { node: DemoNode; depth: number }[] {
  return (node.children ?? []).flatMap((c) => [{ node: c, depth }, ...nodesOf(c, depth + 1)]);
}

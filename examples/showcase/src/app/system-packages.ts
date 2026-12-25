/**
 * The made-up packages that bring the systems of the rights matrix (ADR 0003): Docker, Home Assistant,
 * Omada and a wallbox with several instances (ADR 0004). The overview links each system to its package. No real data.
 */
import { DEMO_INSTALLED } from "@basis-app/workbench/demo";

type Installed = (typeof DEMO_INSTALLED)[number];

const base = DEMO_INSTALLED.find((p) => p.id === "rooms_basic") ?? DEMO_INSTALLED[0]!;

const system = (id: string, name: string, de: string, aboutDe: string): Installed => ({
  ...base,
  id,
  name,
  de: { name: de, description: aboutDe },
  version: "0.1.0",
  chosen: true,
});

export const SYSTEM_PACKAGES: readonly Installed[] = [
  system("docker", "Docker", "Docker", "Container und Images des Docker-Hosts."),
  system(
    "home-assistant",
    "Home Assistant",
    "Home Assistant",
    "Licht und Klima aus Home Assistant.",
  ),
  {
    ...system(
      "wallbox",
      "Demo wallbox",
      "Demo-Wallbox",
      "Zustand und Ladevorgänge der Wallboxen, je Gerät eine Verbindung.",
    ),
    instances: "many",
  },
  system("omada", "Omada network", "Omada-Netzwerk", "Geräte und WLAN des Omada-Controllers."),
];

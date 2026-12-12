/**
 * Made-up areas of a demo app for tests, screenshots and the README: no real data. A household
 * app with packages, accounts, a backup, a region and a log, plus one area of its own ("rooms").
 */
import { createAreaList, type AreaDefinition } from "../areas.js";
import type { Dictionary } from "../texts/texts.js";
import { DESIGNS_AREA } from "../designs.js";

export const DEMO_AREAS: readonly AreaDefinition[] = [
  {
    path: "packages",
    group: "build",
    middle: true,
    counter: "packages",
    onTheGo: 4,
    help: "packages",
  },
  {
    path: "tours",
    group: "build",
    from: "business",
    middle: true,
    counter: "tours",
    easierOnDesk: true,
  },
  { path: "rooms", group: "home", middle: true, counter: "rooms", easierOnDesk: true },
  { path: "accounts", group: "accounts", middle: true, counter: "accounts", onTheGo: 3 },
  { path: "sign-in", group: "accounts", from: "household" },
  { path: "backup", group: "data", onTheGo: 1, help: "backup" },
  { path: "region", group: "settings" },
  DESIGNS_AREA,
  { path: "log", group: "maintenance", from: "household", middle: true },
  { path: "health", group: "maintenance", onTheGo: 2, help: "health" },
];

export const DEMO_TEXTS: Readonly<Record<"de" | "en", Dictionary>> = {
  en: {
    "workbench.group.home": "Your home",
    "workbench.area.packages.name": "Packages",
    "workbench.area.packages.when": "install ready-made parts",
    "workbench.area.tours.name": "Tours",
    "workbench.area.tours.when": "short guided tours of the real screens",
    "workbench.area.rooms.name": "Rooms",
    "workbench.area.rooms.when": "the rooms of the demo house",
    "workbench.area.accounts.name": "Accounts",
    "workbench.area.accounts.when": "create accounts and roles",
    "workbench.area.sign-in.name": "Sign-in protection",
    "workbench.area.sign-in.when": "require a second factor, locked addresses",
    "workbench.area.backup.name": "Backup",
    "workbench.area.backup.when": "set up, check and restore backups",
    "workbench.area.backup.also": "Restore|Restoring",
    "workbench.area.region.name": "Region",
    "workbench.area.region.when": "country, time zone and formats",
    "workbench.area.log.name": "Log",
    "workbench.area.log.when": "read the technical log",
    "workbench.area.health.name": "System health",
    "workbench.area.health.when": "storage, load, version and updates",
  },
  de: {
    "workbench.group.home": "Dein Zuhause",
    "workbench.area.packages.name": "Pakete",
    "workbench.area.packages.when": "fertige Teile installieren",
    "workbench.area.tours.name": "Rundgänge",
    "workbench.area.tours.when": "kurze Führungen an der echten Oberfläche",
    "workbench.area.rooms.name": "Räume",
    "workbench.area.rooms.when": "die Räume des Demo-Hauses",
    "workbench.area.accounts.name": "Konten",
    "workbench.area.accounts.when": "Konten und Rollen anlegen",
    "workbench.area.sign-in.name": "Anmeldeschutz",
    "workbench.area.sign-in.when": "zweiten Faktor vorschreiben, gesperrte Adressen",
    "workbench.area.backup.name": "Sicherung",
    "workbench.area.backup.when": "Sicherungen einrichten, prüfen und zurückspielen",
    "workbench.area.backup.also": "Wiederherstellen|Wiederherstellung",
    "workbench.area.region.name": "Region",
    "workbench.area.region.when": "Land, Zeitzone und Formate",
    "workbench.area.log.name": "Protokoll",
    "workbench.area.log.when": "das technische Protokoll lesen",
    "workbench.area.health.name": "Systemzustand",
    "workbench.area.health.when": "Speicherplatz, Auslastung, Version und Updates",
  },
};

export const demoAreaList = () =>
  createAreaList({
    groups: ["build", "home", "accounts", "data", "settings", "maintenance"],
    areas: DEMO_AREAS,
    moved: { restore: "backup" },
  });

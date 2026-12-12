/**
 * Made-up tours, tips and anchor points of the demo house, for tests, screenshots and the README:
 * no real data.
 */
import type { Anchor } from "./discover.js";
import type { PackageSource } from "./server.js";

export const DEMO_ANCHORS: readonly Anchor[] = [
  { anchor: "workbench.nav", page: "/workbench", description: "Areas of the Workbench" },
  { anchor: "workbench.search", page: "/workbench", description: "Find an area" },
  { anchor: "backup.plan", page: "/workbench/backup", description: "Schedule of the backup" },
  { anchor: "backup.trial", page: "/workbench/backup", description: "Trial restore" },
  { anchor: "rooms.list", page: "/rooms", description: "The rooms of the house" },
  { anchor: "rooms.new", page: "/rooms", description: "Add a room" },
  { anchor: "room.tab:<key>", description: "A tab of an open room" },
];

const t = (en: string, de: string) => ({ en, de });

/** The app's own: a first look at the Workbench, and two tips. */
export const DEMO_APP_TOURS = [
  {
    key: "workbench",
    start: "firstVisit",
    page: "/workbench",
    for: "admins",
    title: t("The Workbench", "Die Werkbank"),
    description: t("Where you set up the house app.", "Wo du die Haus-App einrichtest."),
    end: t(
      "You find this tour again under Discover.",
      "Diesen Rundgang findest du unter Entdecken wieder.",
    ),
    steps: [
      {
        key: "areas",
        title: t("Areas", "Bereiche"),
        text: t(
          "Every task has its area, grouped from building to maintenance.",
          "Jede Aufgabe hat ihren Bereich, gruppiert vom Aufbauen bis zur Wartung.",
        ),
        target: "workbench.nav",
        place: t("The list on the left.", "Die Liste links."),
      },
      {
        key: "search",
        title: t("Find", "Finden"),
        text: t("Type what you need, e.g. backup.", "Tipp ein, was du brauchst, etwa Sicherung."),
        target: "workbench.search",
        place: t("Above the areas.", "Über den Bereichen."),
      },
    ],
  },
];

export const DEMO_APP_TIPS = [
  {
    key: "search_areas",
    text: t(
      "Type a word in the Workbench search to jump to any area.",
      "Tipp ein Wort in die Suche der Werkbank, um zu jedem Bereich zu springen.",
    ),
    target: "workbench.search",
    area: "workbench",
    for: "admins",
  },
  {
    key: "trial_restore",
    text: t(
      "A trial restore shows that your backup really works.",
      "Eine Probewiederherstellung zeigt, dass deine Sicherung wirklich funktioniert.",
    ),
    target: "backup.trial",
    area: "backup",
    for: "admins",
  },
];

/** A made-up package with a tour offered after installing and a tip. */
export const DEMO_PACKAGE: PackageSource = {
  id: "rooms-plus",
  name: "Rooms plus",
  version: "1.2.0",
  installed: "2026-12-10T09:00:00Z",
  updated: null,
  previous: null,
  tours: [
    {
      key: "rooms",
      start: "afterInstall",
      title: t("Rooms at a glance", "Räume im Überblick"),
      description: t("Where the rooms of the house are.", "Wo die Räume des Hauses sind."),
      steps: [
        {
          key: "list",
          title: t("All rooms", "Alle Räume"),
          text: t(
            "Every room of the house, floor by floor.",
            "Jeder Raum des Hauses, Stockwerk für Stockwerk.",
          ),
          target: "rooms.list",
          place: t("In the middle.", "In der Mitte."),
        },
        {
          key: "new",
          title: t("Add a room", "Raum anlegen"),
          text: t(
            "Here you add the cellar or the garden house.",
            "Hier legst du den Keller oder das Gartenhaus an.",
          ),
          target: "rooms.new",
          place: t("Above the list.", "Über der Liste."),
        },
      ],
    },
  ],
  tips: [
    {
      key: "tour",
      text: t("Take the short tour of the rooms.", "Mach den kurzen Rundgang durch die Räume."),
      tour: "rooms",
    },
  ],
};

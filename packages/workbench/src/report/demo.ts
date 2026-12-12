/** Made-up reports of the demo house, for tests, screenshots and the README: no real data. */
import type { MyReport, Report, TechnicalDetails } from "./report.js";

export const DEMO_DETAILS: TechnicalDetails = {
  app: { name: "Demo", version: "0.42.0", commit: "3f9c2a1d0b" },
  packages: [{ id: "demo-weather", version: "1.2.0" }],
  browser: "Firefox 133",
  device: "Linux",
  screen: "1920 × 1080 @1",
  window: "1400 × 900",
  language: "de-DE",
  timeZone: "Europe/Berlin",
  pages: ["/rooms", "/rooms/:id", "/rooms/:id/edit"],
  errors: [
    {
      name: "TypeError",
      message: "Cannot read properties of undefined (reading 'floor')",
      area: "rooms",
    },
  ],
};

export const DEMO_REPORTS: readonly Report[] = [
  {
    id: "r-7d1e4a90c2",
    account: "demo-anna",
    created: "2026-12-12T08:47:00Z",
    text: "Beim Speichern des Raums „Wohnzimmer“ bleibt die Seite leer. Nach dem Neuladen ist die Änderung aber da.",
    details: DEMO_DETAILS,
    images: [{ nr: 1, name: "leere-seite.png", type: "image/png", size: 48211 }],
    done: null,
    doneBy: null,
  },
  {
    id: "r-2b8f61d3e5",
    account: "demo-ben",
    created: "2026-12-11T19:12:00Z",
    text: "Die Wettervorhersage zeigt seit gestern nur Striche.",
    details: { ...DEMO_DETAILS, pages: ["/", "/weather"], errors: [] },
    images: [],
    done: null,
    doneBy: null,
  },
  {
    id: "r-9c0a5e7f14",
    account: "demo-anna",
    created: "2026-12-08T07:30:00Z",
    text: "Der Knopf „Alle Lichter aus“ reagiert auf dem Handy erst beim zweiten Tippen.",
    details: { ...DEMO_DETAILS, device: "iOS, touch", browser: "Safari 18", errors: [] },
    images: [],
    done: "2026-12-09T10:00:00Z",
    doneBy: "demo-admin",
  },
];

export const DEMO_MY_REPORTS: readonly MyReport[] = [
  {
    id: "r-7d1e4a90c2",
    created: "2026-12-12T08:47:00Z",
    beginning:
      "Beim Speichern des Raums „Wohnzimmer“ bleibt die Seite leer. Nach dem Neuladen ist die Änderung aber da.",
    done: null,
  },
  {
    id: "r-9c0a5e7f14",
    created: "2026-12-08T07:30:00Z",
    beginning: "Der Knopf „Alle Lichter aus“ reagiert auf dem Handy erst beim zweiten Tippen.",
    done: "2026-12-09T10:00:00Z",
  },
  {
    id: "r-1a2b3c4d5e",
    created: "2026-11-20T16:05:00Z",
    beginning: null,
    done: "2026-11-21T09:00:00Z",
  },
];

/** Names of the demo accounts. */
export const DEMO_NAMES: Readonly<Record<string, string>> = {
  "demo-anna": "Anna Beispiel",
  "demo-ben": "Ben Muster",
  "demo-admin": "Verwaltung",
};

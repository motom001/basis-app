/**
 * What the website of the family says (#598): the apps, the packages of basis-app and how they hang
 * together. Every text stands here in German and English; build.mjs makes the pages from it.
 *
 * Only public repositories, and nothing about private ones: this file and the pages are public.
 * The versions of the packages are not here, build.mjs reads them from packages/<id>/package.json.
 */

/** When somebody last compared the apps below with their repositories. */
export const checked = "2026-12-31";

const github = "https://github.com/motom001/";
const pages = "https://motom001.github.io/";
export const links = {
  repository: `${github}basis-app`,
  // From the top of the website: both are published together (pages.mjs).
  showcase: "showcase/",
  guide: {
    de: `${github}basis-app/blob/main/docs/guides/build-an-app.de.md`,
    en: `${github}basis-app/blob/main/docs/guides/build-an-app.md`,
  },
  docs: {
    de: `${github}basis-app/blob/main/docs/README.de.md`,
    en: `${github}basis-app/blob/main/docs/README.md`,
  },
  rules: {
    de: `${github}basis-app/blob/main/AGENTS.de.md`,
    en: `${github}basis-app/blob/main/AGENTS.md`,
  },
  licence: `${github}basis-app/blob/main/LICENSE`,
};

/**
 * The packages an app stands on, as layers from the ground down: the most used one on top.
 * `create` starts an app and is no part of it afterwards, so it is no layer.
 */
export const layers = [
  {
    id: "ui",
    short: { de: "Oberfläche", en: "Interface" },
    text: {
      de: "Farben, Bedienelemente und der Rahmen mit drei Spalten. Daher sieht jede App vertraut aus.",
      en: "Colours, controls and the frame with three columns. This is why every app looks familiar.",
    },
  },
  {
    id: "workbench",
    short: { de: "Werkbank", en: "Workbench" },
    text: {
      de: "Der Ort, an dem eine App betrieben wird: Übersicht, Benutzer, Rechte, Pakete, Protokoll.",
      en: "The place where an app is run: overview, users, rights, packages, log.",
    },
  },
  {
    id: "server",
    short: { de: "Anmeldung und Sicherung", en: "Sign-in and backup" },
    text: {
      de: "Konten, Passkeys, zweiter Faktor, verschlüsselte Sicherung und der Anschluss für KI-Assistenten.",
      en: "Accounts, passkeys, second factor, encrypted backup and the connection for AI assistants.",
    },
  },
  {
    id: "packages",
    short: { de: "Paketverwaltung", en: "Package manager" },
    text: {
      de: "Installiert Erweiterungen aus signierten Katalogen und lässt ihren Code abgeschottet laufen.",
      en: "Installs additions from signed catalogues and runs their code in a sandbox.",
    },
  },
  {
    id: "tooling",
    short: { de: "Prüfregeln", en: "Code checks" },
    text: {
      de: "Gemeinsame Einstellungen für die Werkzeuge, die den Code aller Apps prüfen.",
      en: "Shared settings for the tools that check the code of every app.",
    },
  },
  {
    id: "rules",
    short: { de: "Rechte aus Regeln", en: "Rights from rules" },
    text: {
      de: "Entscheidet anhand von Regeln, wer was darf, und zeigt im Probelauf, warum.",
      en: "Decides by rules who may do what, and shows why in a test run.",
    },
  },
  {
    id: "postgres",
    short: { de: "Datenbank", en: "Database" },
    text: {
      de: "Verbindung und Umzüge für Apps, die einen PostgreSQL-Server brauchen.",
      en: "Connection and migrations for apps that need a PostgreSQL server.",
    },
  },
];

export const starter = {
  id: "create",
  short: { de: "Starter", en: "Starter" },
  text: {
    de: "Legt mit einem Befehl eine neue App an, mit Anmeldung, Werkbank und Beispieldaten.",
    en: "Starts a new app with one command, with sign-in, Workbench and made-up data.",
  },
};

/** The apps, in the order of the street: the one that stands deepest in the foundation first. */
export const apps = [
  {
    id: "ablago",
    name: "Ablago",
    repository: `${github}dms`,
    home: { de: "https://ablago.app/", en: "https://ablago.app/en/" },
    what: { de: "Dokumentenablage", en: "Document filing" },
    text: {
      de: "Erkennt und sortiert Briefe, Verträge und Rechnungen und meldet sich, wenn eine Frist naht. Für zu Hause und kleine Betriebe.",
      en: "Recognises and files letters, contracts and invoices, and speaks up when a deadline is near. For homes and small businesses.",
    },
    state: {
      de: "Vieles in basis-app ist hier entstanden. Ablago selbst zieht Schritt für Schritt auf die gemeinsamen Pakete um.",
      en: "Much of basis-app was born here. Ablago itself is moving to the shared packages step by step.",
    },
    uses: ["ui", "workbench", "server", "packages", "rules", "postgres"],
  },
  {
    id: "domuspagina",
    name: "DomusPagina",
    repository: `${github}domuspagina`,
    home: { de: `${pages}domuspagina/de/`, en: `${pages}domuspagina/en/` },
    what: { de: "Kleine Webseiten für zu Hause", en: "Small web pages for the home" },
    text: {
      de: "Ein Container für alle kleinen Seiten eines Haushalts. Neue Versionen sind in Sekunden da, die alte ist einen Klick entfernt.",
      en: "One container for all the small pages of a home. New versions are live in seconds, the old one is a click away.",
    },
    state: {
      de: "Steht ganz auf basis-app. Die erste Version läuft im täglichen Probebetrieb.",
      en: "Stands on basis-app completely. The first version is in daily trial.",
    },
    uses: ["ui", "workbench", "server", "packages", "tooling"],
  },
  {
    id: "domusarca",
    name: "DomusArca",
    repository: `${github}domusarca`,
    home: { de: `${pages}domusarca/de/handbuch.html`, en: `${pages}domusarca/manual.html` },
    what: { de: "Haushaltsbuch", en: "Household budget" },
    text: {
      de: "Ein Haushaltsbuch, das auf dem eigenen Gerät läuft, etwa auf einem NAS.",
      en: "A household budget that runs on your own device, for example on a NAS.",
    },
    state: {
      de: "Steht ganz auf basis-app. Die erste Version ist bereit zum Ausprobieren.",
      en: "Stands on basis-app completely. The first version is ready to try.",
    },
    uses: ["ui", "workbench", "server", "packages", "tooling"],
  },
  {
    id: "custoshome",
    name: "CustosHome",
    repository: `${github}custoshome`,
    home: { de: `${pages}custoshome-website/de/`, en: `${pages}custoshome-website/en/` },
    what: { de: "Zugang für KI-Assistenten", en: "Gateway for AI assistants" },
    text: {
      de: "Ein gesicherter Zugang zwischen dem KI-Assistenten und den Systemen im Haus. Einmal verbinden, und nichts ändert sich ohne Rückfrage.",
      en: "One secured gateway between the AI assistant and the systems of the home. Connect once, and nothing changes without being asked.",
    },
    state: {
      de: "Steht ganz auf basis-app und ist noch jung.",
      en: "Stands on basis-app completely and is still young.",
    },
    uses: ["ui", "workbench", "server", "packages"],
  },
  {
    id: "domusvox",
    name: "DomusVox",
    repository: `${github}domusvox`,
    home: { de: "https://www.domusvox.de/de/", en: "https://www.domusvox.de/" },
    what: { de: "Digitaler Zwilling des Hauses", en: "Digital twin of the home" },
    text: {
      de: "Zeigt auf einem Tablet im Flur, ob im Haus alles in Ordnung ist, und versteht sich mit dem vorhandenen Smart Home.",
      en: "Shows on a tablet in the hallway whether everything in the home is fine, and gets on with the smart home you have.",
    },
    state: {
      de: "Am Anfang des Umzugs: Oberfläche, Werkbank und Sicherung kommen aus basis-app, die Anmeldung ist noch die eigene.",
      en: "At the start of its move: interface, Workbench and backup come from basis-app, the sign-in is still its own.",
    },
    uses: ["ui", "workbench", "server"],
  },
  {
    id: "netcup-ccp",
    name: "netcup-ccp",
    repository: `${github}netcup-ccp`,
    home: null,
    what: { de: "Verwaltung für netcup", en: "Panel for netcup" },
    text: {
      de: "DNS-Einträge, Server und mehrere Kundenkonten bei netcup in einer Oberfläche. Ein eigenes Projekt, nicht von netcup.",
      en: "DNS records, servers and several customer accounts at netcup in one panel. An independent project, not by netcup.",
    },
    state: {
      de: "Nutzt Oberfläche und Werkbank, noch in älteren Versionen.",
      en: "Uses the interface and the Workbench, still in older versions.",
    },
    uses: ["ui", "workbench"],
  },
  {
    id: "laserlog",
    name: "laserlog",
    repository: `${github}laserlog`,
    home: { de: "https://app.laserlog.de/", en: "https://app.laserlog.de/" },
    what: { de: "Laser-Entfernungsmesser", en: "Laser distance meters" },
    text: {
      de: "Sammelt Messwerte von Laser-Entfernungsmessern im Browser, nach Raum sortiert, ohne Konto und ohne Installation.",
      en: "Collects readings from laser distance meters in the browser, sorted by room, without an account or installation.",
    },
    state: {
      de: "Gehört zur Familie, nutzt aber noch kein Paket aus basis-app.",
      en: "Belongs to the family but uses no package of basis-app yet.",
    },
    uses: [],
  },
];

/** What CustosHome reaches of the family while the apps run (packages of custoshome-registry). */
export const gateway = {
  app: "custoshome",
  reads: ["ablago", "netcup-ccp"],
  passes: ["domusvox", "domuspagina"],
};

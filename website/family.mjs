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
  // Pages of the handbook, from the start page of the language.
  handbook: { de: "handbuch/", en: "handbook/" },
  guide: { de: "handbuch/build-an-app.html", en: "handbook/build-an-app.html" },
  everyApp: {
    de: "handbuch/build-an-app.html#was-jede-app-hat",
    en: "handbook/build-an-app.html#what-every-app-has",
  },
  controls: { de: "handbuch/controls.html", en: "handbook/controls.html" },
  releases: { de: "handbuch/ci.html#releases", en: "handbook/ci.html#releases" },
  contribute: { de: "handbuch/contribute.html", en: "handbook/contribute.html" },
  docs: {
    de: `${github}basis-app/blob/main/docs/README.de.md`,
    en: `${github}basis-app/blob/main/docs/README.md`,
  },
  rules: {
    de: `${github}basis-app/blob/main/AGENTS.de.md`,
    en: `${github}basis-app/blob/main/AGENTS.md`,
  },
  licences: { de: "https://licenses.basis-app.de/", en: "https://licenses.basis-app.de/en/" },
  licence: `${github}basis-app/blob/main/LICENSE`,
  support: "https://github.com/sponsors/motom001",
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
  {
    id: "licenses",
    short: { de: "Lizenzen", en: "Licences" },
    text: {
      de: "Welche Lizenzen erlaubt sind, und die Hinweise auf fremden Code, die eine App mitgeben muss.",
      en: "Which licences are allowed, and the notices about the work of others an app has to pass on.",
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
      de: "Steht ganz auf basis-app und ist täglich im Einsatz.",
      en: "Stands on basis-app completely and is in daily use.",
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
    id: "domusvigil",
    name: "DomusVigil",
    repository: `${github}domusvigil`,
    home: { de: `${pages}domusvigil/`, en: `${pages}domusvigil/en/` },
    what: { de: "Wächter über die Technik", en: "Watches over the technology" },
    text: {
      de: "Sieht nach, ob Geräte und Dienste zu Hause laufen und aktuell sind. Bei einer Störung nennt es die Ursache und den nächsten Schritt.",
      en: "Checks whether the devices and services of a home are running and up to date. When something fails, it names the cause and the next step.",
    },
    state: {
      de: "Steht ganz auf basis-app. Container aktualisiert es auf Knopfdruck, und Meldungen aufs Handy kommen über MQTT und Home Assistant.",
      en: "Stands on basis-app completely. It updates containers at the press of a button, and messages on your phone come through MQTT and Home Assistant.",
    },
    uses: ["ui", "workbench", "server", "tooling"],
  },
  {
    id: "custoshome",
    name: "CustosHome",
    repository: `${github}custoshome`,
    home: { de: `${pages}custoshome-website/de/`, en: `${pages}custoshome-website/en/` },
    what: { de: "Zugang für KI-Assistenten", en: "Gateway for AI assistants" },
    text: {
      de: "Ein gesicherter Zugang zwischen dem KI-Assistenten und den Systemen im Haus. Einmal verbinden, und vor jeder Änderung wirst du gefragt, außer du erlaubst etwas ohne Rückfrage.",
      en: "One secured gateway between the AI assistant and the systems of the home. Connect once, and you are asked before every change, unless you allow one without asking.",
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
];

/**
 * How the apps belong together, checked in their code on the day above. `now`: they talk to each other today.
 * Without it they belong together by what they do, but nothing connects them yet.
 *   map    a few words for the line on the map, one entry per line of text
 *   text   the sentence in the list
 */
export const relations = [
  {
    from: "ablago",
    to: "domusarca",
    now: false,
    map: { de: ["warum zahlen,", "wann bezahlt"], en: ["why to pay,", "when paid"] },
    text: {
      de: "Ablago verwaltet Rechnungen und Verträge und weiß damit, warum etwas zu bezahlen ist. DomusArca führt die Buchungen und weiß, wann es bezahlt wurde.",
      en: "Ablago looks after invoices and contracts, so it knows why something is to be paid. DomusArca keeps the bookings and knows when it was paid.",
    },
  },
  {
    from: "domusvox",
    to: "ablago",
    now: true,
    map: { de: ["Unterlagen", "und Fristen"], en: ["documents", "and deadlines"] },
    text: {
      de: "Handbuch, Rechnung und Fristen aus Ablago stehen direkt am Gerät im Haus. Die Dokumente selbst bleiben in Ablago.",
      en: "Manual, invoice and deadlines from Ablago show right at the device in the home. The documents themselves stay in Ablago.",
    },
  },
  {
    from: "custoshome",
    to: "ablago",
    now: true,
    map: { de: ["Post, Aufgaben", "und Mappen lesen"], en: ["read post, tasks", "and folders"] },
    text: {
      de: "Der KI-Assistent beantwortet Fragen zu Post, Aufgaben und Mappen. Er liest nur.",
      en: "The AI assistant answers questions about post, tasks and folders. It only reads.",
    },
  },
  {
    from: "custoshome",
    to: "domusvox",
    now: true,
    map: { de: ["Räume und", "Geräte"], en: ["rooms and", "devices"] },
    text: {
      de: "Der Assistent kennt Räume und Geräte und macht Vorschläge. Übernommen werden sie erst von einem Menschen.",
      en: "The assistant knows rooms and devices and makes suggestions. Only a person accepts them.",
    },
  },
  {
    from: "custoshome",
    to: "domuspagina",
    now: true,
    map: { de: ["Seiten", "veröffentlichen"], en: ["publish", "pages"] },
    text: {
      de: "Der Assistent baut und veröffentlicht kleine Webseiten. CustosHome fragt vor jeder Änderung nach.",
      en: "The assistant builds and publishes small web pages. CustosHome asks before every change.",
    },
  },
  {
    from: "custoshome",
    to: "domusvigil",
    now: true,
    map: { de: ["Läuft alles?", "Ist es aktuell?"], en: ["Is it running?", "Is it up to date?"] },
    text: {
      de: "DomusVigil fragt über CustosHome, wie es Geräten und Diensten geht. Es ändert nur etwas, wenn ein Mensch einen Container aktualisiert oder ungenutzte Images entfernt. Auch Ablago, DomusVox und DomusPagina erkennt es dabei. Erprobt ist die Verbindung bisher nur mit ausgedachten Daten.",
      en: "DomusVigil asks through CustosHome how devices and services are doing. It changes something only when a person updates a container or removes unused images. It recognises Ablago, DomusVox and DomusPagina too. So far the connection has only been tried with made-up data.",
    },
  },
  {
    from: "custoshome",
    to: "domusarca",
    now: false,
    map: { de: ["Fragen zum", "Haushaltsbuch"], en: ["questions on", "the budget"] },
    text: {
      de: "Auch Fragen zum Haushaltsbuch passen zum Assistenten. DomusArca hat die Schnittstelle dafür, CustosHome noch kein Paket.",
      en: "Questions about the budget suit the assistant too. DomusArca has the interface for it, CustosHome has no package yet.",
    },
  },
];

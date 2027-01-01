/**
 * What stands in the handbook for developers (#604) and in which order. A page is one Markdown file of this
 * repository, `source` without its ending: <source>.md is English, <source>.de.md German. Titles come from
 * the files; `short` is the name in the navigation where the title is too long for it.
 */

const guide = (id, de, en, source = `docs/guides/${id}`) => ({ id, source, short: { de, en } });
const own = (id, de, en) => guide(id, de, en, `website/handbook/pages/${id}`);
/** The README of a package. It begins with what is in it, what it is for and when one needs it. */
const readme = (id) => ({
  id: `package-${id}`,
  source: `packages/${id}/README`,
  short: { de: `@basis-app/${id}`, en: `@basis-app/${id}` },
});

export const parts = [
  {
    id: "controls",
    title: { de: "Unsere Bedienelemente", en: "Our controls" },
    text: {
      de: "So sehen sie aus, zum Ausprobieren, mit dem Code daneben und dem Hinweis, wann welches passt.",
      en: "What they look like, to try out, with the code beside them and a word on when to use which.",
    },
    groups: [
      {
        pages: [
          own("controls", "Überblick", "Overview"),
          own("buttons", "Schaltflächen", "Buttons"),
          own("messages", "Hinweise und Marken", "Notices and tags"),
          own("fields", "Felder und Schalter", "Fields and switches"),
          own("choosing", "Auswählen", "Choosing"),
          own("forms", "Eingeben und speichern", "Entering and saving"),
          own("navigation", "Listen und Reiter", "Lists and tabs"),
          own("tables", "Tabellen, Suche, Kacheln", "Tables, search, tiles"),
          own("measures", "Werte auf einen Blick", "Values at a glance"),
          own("start-page", "Startseite zum Anpassen", "A start page to arrange"),
          own("versions", "Fassungen", "Saved versions"),
          own("signs", "Kleine Zeichen", "Small signs"),
          own("long-pages", "Lange Seiten und Schritte", "Long pages and steps"),
          own("dialogs", "Fenster", "Windows"),
          own("automations", "Automatisierungen", "Automations"),
          own("logs", "Protokolle", "Logs"),
          own("frame", "Der Rahmen einer App", "The frame of an app"),
          own("small-screens", "Kleine Bildschirme", "Small screens"),
          own("colours", "Farben und Schrift", "Colours and type"),
          own("icons", "Symbole", "Icons"),
        ],
      },
    ],
  },
  {
    id: "build",
    title: { de: "Mit basis-app arbeiten", en: "Working with basis-app" },
    text: {
      de: "Von der leeren App bis zur Veröffentlichung: Anleitungen, die Pakete mit ihrer Schnittstelle und die Entscheidungen dahinter.",
      en: "From an empty app to its release: guides, the packages with their API and the decisions behind them.",
    },
    groups: [
      {
        title: { de: "Eine App bauen", en: "Build an app" },
        pages: [
          guide("build-an-app", "Schritt für Schritt", "Step by step"),
          guide("server", "Anmeldung und KI-Anschluss", "Sign-in and AI connection"),
          guide("setup", "Der erste Start", "The first start"),
          guide("status", "Startseite und Verbindung", "Start page and connection"),
          guide("dialog", "Das Fenster im Ablauf", "The dialog in a flow"),
          guide("logo", "Logo", "Logo"),
          guide("styles", "Eigene Stile", "Styles of your own"),
          guide("code-kit", "Pakete mit Code", "Packages with code"),
        ],
      },
      {
        title: { de: "Repository und Veröffentlichung", en: "Repository and releases" },
        pages: [
          guide("new-repository", "Neues Repository", "New repository", "docs/new-repository"),
          guide("ci", "Prüfungen und Versionen", "Checks and releases"),
          guide("container-labels", "Etiketten am Container", "Labels on the container"),
          guide("debian-package", "Debian-Paket", "Debian package"),
          guide("licenses", "Lizenzen", "Licences"),
          guide("website-and-readme", "Webseite und README", "Website and README"),
          guide("legal-pages", "Impressum und Datenschutz", "Legal notice and privacy policy"),
          guide("app-audit", "Eine App prüfen", "Audit of an app"),
        ],
      },
      {
        title: { de: "Pakete und ihre Schnittstelle", en: "Packages and their API" },
        pages: [
          "ui",
          "workbench",
          "server",
          "packages",
          "rules",
          "postgres",
          "licenses",
          "create",
          "tooling",
        ].map(readme),
      },
      {
        title: { de: "Entscheidungen", en: "Decisions" },
        pages: [
          guide("decisions", "Überblick", "Overview", "docs/adr/README"),
          guide("adr-0001", "0001 Server", "0001 Server", "docs/adr/0001-server-technology"),
          guide("adr-0002", "0002 Pakete", "0002 Packages", "docs/adr/0002-workbench-from-ablago"),
          guide("adr-0003", "0003 Regeln", "0003 Rules", "docs/adr/0003-rights-from-rules"),
          guide(
            "adr-0004",
            "0004 Verbindungen",
            "0004 Connections",
            "docs/adr/0004-package-instances",
          ),
          guide("adr-0005", "0005 REST-API", "0005 REST API", "docs/adr/0005-rest-api-from-tools"),
          guide("adr-0006", "0006 Rechte", "0006 Rights", "docs/adr/0006-one-table-of-rights"),
          guide("adr-0007", "0007 PostgreSQL", "0007 PostgreSQL", "docs/adr/0007-postgres-package"),
        ],
      },
    ],
  },
  {
    id: "contribute",
    title: { de: "Etwas beitragen", en: "Contributing" },
    text: {
      de: "Einen Fehler melden, eine Idee einbringen oder selbst etwas ändern: der Weg bis zur übernommenen Änderung.",
      en: "Report a bug, bring in an idea or change something yourself: the way to a merged change.",
    },
    groups: [
      {
        pages: [
          guide("contribute", "So geht es", "How it works"),
          guide("issue-lifecycle", "Der Weg eines Issues", "The way of an issue"),
          guide("personas", "Für wen wir bauen", "Who we build for", "docs/personas"),
          guide("glossary", "Wörterbuch", "Glossary", "docs/glossary"),
          guide("security", "Sicherheitslücke melden", "Report a vulnerability", "SECURITY"),
        ],
      },
    ],
  },
];

export const pages = parts.flatMap((part) =>
  part.groups.flatMap((group) => group.pages.map((page) => ({ ...page, part: part.id }))),
);

/** Public repositories the handbook may name. Anything else stops the build: it could be a private one. */
export const PUBLIC = [
  "basis-app",
  "basis-app-showcase",
  "basis-app-node",
  "basis-app-licenses",
  "basis-app-apt",
  "dms",
  "domusvox",
  "custoshome",
  "domuspagina",
  "domusarca",
  "domusvigil",
  "homeassistant-apps",
  "laserlog",
];

export const words = {
  de: {
    name: "Handbuch",
    title: "Handbuch für Entwickler",
    lead: "Wie die Bedienelemente der basis-app aussehen, wie du damit eine App baust und wie du selbst etwas beiträgst.",
    description:
      "Das Handbuch der basis-app für Entwickler: Bedienelemente zum Ausprobieren, Anleitungen, Pakete und der Weg zur eigenen Änderung.",
    contents: "Inhalt",
    onPage: "Auf dieser Seite",
    search: "Handbuch durchsuchen",
    placeholder: "Suchen, zum Beispiel „Passkey“ oder „SaveBar“",
    none: "Nichts gefunden. Versuch es mit einem anderen oder kürzeren Wort.",
    found: "{count} Treffer",
    foundOne: "1 Treffer",
    failed: "Die Suche konnte nicht geladen werden.",
    edit: "Diese Seite auf GitHub verbessern",
    before: "Zurück",
    after: "Weiter",
    code: "Code",
    table: "Tabelle, seitlich verschiebbar",
    drawing: "Grafik, seitlich verschiebbar",
    english: "Diese Seite gibt es nur auf Englisch.",
    light: "Hell",
    dark: "Dunkel",
    token: "Variable",
  },
  en: {
    name: "Handbook",
    title: "Handbook for developers",
    lead: "What the controls of basis-app look like, how to build an app with them and how to contribute something yourself.",
    description:
      "The handbook of basis-app for developers: controls to try out, guides, packages and the way to a change of your own.",
    contents: "Contents",
    onPage: "On this page",
    search: "Search the handbook",
    placeholder: "Search, for example “passkey” or “SaveBar”",
    none: "Nothing found. Try another or a shorter word.",
    found: "{count} results",
    foundOne: "1 result",
    failed: "The search could not be loaded.",
    edit: "Improve this page on GitHub",
    before: "Back",
    after: "Next",
    code: "Code",
    table: "Table, scrolls sideways",
    drawing: "Drawing, scrolls sideways",
    english: "This page is in English only.",
    light: "Light",
    dark: "Dark",
    token: "Variable",
  },
};

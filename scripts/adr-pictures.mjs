/**
 * Draws the pictures of the decision records: docs/adr/pictures/<number>.<language>.svg.
 *
 *     node scripts/adr-pictures.mjs           write them
 *     node scripts/adr-pictures.mjs --check   fail if one is behind this file
 *
 * A picture is a list of boxes and arrows on a grid, its words in English and German. The SVG carries its
 * own colours for light and dark, so it reads on GitHub and in the handbook alike.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const WIDTH = 960;
const LINE = 19;

/** box: id, x, y, width, height, title, lines, kind ("plain", "main", "good", "bad", "group"). */
const box = (id, x, y, w, h, title, lines = [], kind = "plain") => ({
  id,
  x,
  y,
  w,
  h,
  title,
  lines,
  kind,
});
/** arrow: from and to are ids, `label` stands beside its middle. */
const arrow = (from, to, label) => ({ from, to, label });

export const PICTURES = {
  "0001": (t) => ({
    height: 400,
    title: t(
      "Your app hands requests to the package, the package keeps its data in one file",
      "Deine App reicht Anfragen an das Paket weiter, das Paket hält seine Daten in einer Datei",
    ),
    boxes: [
      box("browser", 20, 30, 190, 80, t("Browser", "Browser"), [
        t("a person signs in", "jemand meldet sich an"),
      ]),
      box("ai", 20, 160, 190, 80, t("AI assistant", "KI-Assistent"), [t("over MCP", "über MCP")]),
      box("script", 20, 290, 190, 80, t("Script", "Skript"), [
        t("with an API key", "mit API-Schlüssel"),
      ]),
      box("app", 280, 30, 170, 340, t("Your app", "Deine App"), [
        t("its own server", "eigener Server"),
        t("its own framework", "eigenes Framework"),
      ]),
      box("package", 520, 30, 250, 340, "@basis-app/server", [], "main"),
      box("one", 540, 80, 210, 44, t("Accounts, sign-in", "Konten, Anmeldung")),
      box("two", 540, 134, 210, 44, t("OAuth for AI assistants", "OAuth für KI-Assistenten")),
      box("three", 540, 188, 210, 44, t("Rights", "Berechtigungen")),
      box("four", 540, 242, 210, 44, t("Confirmation", "Bestätigung")),
      box("five", 540, 296, 210, 44, t("Log", "Protokoll")),
      box("store", 820, 150, 120, 100, "SQLite", [t("one file", "eine Datei")]),
    ],
    arrows: [
      arrow("browser", "app"),
      arrow("ai", "app"),
      arrow("script", "app"),
      arrow("app", "package", "Request"),
      arrow("package", "store"),
    ],
  }),
  "0002": (t) => ({
    height: 400,
    title: t(
      "The apps stand on shared packages and pass in what is their own",
      "Die Apps stehen auf gemeinsamen Paketen und reichen hinein, was ihnen eigen ist",
    ),
    boxes: [
      box("a", 20, 20, 170, 74, "Ablago", [t("documents", "Dokumente")]),
      box("b", 207, 20, 170, 74, "CustosHome", [t("home", "Zuhause")]),
      box("c", 394, 20, 170, 74, "DomusVox", [t("house model", "Hausmodell")]),
      box("d", 581, 20, 170, 74, "DomusVigil", [t("containers", "Container")]),
      box("e", 768, 20, 172, 74, t("Your app", "Deine App"), ["…"]),
      box(
        "ports",
        20,
        134,
        920,
        74,
        t("Ports: small interfaces", "Ports: kleine Schnittstellen"),
        [
          t(
            "where to store, who may do what, texts, log, the app's own areas and content kinds",
            "wo gespeichert wird, wer was darf, Texte, Protokoll, eigene Bereiche und Inhaltsarten",
          ),
        ],
        "good",
      ),
      box(
        "workbench",
        20,
        248,
        296,
        130,
        "workbench",
        [t("the pages of the", "die Seiten der"), t("admin area", "Werkbank")],
        "main",
      ),
      box(
        "packages",
        332,
        248,
        296,
        130,
        "packages",
        [
          t("install additions,", "Zusätze installieren,"),
          t("run their code apart", "ihren Code getrennt ausführen"),
        ],
        "main",
      ),
      box(
        "server",
        644,
        248,
        296,
        130,
        "server",
        [
          t("accounts, rights, log,", "Konten, Berechtigungen,"),
          t("backup", "Protokoll, Sicherung"),
        ],
        "main",
      ),
    ],
    arrows: [arrow("c", "ports"), arrow("ports", "packages")],
  }),
  "0003": (t) => ({
    height: 330,
    title: t(
      "Rules are read from top to bottom, and every step is kept",
      "Regeln werden von oben nach unten gelesen, und jeder Schritt wird festgehalten",
    ),
    boxes: [
      box("standard", 20, 40, 190, 90, t("Standard", "Standard"), [t("read: no", "lesen: nein")]),
      box("one", 260, 40, 190, 90, t("Rule 1", "Regel 1"), [
        t("app is Claude", "App ist Claude"),
        t("→ read: yes", "→ lesen: ja"),
      ]),
      box("two", 500, 40, 190, 90, t("Rule 2", "Regel 2"), [
        t("tool is a camera", "Werkzeug ist Kamera"),
        t("→ read: no, stop", "→ lesen: nein, Stopp"),
      ]),
      box("three", 740, 40, 200, 90, t("Rule 3", "Regel 3"), [t("not checked", "nicht geprüft")]),
      box(
        "result",
        260,
        210,
        430,
        90,
        t("evaluate: result and every step", "evaluate: Ergebnis und jeder Schritt"),
        [t("one function for both", "eine Funktion für beide")],
        "main",
      ),
      box("server", 20, 210, 190, 90, "Server", [t("decides", "entscheidet")]),
      box("page", 740, 210, 200, 90, t("Page", "Seite"), [
        t("shows the test run", "zeigt den Probelauf"),
      ]),
    ],
    arrows: [
      arrow("standard", "one"),
      arrow("one", "two"),
      arrow("two", "three"),
      arrow("two", "result"),
      arrow("result", "server"),
      arrow("result", "page"),
    ],
  }),
  "0004": (t) => ({
    height: 360,
    title: t(
      "One package, one tool, several connections",
      "Ein Paket, ein Werkzeug, mehrere Verbindungen",
    ),
    boxes: [
      box("ai", 20, 130, 170, 100, t("AI assistant", "KI-Assistent"), [
        t("“the wallbox", "„die Wallbox"),
        t("in the garage”", "in der Garage“"),
      ]),
      box("package", 250, 20, 420, 320, t("Package “wallbox”", "Paket „wallbox“"), [], "main"),
      box("tool", 270, 130, 160, 100, "wallbox.status", ["instance: garage"]),
      box("garage", 480, 70, 170, 90, t("Garage", "Garage"), [
        t("own address,", "eigene Adresse,"),
        t("own secret", "eigenes Geheimnis"),
      ]),
      box("carport", 480, 210, 170, 90, "Carport", [
        t("own address,", "eigene Adresse,"),
        t("own secret", "eigenes Geheimnis"),
      ]),
      box("one", 740, 70, 200, 90, t("Wallbox", "Wallbox"), [t("in the garage", "in der Garage")]),
      box("two", 740, 210, 200, 90, t("Wallbox", "Wallbox"), [t("in the carport", "im Carport")]),
    ],
    arrows: [
      arrow("ai", "tool"),
      arrow("tool", "garage"),
      arrow("garage", "one"),
      arrow("carport", "two"),
    ],
  }),
  "0005": (t) => ({
    height: 390,
    title: t(
      "A tool is written once and offered on every way",
      "Ein Werkzeug wird einmal geschrieben und auf jedem Weg angeboten",
    ),
    boxes: [
      box("ai", 20, 20, 210, 80, t("AI assistant", "KI-Assistent"), ["MCP"]),
      box("script", 20, 150, 210, 80, t("Script, other program", "Skript oder Programm"), ["REST"]),
      box("page", 20, 280, 210, 80, t("Workbench, “Tools”", "Werkbank, „Werkzeuge“"), ["REST"]),
      box(
        "gate",
        310,
        20,
        300,
        340,
        t("The same check for all", "Dieselbe Prüfung für alle"),
        [],
        "main",
      ),
      box("rights", 335, 90, 250, 64, t("Rights", "Berechtigungen"), [
        t("what is closed is not listed", "Gesperrtes ist nicht zu sehen"),
      ]),
      box("ask", 335, 174, 250, 64, t("Confirmation", "Bestätigung"), [
        t("before something changes", "bevor sich etwas ändert"),
      ]),
      box("log", 335, 258, 250, 64, t("Log", "Protokoll"), [
        t("who, over which way", "wer, auf welchem Weg"),
      ]),
      box("tool", 700, 130, 240, 120, t("Tool", "Werkzeug"), [
        "docker.containers.list",
        t("written once", "einmal geschrieben"),
      ]),
    ],
    arrows: [
      arrow("ai", "gate"),
      arrow("script", "gate"),
      arrow("page", "gate"),
      arrow("gate", "tool"),
    ],
  }),
  "0006": (t) => ({
    height: 360,
    title: t(
      "The nearest row decides, right by right",
      "Die nächste Zeile entscheidet, Recht für Recht",
    ),
    boxes: [
      box("package", 20, 20, 300, 80, "docker", [t("R yes, X ask", "R ja, X mit Rückfrage")]),
      box("group", 60, 140, 300, 80, "docker.containers", [
        t("sets nothing: takes R and X from above", "setzt nichts: R und X von oben"),
      ]),
      box("tool", 100, 260, 300, 80, "docker.containers.restart", [t("needs X", "braucht X")]),
      box(
        "answer",
        500,
        250,
        190,
        100,
        t("Asks first", "Fragt erst"),
        [t("X is “ask”", "X steht auf"), t("two rows up", "„mit Rückfrage“")],
        "main",
      ),
      box("yes", 760, 20, 180, 84, t("yes", "ja"), [t("runs at once", "läuft sofort")], "good"),
      box("askkind", 760, 130, 180, 84, t("ask", "mit Rückfrage"), [
        t("a person decides", "ein Mensch entscheidet"),
      ]),
      box(
        "no",
        760,
        240,
        180,
        84,
        t("no", "nein"),
        [t("not offered", "wird nicht angeboten")],
        "bad",
      ),
    ],
    arrows: [arrow("package", "group"), arrow("group", "tool"), arrow("tool", "answer")],
  }),
  "0007": (t) => ({
    height: 330,
    title: t(
      "Most apps need one file, some need a database server",
      "Den meisten Apps reicht eine Datei, manche brauchen einen Datenbankserver",
    ),
    boxes: [
      box("small", 20, 30, 240, 110, t("Most apps", "Die meisten Apps"), [
        t("a household,", "ein Haushalt,"),
        t("a small office", "ein kleines Büro"),
      ]),
      box(
        "server",
        360,
        30,
        240,
        110,
        "@basis-app/server",
        [t("brings SQLite", "bringt SQLite mit")],
        "main",
      ),
      box("file", 700, 30, 240, 110, t("One file", "Eine Datei"), [
        t("nothing to run", "nichts zu betreiben"),
      ]),
      box("large", 20, 190, 240, 110, t("An app such as Ablago", "Eine App wie Ablago"), [
        t("full-text search,", "Volltextsuche,"),
        t("several processes", "mehrere Prozesse"),
      ]),
      box(
        "postgres",
        360,
        190,
        240,
        110,
        "@basis-app/postgres",
        [t("added by the app", "nimmt die App dazu")],
        "main",
      ),
      box("database", 700, 190, 240, 110, "PostgreSQL", [
        t("a server of its own", "ein eigener Server"),
      ]),
    ],
    arrows: [
      arrow("small", "server"),
      arrow("server", "file"),
      arrow("large", "postgres"),
      arrow("postgres", "database"),
    ],
  }),
};

export const escape = (text) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** Where an arrow leaves one box and meets the other. */
function ends(a, b) {
  const overlap = (from, size, to, other) =>
    (Math.max(from, to) + Math.min(from + size, to + other)) / 2;
  if (a.x + a.w <= b.x || b.x + b.w <= a.x) {
    const right = a.x + a.w <= b.x;
    const level = a.y < b.y + b.h && b.y < a.y + a.h;
    const y = overlap(a.y, a.h, b.y, b.h);
    return {
      from: [right ? a.x + a.w : a.x, level ? y : a.y + a.h / 2],
      to: [right ? b.x : b.x + b.w, level ? y : b.y + b.h / 2],
    };
  }
  const x = overlap(a.x, a.w, b.x, b.w);
  return a.y < b.y
    ? { from: [x, a.y + a.h], to: [x, b.y] }
    : { from: [x, a.y], to: [x, b.y + b.h] };
}

export const STYLE = `
.back{fill:#f4f6f9}.plain,.good,.bad{stroke-width:1.5}.plain{fill:#fff;stroke:#b6c0cc}
.main{fill:#dfe9f3;stroke:#1d4f7a;stroke-width:2}.good{fill:#e2f1e6;stroke:#3d7d54}
.bad{fill:#f9e5e3;stroke:#a8443c}text{font:15px system-ui,sans-serif;fill:#3f4b5a}
.name{font-weight:650;font-size:16px;fill:#17202b}.line{stroke:#5a6778;stroke-width:2;fill:none}
.tip{fill:#5a6778}
@media (prefers-color-scheme:dark){.back{fill:#10151c}.plain{fill:#1a2029;stroke:#46525f}
.main{fill:#17324a;stroke:#7fb2dd}.good{fill:#173425;stroke:#6fb388}.bad{fill:#3d1f1d;stroke:#d98a83}
text{fill:#b9c4d0}.name{fill:#eef2f6}.line{stroke:#93a1b0}.tip{fill:#93a1b0}}`;

export function draw(picture, lang) {
  const { height, title, boxes, arrows } = PICTURES[picture]((en, de) => (lang === "de" ? de : en));
  const byId = new Map(boxes.map((one) => [one.id, one]));
  const holds = (one) =>
    boxes.some(
      (o) =>
        o !== one &&
        o.x > one.x &&
        o.y > one.y &&
        o.x + o.w < one.x + one.w &&
        o.y + o.h < one.y + one.h,
    );
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" role="img">`,
    `<title>${escape(title)}</title><style>${STYLE}</style>`,
    '<defs><marker id="tip" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="tip" d="M0 0 10 5 0 10z"/></marker></defs>',
    `<rect class="back" width="${WIDTH}" height="${height}" rx="12"/>`,
  ];
  for (const one of boxes) {
    const middle = one.x + one.w / 2;
    const top = holds(one) ? one.y + 30 : one.y + one.h / 2 - (one.lines.length * LINE) / 2 + 6;
    out.push(
      `<rect class="${one.kind}" x="${one.x}" y="${one.y}" width="${one.w}" height="${one.h}" rx="8"/>`,
      `<text class="name" x="${middle}" y="${top}" text-anchor="middle">${escape(one.title)}</text>`,
      ...one.lines.map(
        (line, i) =>
          `<text x="${middle}" y="${top + (i + 1) * LINE + 1}" text-anchor="middle">${escape(line)}</text>`,
      ),
    );
  }
  for (const { from, to, label } of arrows) {
    const line = ends(byId.get(from), byId.get(to));
    const [x1, y1, x2, y2] = [...line.from, ...line.to];
    out.push(`<path class="line" marker-end="url(#tip)" d="M${x1} ${y1} ${x2} ${y2}"/>`);
    if (label)
      out.push(
        `<text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 10}" text-anchor="middle">${escape(label)}</text>`,
      );
  }
  return `${out.join("\n")}\n</svg>\n`;
}

export const files = () =>
  Object.keys(PICTURES).flatMap((picture) =>
    ["en", "de"].map((lang) => ({
      path: fileURLToPath(new URL(`../docs/adr/pictures/${picture}.${lang}.svg`, import.meta.url)),
      svg: draw(picture, lang),
    })),
  );

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const check = process.argv.includes("--check");
  for (const { path, svg } of files()) {
    if (!check) writeFileSync(path, svg);
    else if (readFileSync(path, "utf8") !== svg) {
      console.error(
        `${path} is behind scripts/adr-pictures.mjs: run node scripts/adr-pictures.mjs`,
      );
      process.exitCode = 1;
    }
  }
}

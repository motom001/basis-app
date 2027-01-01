/**
 * Draws the three steps on the page of the contributor terms: docs/pictures/contributor-terms.<language>.svg.
 *
 *     node scripts/contributor-picture.mjs
 *
 * It takes the colours of the decision records' pictures (scripts/adr-pictures.mjs), light and dark.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { escape, STYLE } from "./adr-pictures.mjs";

const TEXTS = {
  en: {
    title: "Open a pull request, answer with one sentence, done",
    steps: [
      ["Open", "your first pull request;", "a comment asks you"],
      ["Answer", "with one sentence,", "ready to copy"],
      ["Done", "for every repository", "of the family that asks"],
    ],
  },
  de: {
    title: "Pull Request öffnen, mit einem Satz antworten, fertig",
    steps: [
      ["Öffnen", "deinen ersten Pull Request;", "ein Kommentar fragt dich"],
      ["Antworten", "mit einem Satz,", "fertig zum Kopieren"],
      ["Fertig", "für jedes Repository der", "Familie, das danach fragt"],
    ],
  },
};

/** Icons on a field of 48 by 48: a pull request, a speech bubble, a tick. */
const ICONS = [
  '<circle cx="12" cy="10" r="5"/><circle cx="12" cy="38" r="5"/><circle cx="36" cy="38" r="5"/><path d="M12 15v18M36 33V18q0-8-8-8h-5M28 4l-6 6 6 6"/>',
  '<path d="M8 6h32q4 0 4 4v20q0 4-4 4H22L12 43v-9H8q-4 0-4-4V10q0-4 4-4zM13 16h22M13 24h14"/>',
  '<circle cx="24" cy="24" r="19"/><path d="m15 25 6 6 12-13"/>',
];

const MORE = `
.step{font-size:20px}.head{font-weight:650;font-size:26px;fill:#17202b}.number{font-weight:700;font-size:20px;fill:#fff}
.dot{fill:#1d4f7a}.dot.last{fill:#3d7d54}.icon{fill:none;stroke:#1d4f7a;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
.icon.last{stroke:#3d7d54}
@media (prefers-color-scheme:dark){.head{fill:#eef2f6}.number{fill:#10151c}.dot{fill:#7fb2dd}.dot.last{fill:#6fb388}
.icon{stroke:#7fb2dd}.icon.last{stroke:#6fb388}}`;

function draw(lang) {
  const { title, steps } = TEXTS[lang];
  const out = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="260" viewBox="0 0 960 260" role="img">',
    `<title>${escape(title)}</title><style>${STYLE}${MORE}</style>`,
    '<rect class="back" width="960" height="260" rx="12"/>',
  ];
  steps.forEach(([head, ...lines], i) => {
    const x = 20 + i * 320;
    const middle = x + 140;
    const last = i === steps.length - 1 ? " last" : "";
    out.push(
      `<rect class="${last ? "good" : "plain"}" x="${x}" y="30" width="280" height="206" rx="12"/>`,
      `<circle class="dot${last}" cx="${x + 30}" cy="60" r="17"/>`,
      `<text class="number" x="${x + 30}" y="67" text-anchor="middle">${i + 1}</text>`,
      `<g class="icon${last}" transform="translate(${middle - 24} 50)">${ICONS[i]}</g>`,
      `<text class="head" x="${middle}" y="142" text-anchor="middle">${escape(head)}</text>`,
      ...lines.map(
        (line, n) =>
          `<text class="step" x="${middle}" y="${176 + n * 27}" text-anchor="middle">${escape(line)}</text>`,
      ),
    );
    if (!last)
      out.push(
        `<path class="line" d="M${x + 288} 133h22"/><path class="tip" d="m${x + 308} 126 10 7-10 7z"/>`,
      );
  });
  return `${out.join("\n")}\n</svg>\n`;
}

export const files = () =>
  Object.keys(TEXTS).map((lang) => ({
    path: fileURLToPath(new URL(`../docs/pictures/contributor-terms.${lang}.svg`, import.meta.url)),
    svg: draw(lang),
  }));

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  for (const { path, svg } of files()) writeFileSync(path, svg);

/** The website of an app: its manual from Markdown, and header and footer of the family. Runs at build time only. */
export { LANGUAGES, LEGAL, way, website } from "./frame.mjs";
export { AREAS, entriesOf, manualLayout, manualScript } from "./layout.mjs";
export { buildManual, sizeOf } from "./manual.mjs";
export { anchorOf, codeBlock, escape, plain, render } from "./markdown.mjs";

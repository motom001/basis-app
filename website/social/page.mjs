/**
 * The picture a shared link shows, as a page of HTML: the logo on its own colour, name, one sentence,
 * address, and the family. draw.mjs takes a picture of it, so the real logo and a real typeface are used.
 */
import { readFileSync } from "node:fs";

/** The size GitHub asks for; websites use the same file. */
export const SIZE = { width: 1280, height: 640 };

const FAMILY = { en: "Part of the family", de: "Teil der Familie" };
const familyLogo = readFileSync(new URL("../logo.svg", import.meta.url), "utf8");

const escape = (text) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/** As a picture, so nothing inside the SVG can run or reach out. */
const picture = (svg) =>
  `<img alt="" src="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}">`;

/** The colour of the tile the mark stands on: the first rectangle of the logo. */
export const colourOf = (logo) =>
  /<rect\b[^>]*\sfill="(#[0-9a-f]{6})"/iu.exec(logo)?.[1].toLowerCase();

/**
 * The page to draw. A name or an address that is too long gets smaller until it fits.
 *   name, text, address   what it says, in `lang`
 *   logo                  the logo, as SVG, on a tile with a dark colour
 *   family                false only for basis-app itself
 */
export function socialPage({ name, text, address, logo, family = true }, lang) {
  const colour = colourOf(logo);
  if (!colour) throw new Error(`The logo of ${name} has no tile with a colour like #1f4e79.`);
  return `<!doctype html>
<html lang="${lang}"><meta charset="utf-8"><title>${escape(name)}</title>
<style>
* { box-sizing: border-box; margin: 0 }
body { width: ${SIZE.width}px; height: ${SIZE.height}px; overflow: hidden; position: relative;
  font-family: Inter, system-ui, "Segoe UI", Roboto, sans-serif; background: ${colour}; color: #fff }
main { height: 512px; display: flex; align-items: center; gap: 60px; padding: 24px 80px 0 }
.logo { flex: none; background: #fff; border-radius: 72px; padding: 22px }
.logo img { display: block; width: 250px; height: 250px }
.words { flex: 1; min-width: 0 }
h1 { font-size: 108px; font-weight: 800; letter-spacing: -.03em; line-height: 1.1; white-space: nowrap }
p { font-size: 46px; font-weight: 500; line-height: 1.3; margin-top: 16px; text-wrap: balance }
footer { position: absolute; inset: auto 0 0; height: 128px; padding: 0 80px; background: #0004; color: #fff;
  display: flex; align-items: center; justify-content: space-between; gap: 40px }
.address { flex: 1; min-width: 0; font-size: 42px; font-weight: 700; letter-spacing: -.01em; white-space: nowrap }
.family { flex: none; display: flex; align-items: center; gap: 16px; font-size: 25px; line-height: 1.25 }
.family img { width: 60px; border-radius: 14px; box-shadow: 0 0 0 2px #fff9 }
.family b { display: block; font-size: 29px }
</style>
<main><div class="logo">${picture(logo)}</div>
<div class="words"><h1>${escape(name)}</h1><p>${escape(text)}</p></div></main>
<footer><div class="address">${escape(address)}</div>${
    family
      ? `<div class="family">${picture(familyLogo)}<div>${FAMILY[lang]}<b>basis-app.de</b></div></div>`
      : ""
  }</footer>
<script>
for (const element of document.querySelectorAll("h1, .address"))
  for (let size = parseFloat(getComputedStyle(element).fontSize); element.scrollWidth > element.clientWidth && size > 20; )
    element.style.fontSize = (size -= 2) + "px";
</script>
</html>`;
}

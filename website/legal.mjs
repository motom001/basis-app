/**
 * Legal notice (Impressum) and privacy policy, made from legal.json: the one place for the operator, the
 * addresses and the texts of every website of the family (docs/guides/legal-pages.md). The website publishes
 * that file as well. The German text is the binding one. The operator's address is the only personal data in
 * this repository, published on purpose: German law asks for it, and the operator agreed.
 */
import { readFileSync } from "node:fs";

export const source = JSON.parse(readFileSync(new URL("legal.json", import.meta.url), "utf8"));

const mail = (to) => `<a href="mailto:${to}">${to}</a>`;

/** What stands for the `{name}`s in the texts. */
function valuesIn(lang) {
  const { operator, mail: to, report, sites } = source;
  const { name, street, postalCode, city, country } = operator;
  return {
    name,
    address: [name, street, `${postalCode} ${city}`, country[lang]].join("<br>"),
    contact: mail(to.contact[lang]),
    privacy: mail(to.privacy[lang]),
    security: mail(to.security[lang]),
    report,
    sites: `<ul>${sites.map((site) => `<li><a href="${site}">${site.replace(/^https:\/\/|\/$/gu, "")}</a></li>`).join("")}</ul>`,
  };
}

/** "2027-01" as "Januar 2027". */
const month = (lang) =>
  new Date(`${source.changed}-01T00:00:00Z`).toLocaleDateString(lang === "de" ? "de-DE" : "en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

function bodyOf(page, lang) {
  const values = valuesIn(lang);
  const parts = source[page].map(
    ({ heading, html }) => (heading ? `<h2>${heading[lang]}</h2>\n` : "") + html[lang],
  );
  const end =
    lang === "de"
      ? `Stand: ${month(lang)}`
      : `As of ${month(lang)}. If the two versions differ, the German one applies.`;
  return [...parts, `<p class="quiet">${end}</p>`]
    .join("\n")
    .replace(/\{(\w+)\}/gu, (whole, name) => values[name] ?? whole);
}

const entry = (page, de, en) => ({
  file: { de, en },
  body: { de: bodyOf(page, "de"), en: bodyOf(page, "en") },
});

export const legal = {
  notice: entry("notice", "impressum.html", "legal-notice.html"),
  privacy: entry("privacy", "datenschutz.html", "privacy.html"),
};

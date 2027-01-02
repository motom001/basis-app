// Compares the published pages of the family with the guide "Website and README" (docs/guides/website-and-readme.md):
// navigation, language switch, footer, picture for shared links, and whether the links open. Keeps one issue with what
// differs: opened once, then edited, closed when nothing differs any more.
//
// Usage: GITHUB_TOKEN=… GITHUB_REPOSITORY=owner/repo node scripts/own-pages.mjs
//        node scripts/own-pages.mjs --dry-run   only says what differs; then it fails when something does
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fromEnv } from "./github.mjs";

export const TITLE = "Our published pages differ from the rules";

const HOME = { de: "https://basis-app.de/", en: "https://basis-app.de/en/" };
const MANUAL = { de: "https://basis-app.de/handbuch/", en: "https://basis-app.de/en/handbook/" };
const SHOWCASE = "https://basis-app.de/showcase/";
const github = (name) => `https://github.com/motom001/${name}`;
const part = (address, repository) => ({
  pages: { de: address, en: `${address}en/` },
  repository: github(repository),
  part: true,
});

/** `pages` is one page in each language, `part` says that a chip behind the name is expected. */
export const SITES = [
  { pages: HOME, repository: github("basis-app"), current: 0 },
  { pages: MANUAL, repository: github("basis-app"), part: true, current: 1 },
  part("https://apt.basis-app.de/", "basis-app-apt"),
  part("https://licenses.basis-app.de/", "basis-app-licenses"),
  part("https://homeassistant.basis-app.de/", "homeassistant-apps"),
];

const WORDS = {
  de: {
    navigation: ["Webseite", "Handbuch", "Vorführung", "Quellcode"],
    legal: ["https://basis-app.de/impressum.html", "https://basis-app.de/datenschutz.html"],
  },
  en: {
    navigation: ["Website", "Manual", "Showcase", "Source code"],
    legal: ["https://basis-app.de/en/legal-notice.html", "https://basis-app.de/en/privacy.html"],
  },
};
const SUPPORT = "https://github.com/sponsors/motom001";

const between = (html, tag) =>
  new RegExp(`<${tag}\\b[\\s\\S]*?</${tag}>`, "u").exec(html)?.[0] ?? "";
const anchors = (html, page) =>
  [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gu)].map(([, attributes, inner]) => ({
    href: new URL(/\bhref="([^"]*)"/u.exec(attributes)?.[1] ?? "", page).href,
    // Only what stands outside the tags.
    text: Array.from(inner.matchAll(/(?:^|>)([^<]*)/gu), ([, text]) => text)
      .join("")
      .trim(),
    current: attributes.includes('aria-current="page"'),
    brand: attributes.includes("ba-site-brand"),
  }));

/** What differs on one page, as sentences, and the links of its header and footer. */
export function differences(html, site, lang) {
  const page = site.pages[lang];
  const other = lang === "de" ? "en" : "de";
  const words = WORDS[lang];
  const found = [];
  const expect = (ok, text) => ok || found.push(text);

  const header = between(html, "header");
  const footer = between(html, "footer");
  if (!header || !footer) return { found: ["Header or footer is missing"], links: [] };

  const language = /<div class="ba-site-language"[\s\S]*?<\/div>/u.exec(header)?.[0] ?? "";
  // The parts of a page stand in a list (basis-app.de) or in a row of their own (@basis-app/tooling).
  const sections =
    /<ul class="sections"[\s\S]*?<\/ul>|<nav class="[^"]*ba-site-sections[\s\S]*?<\/nav>/u;
  const top = anchors(header.replace(language, "").replace(sections, ""), page);
  const brand = top.find((link) => link.brand);
  const navigation = top.filter((link) => !link.brand);

  expect(
    brand?.href === HOME[lang],
    `The logo leads to ${brand?.href ?? "nothing"}, not to ${HOME[lang]}`,
  );
  if (site.part)
    expect(
      header.includes("ba-site-brand__part"),
      "No chip behind the name says which part this is",
    );
  const texts = navigation.map((link) => link.text);
  expect(
    texts.join() === words.navigation.join(),
    `The navigation is "${texts.join(", ")}", not "${words.navigation.join(", ")}"`,
  );
  const targets = [HOME[lang], MANUAL[lang], SHOWCASE, site.repository];
  for (const [index, text] of words.navigation.entries()) {
    const link = navigation.find((one) => one.text === text);
    if (link)
      expect(
        link.href === targets[index],
        `"${text}" leads to ${link.href}, not to ${targets[index]}`,
      );
  }
  if (site.current !== undefined)
    expect(
      navigation[site.current]?.current,
      `"${words.navigation[site.current]}" is not marked as the current page`,
    );

  const [twin] = anchors(language, page);
  expect(
    language.includes(`<span aria-current="true">${lang.toUpperCase()}</span>`),
    "DE | EN is missing",
  );
  expect(
    twin?.href === site.pages[other],
    `${other.toUpperCase()} leads to ${twin?.href ?? "nothing"}`,
  );

  const bottom = anchors(footer, page);
  for (const address of [
    MANUAL[lang],
    site.repository,
    `${site.repository}/blob/main/LICENSE`,
    SUPPORT,
    ...words.legal,
  ])
    expect(
      bottom.some((link) => link.href === address),
      `The footer has no link to ${address}`,
    );
  // basis-app.de is where the sentence about the family leads.
  if (new URL(page).host !== new URL(HOME.de).host)
    expect(
      bottom.some((link) => link.href === HOME[lang] && /famil/iu.test(link.text)),
      "The footer does not name the family",
    );

  const picture = /<meta property="og:image" content="([^"]*)"/u.exec(html)?.[1];
  expect(
    picture?.endsWith(`-${lang}.png`),
    `The picture for shared links is ${picture ?? "missing"}`,
  );
  const links = [...top, twin, ...bottom].filter(Boolean).map((link) => link.href.split("#")[0]);
  return { found, links: [...new Set([...links, picture].filter(Boolean))] };
}

/** An address that answers, asked up to three times: one lost answer is no finding. */
export async function read(address, { get = fetch, wait = 2000 } = {}) {
  let problem;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((done) => setTimeout(done, wait * attempt));
    try {
      const answer = await get(address, { signal: AbortSignal.timeout(15_000) });
      const text = await answer.text();
      if (answer.ok) return { text };
      problem = `answers ${answer.status}`;
      if (answer.status === 404) break;
    } catch (error) {
      problem = `does not answer (${error.cause?.code ?? error.name})`;
    }
  }
  return { problem };
}

/** Every page with what differs on it; pages without a finding are left out. */
export async function check(sites = SITES, options = {}) {
  const asked = new Map();
  const ask = (address) => {
    if (!asked.has(address)) asked.set(address, read(address, options));
    return asked.get(address);
  };
  const pages = sites.flatMap((site) => ["de", "en"].map((lang) => ({ site, lang })));
  const results = await Promise.all(
    pages.map(async ({ site, lang }) => {
      const page = site.pages[lang];
      const { text, problem } = await ask(page);
      if (problem) return { page, found: [`The page ${problem}`] };
      const { found, links } = differences(text, site, lang);
      for (const link of links) {
        const answer = await ask(link);
        // GitHub turns away who asks too often; that says nothing about the link.
        if (answer.problem && !/ (?:403|429)$/u.test(answer.problem))
          found.push(`${link} ${answer.problem}`);
      }
      return { page, found };
    }),
  );
  return results.filter(({ found }) => found.length > 0);
}

export const bodyOf = (results) =>
  [
    "As Mo I want every published page to follow the [guide for websites](https://github.com/motom001/basis-app/blob/main/docs/guides/website-and-readme.md), so that people find their way on each of them.",
    "`scripts/own-pages.mjs` looks once a day. This issue is edited after each run and closes when nothing differs any more.",
    ...results.map(
      ({ page, found }) => `### ${page}\n\n${found.map((text) => `- ${text}`).join("\n")}`,
    ),
  ].join("\n\n");

/** Opens, edits or closes the one issue. */
export async function keepIssue(results, { api, all }) {
  const own = await all(`/issues?state=all&creator=${encodeURIComponent("github-actions[bot]")}`);
  const issue = own.find((one) => one.title === TITLE && !one.pull_request);
  if (results.length === 0) {
    if (issue?.state !== "open") return "Nothing differs.";
    await api("PATCH", `/issues/${issue.number}`, { state: "closed", state_reason: "completed" });
    return `#${issue.number} closed: nothing differs any more`;
  }
  const body = bodyOf(results);
  if (issue) {
    await api("PATCH", `/issues/${issue.number}`, { body, state: "open" });
    return `#${issue.number} updated`;
  }
  const labels = ["type:bug", "severity:low", "size:S", "persona:mo", "package:repo"];
  const { number } = await api("POST", "/issues", { title: TITLE, body, labels, type: "Bug" });
  return `#${number} opened`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const results = await check();
  for (const { page, found } of results)
    console.log(`${page}\n${found.map((text) => `  ${text}`).join("\n")}`);
  if (!process.argv.includes("--dry-run")) console.log(await keepIssue(results, fromEnv()));
  else if (results.length > 0) process.exitCode = 1;
  else console.log("Nothing differs.");
}

import { describe, expect, it } from "vitest";
import { website } from "../packages/tooling/website/index.mjs";
import { page } from "../website/build.mjs";
import { check, differences, keepIssue, read, SITES, TITLE } from "./own-pages.mjs";

const [home, , apt] = SITES;
const showcase = { de: "Vorführung", en: "Showcase" };
const built = (options = {}) => {
  const site = website({
    app: { id: "basis-app-apt", name: "basis-app" },
    address: apt.pages.de,
    repository: apt.repository,
    home: home.pages,
    manual: SITES[1].pages,
    navigation: (lang) => [
      { id: "demo", href: "https://basis-app.de/showcase/", text: showcase[lang] },
    ],
    ...options,
  });
  return (lang) =>
    site.page({
      lang,
      path: lang === "de" ? "" : "en/",
      languages: { de: "", en: "en/" },
      title: "apt",
      description: "apt",
      part: "apt",
      main: "",
      sections: [{ id: "apps", text: "Apps" }],
    });
};

describe("the check of our own pages", () => {
  it.each(["de", "en"])("finds nothing on basis-app.de as it is built, in %s", (lang) => {
    expect(differences(page(lang), home, lang).found).toEqual([]);
  });

  it.each(["de", "en"])("finds nothing on a part made with the shared tool, in %s", (lang) => {
    expect(differences(built()(lang), apt, lang).found).toEqual([]);
  });

  it("says what differs in header and footer", () => {
    const html = built({ navigation: () => [], repository: "https://github.com/motom001/other" })(
      "de",
    )
      .replace("ba-site-brand__part", "")
      .replace("impressum.html", "elsewhere.html");
    const { found } = differences(html, apt, "de");
    expect(found.join("\n")).toMatch(/No chip/u);
    expect(found.join("\n")).toMatch(/The navigation is "Webseite, Handbuch, Quellcode", not/u);
    expect(found.join("\n")).toMatch(/"Quellcode" leads to https:\/\/github.com\/motom001\/other/u);
    expect(found.join("\n")).toMatch(/no link to https:\/\/basis-app.de\/impressum.html/u);
    expect(differences("<p>Empty</p>", apt, "de").found).toHaveLength(1);
  });

  it("asks again before it calls an address lost, and names a dead link", async () => {
    let asked = 0;
    const get = async () =>
      ++asked < 3 ? new Response("", { status: 503 }) : new Response("here");
    expect(await read("https://a.example/", { get, wait: 0 })).toEqual({ text: "here" });
    const html = built();
    const pages = { [apt.pages.de]: html("de"), [apt.pages.en]: html("en") };
    const dead = "https://basis-app.de/datenschutz.html";
    const results = await check([apt], {
      wait: 0,
      get: async (address) =>
        address === dead ? new Response("", { status: 404 }) : new Response(pages[address] ?? "ok"),
    });
    expect(results).toEqual([{ page: apt.pages.de, found: [`${dead} answers 404`] }]);
  });

  it("opens one issue, edits it, and closes it when all is well", async () => {
    const calls = [];
    const client = (issues) => ({
      all: async () => issues,
      api: async (method, path, body) => (calls.push([method, path, body.state]), { number: 7 }),
    });
    const results = [{ page: apt.pages.de, found: ["Something"] }];
    const open = { number: 7, title: TITLE, state: "open" };
    await keepIssue(results, client([]));
    await keepIssue(results, client([open]));
    await keepIssue([], client([open]));
    await keepIssue([], client([{ ...open, state: "closed" }]));
    expect(calls).toEqual([
      ["POST", "/issues", undefined],
      ["PATCH", "/issues/7", "open"],
      ["PATCH", "/issues/7", "closed"],
    ]);
  });
});

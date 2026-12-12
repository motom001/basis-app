import { describe, expect, it } from "vitest";
import {
  anchorKnown,
  checkLanguage,
  checkRegion,
  checkTips,
  checkTours,
  readAnchors,
} from "./kinds.js";

const anchors = readAnchors([
  { anchor: "menu", page: "/start", phone: true },
  { anchor: "settings.section:<key>" },
  { anchor: "list.filter" },
  { nothing: true },
]);
const t = (en: string, de = en) => ({ en, de });

describe("anchors", () => {
  it("knows names and patterns", () => {
    expect(anchors).toHaveLength(3);
    expect(anchorKnown("menu", anchors)?.page).toBe("/start");
    expect(anchorKnown("settings.section:backup", anchors)).toBeTruthy();
    expect(anchorKnown("settings.section:", anchors)).toBeUndefined();
    expect(anchorKnown("settings.section:a b", anchors)).toBeUndefined();
    expect(anchorKnown("#some-id", anchors)).toBeUndefined();
  });
});

describe("tours", () => {
  const tour = {
    key: "first",
    title: t("First steps", "Erste Schritte"),
    description: t("Where things are.", "Wo alles ist."),
    start: "afterInstall",
    steps: [
      {
        key: "a",
        title: t("Menu"),
        text: t("Here."),
        target: "menu",
        place: t("top right", "oben rechts"),
      },
    ],
  };

  it("accepts a tour on known anchors", () => {
    expect(checkTours([tour], anchors)).toEqual([]);
  });

  it("names unknown anchors, missing German, missing place and a second start after installing", () => {
    const bad = {
      ...tour,
      key: "second",
      title: { en: "Only English" },
      steps: [{ key: "a", title: t("A"), text: t("<b>x</b>"), target: ["menu", "#id"] }],
    };
    expect(checkTours([tour, bad, { ...tour }], anchors)).toEqual([
      'tour "first": the key is there twice',
      'tour "second".title: the German text (de) is missing',
      'tour "second": only one tour per package may start after installing',
      'tour "second" step "a".text.en: control characters or angle brackets',
      'tour "second" step "a".text.de: control characters or angle brackets',
      'tour "second" step "a": unknown anchor "#id"',
      'tour "second" step "a".place: text in English and German (en, de) is missing',
    ]);
  });
});

describe("audience, page to open and area", () => {
  it("accepts for, open and area, and names wrong values", () => {
    const step = { key: "a", title: t("A"), text: t("B."), for: "admins" };
    const tour = { key: "x", title: t("X"), description: t("Y."), steps: [step] };
    expect(checkTours([{ ...tour, for: "everyone", open: "/workbench/backup" }], anchors)).toEqual(
      [],
    );
    expect(checkTours([{ ...tour, for: "all", open: "workbench" }], anchors)).toEqual([
      'tour "x".for: everyone or admins',
      'tour "x".open: a page of the app, e.g. /workbench/backup',
    ]);
    const tip = { key: "a", text: t("Look."), target: "menu" };
    expect(
      checkTips([{ ...tip, for: "admins", area: "backup" }], anchors, { version: "1.0.0" }),
    ).toEqual([]);
    expect(checkTips([{ ...tip, for: "x", area: "A B" }], anchors, { version: "1.0.0" })).toEqual([
      'tip "a".for: everyone or admins',
      'tip "a".area: the name of an area, e.g. backup',
    ]);
  });
});

describe("tips", () => {
  const m = { version: "1.2.0" };
  it("points at exactly one of anchor, tour or manual", () => {
    expect(checkTips([{ key: "a", text: t("Look here."), target: "menu" }], anchors, m)).toEqual(
      [],
    );
    expect(
      checkTips([{ key: "a", text: t("Try it."), tour: "first" }], anchors, m, ["first"]),
    ).toEqual([]);
    expect(
      checkTips([{ key: "a", text: t("Read."), manual: "/admin/packages/" }], anchors, m),
    ).toEqual([]);
    expect(
      checkTips([{ key: "a", text: t("Two."), target: "menu", manual: "/x/" }], anchors, m),
    ).toEqual(['tip "a": exactly one of target (anchor), tour or manual']);
  });

  it("refuses anchors without a page, other tours, long texts and a future version", () => {
    const p = checkTips(
      [
        { key: "a", text: t("One. Two. Three."), target: "list.filter" },
        { key: "b", text: t("x".repeat(161)), tour: "elsewhere", since: "2.0.0" },
      ],
      anchors,
      m,
    );
    expect(p).toEqual([
      'tip "a".text.en: at most 2 sentences',
      'tip "a".text.de: at most 2 sentences',
      'tip "a": the anchor "list.filter" has no fixed page; a tip cannot point at it',
      'tip "b".text.en: 161 characters, at most 160',
      'tip "b".text.de: 161 characters, at most 160',
      'tip "b": unknown tour "elsewhere"; only tours of this package',
      'tip "b".since: 2.0.0 is newer than the package (1.2.0)',
    ]);
  });
});

describe("language and region", () => {
  it("checks a language pack", () => {
    expect(
      checkLanguage({ code: "fr", machine: true, app: "0.6.0", texts: { "a.b": "Bonjour" } }),
    ).toEqual([]);
    expect(checkLanguage({ code: "French", texts: [] })).toEqual([
      "code: a language code, e.g. fr or pt-BR",
      "texts: a map of text key to text",
    ]);
  });

  it("checks a region", () => {
    expect(checkRegion({ code: "DE-BY", name: t("Bavaria", "Bayern") })).toEqual([]);
    expect(checkRegion({ code: "de" })).toHaveLength(2);
  });
});

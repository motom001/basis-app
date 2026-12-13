import { describe, expect, it } from "vitest";
import {
  folded,
  headingAnchor,
  manualFromMarkdown,
  manualFromMkdocs,
  searchManual,
  withoutHtml,
} from "./manual.js";

const MKDOCS = {
  config: { lang: ["de"] },
  docs: [
    { location: "", title: "Start", text: "<p>Welcome to the house app.</p>" },
    { location: "backup/", title: "Backup", text: "<p>Keep a copy &amp; restore it.</p>" },
    {
      location: "backup/#restore",
      title: "Restore",
      text: "<p>Choose a backup and press <strong>Restore</strong>. Kündigen is unrelated.</p>",
    },
    { location: 42, title: "Broken" },
    { location: "x/", title: "  " },
  ],
};

describe("manual from mkdocs", () => {
  it("reads pages and sections, drops broken entries", () => {
    const m = manualFromMkdocs(MKDOCS);
    expect(m.map((s) => s.path)).toEqual(["", "backup/", "backup/#restore"]);
    expect(m[2]).toMatchObject({ title: "Restore", page: "Backup", isPage: false });
    expect(m[1]).toMatchObject({ isPage: true, page: "Backup", text: "Keep a copy & restore it." });
    expect(manualFromMkdocs(null)).toEqual([]);
    expect(manualFromMkdocs({ docs: "no" })).toEqual([]);
  });

  it("turns HTML into plain text", () => {
    expect(withoutHtml("<b>a</b>&nbsp;&#x41;&#66; &unknown;")).toBe("a AB &unknown;");
  });
});

describe("manual from Markdown", () => {
  it("splits at headings, keeps code out of headings", () => {
    const m = manualFromMarkdown([
      {
        path: "backup.md",
        markdown: [
          "# Backup",
          "",
          "Intro with a [link](https://example.org) and `code`.",
          "",
          "## Restore a backup",
          "Press **Restore**.",
          "```sh",
          "# not a heading",
          "```",
          "### Über Umlaute",
          "Text.",
        ].join("\n"),
      },
    ]);
    expect(m.map((s) => [s.path, s.title, s.page])).toEqual([
      ["backup.md", "Backup", "Backup"],
      ["backup.md#restore-a-backup", "Restore a backup", "Backup"],
      ["backup.md#über-umlaute", "Über Umlaute", "Backup"],
    ]);
    expect(m[0]?.text).toBe("Intro with a link and code.");
    expect(m[1]?.text).toBe("Press Restore.");
  });

  it("makes anchors like GitHub", () => {
    expect(headingAnchor("Restore: a backup (fast)")).toBe("restore-a-backup-fast");
  });
});

describe("search", () => {
  const m = manualFromMkdocs(MKDOCS);

  it("folds case, accents and umlaut spellings", () => {
    expect(folded("Kündigen").s).toBe(folded("KUENDIGEN").s);
    expect(folded("Straße").s).toBe("strasse");
    expect(searchManual(m, "kuendigen").map((x) => x.section.path)).toEqual(["backup/#restore"]);
  });

  it("puts title hits first and needs every word", () => {
    const hits = searchManual(m, "restore");
    expect(hits.map((x) => x.section.path)).toEqual(["backup/#restore", "backup/"]);
    expect(hits[0]?.title).toEqual([{ text: "Restore", hit: true }]);
    expect(searchManual(m, "restore welcome")).toEqual([]);
    expect(searchManual(m, "  ")).toEqual([]);
  });

  it("marks the places in the excerpt and cuts long texts", () => {
    const long = manualFromMkdocs({
      docs: [
        { location: "a/", title: "A", text: `${"word ".repeat(40)}needle ${"tail ".repeat(40)}` },
      ],
    });
    const [hit] = searchManual(long, "needle");
    const parts = hit?.excerpt ?? [];
    expect(parts[0]).toEqual({ text: "… ", hit: false });
    expect(parts.find((p) => p.hit)).toEqual({ text: "needle", hit: true });
    expect(parts[parts.length - 1]).toEqual({ text: " …", hit: false });
  });

  it("stops at max hits", () => {
    const many = manualFromMkdocs({
      docs: Array.from({ length: 20 }, (_, i) => ({
        location: `p${i}/`,
        title: `Page ${i}`,
        text: "x",
      })),
    });
    expect(searchManual(many, "page", 5)).toHaveLength(5);
  });
});

import { describe, expect, it } from "vitest";
import { manualPages, showcaseAsk, showcaseManual } from "./assistant.js";

describe("the showcase's assistant", () => {
  it("takes the manual pages of the language, without the language switch", async () => {
    const pages = {
      "../../../../docs/manual/backup.md": () =>
        Promise.resolve("# Backup\n\n**English** · [Deutsch](backup.de.md)\n\nText."),
      "../../../../docs/manual/backup.de.md": () => Promise.resolve("# Sicherung\n\nText."),
    };
    expect(await manualPages("de", pages)).toEqual([
      { path: "backup.de.md", markdown: "# Sicherung\n\nText." },
    ]);
    const [en] = await manualPages("en", pages);
    expect(en?.path).toBe("backup.md");
    expect(en?.markdown).not.toContain("Deutsch");
  });

  it("reads basis-app's own manual and links it on GitHub", async () => {
    const manual = showcaseManual("en");
    const sections = (await manual.load()) ?? [];
    expect(sections.length).toBeGreaterThan(20);
    expect(sections.every((s) => !s.path.endsWith(".de.md"))).toBe(true);
    expect(manual.href("backup.md#back-up-now")).toBe(
      "https://github.com/motom001/basis-app/blob/main/docs/manual/backup.md#back-up-now",
    );
  });

  it("answers from the manual, always marked as an example", async () => {
    const manual = showcaseManual("de");
    const ask = showcaseAsk("de", manual);
    const answer = await ask.ask(
      "Wie stelle ich eine Sicherung wieder her?",
      [],
      new AbortController().signal,
    );
    expect(answer.example).toBe(true);
    expect(answer.text).toContain("Beispielantwort");
    expect(answer.sources?.length).toBeGreaterThan(0);
    const none = await ask.ask("xyzzy", [], new AbortController().signal);
    expect(none).toMatchObject({ example: true });
    expect(none.sources).toBeUndefined();
  });
});

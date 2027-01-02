import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cuts, shorter } from "./cut.mjs";
import { feedOf, prepare } from "./feed.mjs";
import { newest, plan } from "./plan.mjs";
import { problems, readScript } from "./script.mjs";

const words = { title: "T", short: "S", text: "X", tags: ["a"], steps: ["one", "two"] };
const video = (more = {}) => ({
  ...{ id: "add-a-room", area: "start", since: "1.0.0", de: { ...words }, en: { ...words } },
  ...more,
});
const made = { seconds: 9, width: 1920, height: 1080, steps: [0.3, 4] };

describe("videos.json", () => {
  it("takes a recorded and a finished video", () => {
    const file = (name) => ({ ...words, file: name, times: [0, 3] });
    const ready = video({
      ...{ id: "on-the-iphone", device: "ios", de: file("ready/a.mp4") },
      en: file("https://github.com/motom001/demo/releases/download/videos/a.mp4"),
    });
    expect(problems([video(), ready])).toEqual([]);
  });

  it.each([
    ["an id that is a path", { id: "../a" }, '"id"'],
    ["an unknown area", { area: "else" }, '"area"'],
    ["a device that is not recorded, without a file", { device: "ios" }, 'needs "file"'],
    ["no version", { since: "soon" }, '"since"'],
    ["a manual without https", { manual: { de: "javascript:1", en: "https://a" } }, '"manual.de"'],
    ["a missing text", { en: { ...words, text: " " } }, '"en.text"'],
    ["different steps", { en: { ...words, steps: ["one"] } }, "same number of steps"],
    ["a file outside", { de: { ...words, file: "../a.mp4", times: [0, 1] } }, '"de.file"'],
    ["a foreign file", { de: { ...words, file: "https://a.b/a.mp4", times: [0, 1] } }, '"de.file"'],
    ["times out of order", { de: { ...words, file: "a.mp4", times: [3, 1] } }, '"de.times"'],
  ])("says what is wrong: %s", (_, more, sentence) => {
    expect(problems([video(more)]).join("\n")).toContain(sentence);
  });

  it("names an id that is there twice, and an empty list", () => {
    expect(problems([video(), video()])).toEqual(["add-a-room: the id is there twice"]);
    expect(problems([])).toHaveLength(1);
  });

  it("that of the showcase is right", () => {
    expect(readScript("examples/showcase/videos").length).toBeGreaterThan(0);
  });
});

describe("Cutting out the waiting", () => {
  it("keeps a moment of each pause and moves the steps with it", () => {
    const parts = cuts([[2, 10]], [0, 9]);
    expect(parts.length).toBeGreaterThan(0);
    const away = parts.reduce((sum, [from, to]) => sum + to - from, 0);
    expect(shorter(12, parts)).toBeCloseTo(12 - away);
    expect(shorter(0, parts)).toBe(0);
  });
});

describe("The list beside the videos", () => {
  const both = { "add-a-room": { de: made, en: made } };
  const about = { script: [video()], app: "demo", version: "1.1.0", date: "2027-01-01" };

  it("names the version of a complete run", () => {
    const feed = feedOf({ ...about, recorded: both });
    expect(feed.version).toBe("1.1.0");
    expect(feed.videos[0].de).toMatchObject({
      file: "de/add-a-room.mp4",
      steps: [
        [0.3, "one"],
        [4, "two"],
      ],
    });
  });

  it("keeps the old video and the old version when one failed", () => {
    const before = feedOf({ ...about, version: "1.0.0", recorded: both });
    const feed = feedOf({ ...about, recorded: { "add-a-room": { de: made } }, before });
    expect(feed.version).toBe("1.0.0");
    expect(feed.videos[0].de.version).toBe("1.1.0");
    expect(feed.videos[0].en.version).toBe("1.0.0");
  });

  it("refuses times that do not fit", () => {
    const wrong = { "add-a-room": { de: { ...made, steps: [1] }, en: made } };
    expect(() => feedOf({ ...about, recorded: wrong })).toThrow("do not fit");
  });

  describe("on the disk", () => {
    let folder;
    beforeEach(() => {
      folder = mkdtempSync(join(tmpdir(), "videos-"));
      for (const lang of ["de", "en"]) {
        mkdirSync(join(folder, "out", lang), { recursive: true });
        for (const end of ["mp4", "webp"])
          writeFileSync(join(folder, "out", lang, `add-a-room.${end}`), "x");
      }
      writeFileSync(join(folder, "out", "videos.json"), JSON.stringify([video()]));
      writeFileSync(join(folder, "out", "recorded.json"), JSON.stringify(both));
    });
    afterEach(() => rmSync(folder, { recursive: true, force: true }));
    const go = () =>
      prepare({
        ...{ from: join(folder, "out"), to: join(folder, "up"), app: "demo" },
        ...{ version: "1.1.0", date: "2027-01-01" },
      });

    it("separates the videos from the list", () => {
      go();
      const list = JSON.parse(readFileSync(join(folder, "up/list/demo/videos.json"), "utf8"));
      expect(list.app).toBe("demo");
      expect(readFileSync(join(folder, "up/media/demo/en/add-a-room.mp4"), "utf8")).toBe("x");
    });

    it("lets no other file through", () => {
      writeFileSync(join(folder, "out/de/index.html"), "x");
      expect(go).toThrow("does not belong");
    });

    it("notices a missing file", () => {
      rmSync(join(folder, "out/en/add-a-room.webp"));
      expect(go).toThrow("is missing");
    });
  });
});

describe("Which apps are due", () => {
  const release = (tag_name, more) => ({ tag_name, draft: false, prerelease: false, ...more });

  it("takes the highest version with the prefix of the app", () => {
    const list = [
      ...[release("v1.9.0"), release("v1.10.0"), release("ui-v3.0.0")],
      release("v2.0.0", { prerelease: true }),
    ];
    expect(newest(list)).toEqual({ tag: "v1.10.0", version: "1.10.0" });
    expect(newest(list, "ui-v").version).toBe("3.0.0");
    expect(newest([])).toBeUndefined();
  });

  const apps = [{ id: "demo", repository: "demo/demo-house" }];
  const answers =
    (online, script = {}) =>
    async (address) => {
      if (address.includes("/releases")) return [release("v1.1.0")];
      return address.includes("/contents/") ? script : online;
    };

  it("an app with a newer release, or without videos so far", async () => {
    for (const online of [undefined, { version: "1.0.0" }])
      expect(await plan({ apps, get: answers(online) })).toMatchObject([{ tag: "v1.1.0" }]);
  });

  it("not one whose videos are up to date, unless it is asked for", async () => {
    const get = answers({ version: "1.1.0" });
    expect(await plan({ apps, get })).toEqual([]);
    expect(await plan({ apps, get, only: "demo" })).toHaveLength(1);
    await expect(plan({ apps, get, only: "else" })).rejects.toThrow("no app else");
  });

  it("not one that brings no videos", async () => {
    const get = async (address) =>
      address.includes("/releases") ? [release("v1.1.0")] : undefined;
    expect(await plan({ apps, get })).toEqual([]);
  });
});

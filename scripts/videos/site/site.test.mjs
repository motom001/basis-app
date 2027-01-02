import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { build, collect } from "./build.mjs";
import { compare } from "./versions.mjs";

const entry = (id, more) => ({
  ...{ id, pfad: "/videos/", dauer: 61, seit: "0.30.0", handbuch: "https://example.org/" },
  ...{ titel: "Briefe <ablegen>", bereich: "Library", kurz: "Kurz", text: "Text" },
  ...{ stichwoerter: ["Post & Papier"], schritte: [[0, "Öffnen"]], ...more },
});
const page = (list) =>
  `<html><script id="daten" type="application/json">${JSON.stringify(list)}</script></html>`;
const words = (lang) => ({
  ...{ title: "A room", short: "S", text: "X", tags: ["Rooms"], steps: [[0.3, "one"]] },
  ...{ seconds: 9, width: 780, height: 1800, version: "1.1.0", date: "2027-01-02" },
  ...{ file: `${lang}/room.mp4`, picture: `${lang}/room.webp` },
});
const app = (more) => ({
  ...{ name: "Demo", color: "#123456", repository: "motom001/basis-app", logo: "website/logo.svg" },
  ...{ home: { de: "https://example.org/", en: "https://example.org/en/" }, ...more },
});
const apps = [
  app({ id: "basis-app" }),
  app({ id: "ablago", online: "https://cdn.ablago.app/" }),
  app({ id: "later" }),
];
const answers = (address) => {
  if (!address.includes("ablago")) return new Response("", { status: 404 });
  const list = [entry("paket-holen"), entry("post")];
  const headers = { "last-modified": "Fri, 01 Jan 2027 10:00:00 GMT" };
  return new Response(page(address.endsWith("en/") ? list.slice(0, 1) : list), { headers });
};

describe("The page with the videos of all apps", () => {
  let folder;
  let found;
  const read = (path) => readFileSync(join(folder, "pages", path, "index.html"), "utf8");
  beforeAll(async () => {
    folder = mkdtempSync(join(tmpdir(), "videos-site-"));
    mkdirSync(join(folder, "list/basis-app"), { recursive: true });
    const video = { id: "room", area: "start", device: "phone", since: "1.1.0" };
    writeFileSync(
      join(folder, "list/basis-app/videos.json"),
      JSON.stringify({
        version: "1.1.0",
        videos: [{ ...video, de: words("de"), en: words("en") }],
      }),
    );
    found = await collect(folder, apps, async (address) => answers(address));
    build(folder, found);
  });
  afterAll(() => rmSync(folder, { recursive: true, force: true }));

  it("leaves out an app without videos", () => {
    expect(found.map((one) => one.id)).toEqual(["basis-app", "ablago"]);
  });

  it("shows the videos of Ablago from its own web space", () => {
    expect(read("ablago/post")).toContain('src="https://cdn.ablago.app/videos/post.mp4"');
    expect(found[1].videos.map((video) => video.area)).toEqual(["packages", "use"]);
  });

  it("writes no text as HTML", () => {
    for (const path of ["", "ablago/post", "ablago/post/embed"]) {
      expect(read(path)).toContain("Briefe &lt;ablegen&gt;");
      expect(read(path)).not.toContain("<ablegen>");
    }
  });

  it("has a page for each language a video is there in", () => {
    expect(read("en/basis-app/room")).toContain("videos/basis-app/en/room.mp4?2027-01-02");
    expect(existsSync(join(folder, "pages/en/ablago/post"))).toBe(false);
    // Then the switch leads to the overview.
    expect(read("ablago/post")).toMatch(/href="\.\.\/\.\.\/en\/"[^>]*hreflang="en"/u);
  });

  it("names every file and page it links to", () => {
    const missing = [];
    for (const path of ["", "en", "basis-app/room", "en/basis-app/room", "basis-app/room/embed"])
      for (const [, link] of read(path).matchAll(/ (?:href|src|poster)="([^"#]+)"/gu)) {
        const target = join(folder, "pages", path, link.replace(/\?.*$/u, ""));
        // The media are not there in this test.
        const own = !/^(?:https?|mailto):/u.test(link) && !target.includes("/videos/");
        if (own && !existsSync(target)) missing.push(`${path}: ${link}`);
      }
    expect(missing).toEqual([]);
  });

  it("fails when the page of Ablago carries no list any more", async () => {
    const get = async () => new Response("<html></html>");
    await expect(collect(folder, apps, get)).rejects.toThrow("no list");
  });
});

it("compares versions by number", () => {
  expect(["0.9.0", "0.100.1", "0.24.0"].sort(compare)).toEqual(["0.9.0", "0.24.0", "0.100.1"]);
});

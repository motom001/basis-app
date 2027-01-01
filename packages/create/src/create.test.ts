import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getFileInfo } from "prettier";
// @ts-expect-error -- a plain script of the repository without types
import { checkLabels, mergeLabels, parseLabels } from "../../../scripts/labels.mjs";
import { appFiles, idOf, labelIdOf, prefixOf, problems, writeApp } from "./create.js";

const pantry = {
  name: "Demo pantry",
  prefix: "PANTRY",
  colour: "#2F6F4F",
  repository: "example/demo-pantry",
};
const text = (path: string) => String(appFiles(pantry).get(path));

describe("answers", () => {
  it("make folder and prefix from the name", () => {
    expect(idOf("Demo pantry")).toBe("demo-pantry");
    expect(idOf("Köche & Söhne")).toBe("koeche-soehne");
    expect(idOf("Κήπος")).toBe("new-app");
    expect(prefixOf("Demo pantry")).toBe("DEMO_PANTRY");
    expect(problems.prefix(prefixOf("42 things"))).toBeNull();
  });

  it("make an id for the label of the image that fits its pattern (#652)", () => {
    expect(labelIdOf("DomusArca")).toBe("domusarca");
    expect(labelIdOf("Demo pantry")).toBe("demo_pantry");
    for (const name of ["42 things", "X", "7", "Κήπος", "ß".repeat(40), `${"x".repeat(39)} y`])
      expect(labelIdOf(name), name).toMatch(/^[a-z][a-z0-9_]{1,39}$/u);
  });

  it("are refused with a sentence", () => {
    expect(problems.name("Demo pantry")).toBeNull();
    for (const name of ["", '"; alert(1)', "<b>", "{{name}}", "x".repeat(41)])
      expect(problems.name(name)).toMatch(/letters/u);
    expect(problems.prefix("pantry")).toMatch(/PANTRY/u);
    expect(problems.colour("green")).toMatch(/#2f6f4f/u);
    expect(() => appFiles({ ...pantry, repository: "pantry" })).toThrow(/owner\/name/u);
  });
});

describe("the files of a new app", () => {
  it("carry the answers and leave no blank unfilled", () => {
    expect(text("shared/app.ts")).toContain('name: "Demo pantry"');
    expect(text("shared/app.ts")).toContain('colour: "#2f6f4f"');
    expect(text("README.md")).toContain("PANTRY_PORT");
    for (const [path, content] of appFiles(pantry))
      if (typeof content === "string") expect(content, path).not.toMatch(/\{\{\w+\}\}/u);
  });

  it("bring dot files, licence, logo and a package.json with every version", () => {
    const files = appFiles(pantry);
    for (const path of [".gitignore", ".prettierrc.json", ".oxlintrc.json", "LICENSE"])
      expect(files.has(path), path).toBe(true);
    expect(text("public/logo.svg")).toContain("<title>Demo pantry</title>");
    const { name, dependencies } = JSON.parse(text("package.json")) as {
      name: string;
      dependencies: Record<string, string>;
    };
    expect(name).toBe("demo-pantry");
    expect(dependencies["@basis-app/server"]).toMatch(/^\^?\d/u);
  });

  it("ask for support only in an app of the family", () => {
    const family = appFiles({ ...pantry, repository: "motom001/pantry" });
    const sponsor = "https://github.com/sponsors/motom001";
    for (const path of ["shared/app.ts", "README.md", "README.de.md"]) {
      expect(String(family.get(path)), path).toContain(sponsor);
      expect(text(path), path).not.toContain("github.com/sponsors");
    }
    expect(family.get(".github/FUNDING.yml")).toBe("github: motom001\n");
    expect(appFiles(pantry).has(".github/FUNDING.yml")).toBe(false);
  });

  it("have a German twin for every page people read", () => {
    const pages = [...appFiles(pantry).keys()].filter((p) => p.endsWith(".md"));
    for (const page of pages.filter((p) => !p.endsWith(".de.md") && p !== "CLAUDE.md"))
      expect(pages).toContain(page.replace(/\.md$/u, ".de.md"));
  });

  it("name the same personas in docs, labels and issue forms (#357)", () => {
    const shared = parseLabels(
      readFileSync(new URL("../../../.github/labels.yml", import.meta.url), "utf8"),
    );
    const merged = mergeLabels(parseLabels(text(".github/labels.yml")), shared);
    expect(checkLabels(merged)).toEqual([]);
    const names = (merged.labels as { name: string }[]).map((l) => l.name);
    const personas = names.filter((n) => n.startsWith("persona:"));
    expect(personas).toEqual(["persona:alex", "persona:sam", "persona:dana"]);
    for (const page of ["docs/personas.md", "docs/personas.de.md"])
      expect([...text(page).matchAll(/^## .*`(persona:\w+)`$/gmu)].map((m) => m[1])).toEqual(
        personas,
      );
    for (const form of ["need", "wish"]) {
      const content = text(`.github/ISSUE_TEMPLATE/${form}.yml`);
      expect(
        [...content.matchAll(/^ {8}- (\w+),/gmu)].map((m) => `persona:${m[1]?.toLowerCase()}`),
      ).toEqual(personas);
      expect(names).toContain(/labels: \["([^"]+)"\]/u.exec(content)?.[1]);
      expect(content).toContain("As <persona> I");
    }
    const ideas = text(".github/DISCUSSION_TEMPLATE/ideas.yml");
    expect(
      [...ideas.matchAll(/^ {8}- (\w+),/gmu)].map((m) => `persona:${m[1]?.toLowerCase()}`),
    ).toEqual(personas);
  });

  it("ask in the discussions who uses the app, by its name (#751)", () => {
    const form = text(".github/DISCUSSION_TEMPLATE/show-and-tell.yml");
    expect(form).toContain('title: "I use Demo pantry · Ich nutze Demo pantry"');
    for (const id of ["since", "version-now", "runs-on", "installed"])
      expect(form).toContain(`id: ${id}\n`);
    const links = text(".github/ISSUE_TEMPLATE/config.yml");
    for (const category of ["ideas", "show-and-tell"])
      expect(links).toContain(`/example/demo-pantry/discussions/new?category=${category}\n`);
  });

  it("count their versions from the number they start with (#580)", () => {
    const { version } = JSON.parse(text("package.json")) as { version: string };
    expect(version).toBe("0.1.0");
    expect(JSON.parse(text(".github/release-please-manifest.json"))).toEqual({ ".": version });
    expect(text(".github/workflows/release.yml")).toContain("release-please-config.json");
  });

  it("leave the format of what the release pull request writes to release-please (#633)", async () => {
    const folder = join(mkdtempSync(join(tmpdir(), "app-")), "pantry");
    writeApp(folder, pantry);
    const ignorePath = join(folder, ".prettierignore");
    const ignored = async (path: string) =>
      (await getFileInfo(join(folder, path), { ignorePath, resolveConfig: false })).ignored;
    expect(await ignored(".github/release-please-manifest.json")).toBe(true);
    expect(await ignored("CHANGELOG.md")).toBe(true);
    expect(await ignored("package.json")).toBe(false);
  });

  it("bring an image that says who the app is (#652)", () => {
    const labels = Object.fromEntries(
      [...text("Dockerfile").matchAll(/^(?:LABEL| {5}) ([\w.-]+)="([^"]*)"/gmu)].map((m) => [
        m[1],
        m[2],
      ]),
    );
    expect(labels).toMatchObject({
      "de.basis-app.schema": "1",
      "de.basis-app.id": "demo_pantry",
      "org.opencontainers.image.title": "Demo pantry",
      "org.opencontainers.image.source": "https://github.com/example/demo-pantry",
    });
    expect(text("Dockerfile")).toContain("127.0.0.1:${PANTRY_PORT}/api/status");
    expect(text(".github/workflows/image.yml")).toContain('image: "demo-pantry"');
    const compose = String(
      appFiles({ ...pantry, repository: "Example/pantry" }).get("docker-compose.yml"),
    );
    expect(compose).toContain('image: "ghcr.io/example/demo-pantry:next"');
    expect(appFiles(pantry).has(".dockerignore")).toBe(true);
  });

  it("pin every workflow and action to a commit", () => {
    const refs = [...appFiles(pantry)]
      .filter(([path]) => path.startsWith(".github/workflows/"))
      .flatMap(([, content]) => [...String(content).matchAll(/uses: \S+@(.+)/gu)].map((m) => m[1]));
    expect(refs.length).toBeGreaterThan(3);
    expect(refs.filter((r) => !/^[0-9a-f]{40} # \S*v\d+\.\d+\.\d+$/u.test(r ?? ""))).toEqual([]);
  });
});

describe("writing", () => {
  it("fills a new folder, also one with only .git, and never one with files", () => {
    const parent = mkdtempSync(join(tmpdir(), "app-"));
    const folder = join(parent, "pantry");
    mkdirSync(join(folder, ".git"), { recursive: true });
    writeApp(folder, pantry);
    expect(existsSync(join(folder, "server/app.ts"))).toBe(true);
    expect(() => writeApp(folder, pantry)).toThrow(/not empty/u);
    const other = join(parent, "other");
    mkdirSync(other);
    writeFileSync(join(other, "mine.txt"), "mine");
    expect(() => writeApp(other, pantry)).toThrow(/not empty/u);
  });
});

import { createHash, webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { readBundle } from "../bundle.js";
import { bytes, demoCatalogue, signatureFile, testKey } from "../test-support.js";
import { satisfies } from "../versions.js";
import { markdown, safeHref } from "./markdown.js";
import { buildWebsite, siteAssets } from "./website.js";

const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const garden = bytes("made-up archive of garden 1.1.0");
const herbs = bytes("made-up archive of herbs 1.0.0");

function catalogue() {
  const k = demoCatalogue();
  const g = k.packages[0]! as (typeof k.packages)[0] & { de?: unknown };
  g.de = { name: "Garten", description: "Gießpläne für das Demohaus" };
  g.versions[1]!.sha256 = sha(garden);
  g.versions[1]!.size = garden.length;
  g.versions[1]!.readme =
    "# Garden\n\nWater **daily**. See [help](https://example.org/help) or [x](javascript:alert(1)).\n\n- one\n- two\n";
  k.packages[1]!.versions[0]!.sha256 = sha(herbs);
  k.packages[1]!.name = 'Herbs <script>alert("x")</script>';
  return { ...k, recommended: ["garden"] };
}

describe("markdown", () => {
  it("renders a safe subset and lets no HTML through", () => {
    const h = markdown("## Title\n\n<b>x</b> `<i>` *it*\n\n1. a\n2. b\n\n```\n<code>\n```", 1);
    expect(h).toContain("<h3>Title</h3>");
    expect(h).toContain("&lt;b&gt;x&lt;/b&gt; <code>&lt;i&gt;</code> <em>it</em>");
    expect(h).toContain("<ol><li>a</li><li>b</li></ol>");
    expect(h).toContain("<pre><code>&lt;code&gt;</code></pre>");
    const table = markdown(
      "# Name\n\n| Tool | What |\n| --- | --- |\n| `a|b` | **x** |\n",
      1,
      true,
    );
    expect(table).not.toContain("Name");
    expect(table).toContain("<th>Tool</th><th>What</th>");
    expect(table).toContain("<td><code>a|b</code></td><td><strong>x</strong></td>");
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("//evil.example")).toBeNull();
    expect(safeHref("../garden/")).toBe("../garden/");
  });
});

describe("catalogue website", () => {
  const site = buildWebsite({
    catalogue: catalogue(),
    title: "Demo packages",
    app: "Demo",
    registryUrl: "https://example.org/registry",
    categories: [{ key: "outdoor", en: "Outdoor", de: "Draußen" }],
  });
  const page = (p: string) => String(site.get(p));

  it("has every page in German and English, and the assets", () => {
    expect([...site.keys()].sort()).toEqual([
      "bundle.html",
      "bundle.js",
      "en/bundle.html",
      "en/index.html",
      "en/package/garden.herbs/index.html",
      "en/package/garden/index.html",
      "icons-LICENSE.txt",
      "index.html",
      "package/garden.herbs/index.html",
      "package/garden/index.html",
      "site.js",
      "style.css",
    ]);
    expect(page("index.html")).toContain('<html lang="de">');
    expect(page("index.html")).toContain("Für den Anfang");
    expect(page("en/index.html")).toContain("For the start");
    expect(page("index.html")).toContain(">Garten<");
    expect(page("en/index.html")).toContain(">Garden<");
    expect(page("index.html")).toContain('<option value="outdoor">Draußen (');
  });

  it("escapes every text from the catalogue", () => {
    for (const [p, c] of site)
      if (p.endsWith(".html")) expect(String(c)).not.toContain("<script>alert");
    expect(page("package/garden.herbs/index.html")).toContain("Herbs &lt;script&gt;");
  });

  it("shows a package with install button, readme, versions and relative archive links", () => {
    const g = page("package/garden/index.html");
    expect(g).toContain('data-install="garden@1.1.0"');
    expect(g).toContain('data-versions="[[&quot;1.1.0&quot;,&quot;&gt;=0.2.0&quot;]');
    expect(g).toContain("<strong>daily</strong>");
    expect(g).toContain('<a href="https://example.org/help" rel="nofollow noopener">help</a>');
    expect(g).not.toContain("javascript:");
    expect(g).toContain('href="../../archive/garden-1.0.0.zip"');
    expect(page("en/package/garden/index.html")).toContain(
      'href="../../../archive/garden-1.0.0.zip"',
    );
    expect(g).toMatch(/href="..\/..\/style.css\?v=[0-9a-f]{10}"/);
    expect(page("en/package/garden/index.html")).toMatch(/href="..\/..\/..\/style.css\?v=/);
    expect(page("package/garden.herbs/index.html")).toContain(
      '<a href="../garden/index.html">garden</a>',
    );
    expect(page("package/garden.herbs/index.html")).toMatch(
      /<h3>Braucht<\/h3><div class="minis"><a class="mini" href="..\/..\/package\/garden\/index.html">/,
    );
  });

  it("takes the app's own head and foot, and keeps the links of the catalogue in a row above the foot", () => {
    const options = {
      catalogue: catalogue(),
      title: "Demo packages",
      app: "Demo",
      registryUrl: "https://example.org/registry",
      rulesUrl: "https://example.org/rules",
      manualUrl: "https://example.org/{lang}/manual/",
    };
    const own = buildWebsite({
      ...options,
      frame: {
        header: {
          de: '<header id="own">Kopf <img src="{{ROOT}}frame/mark.svg"><a href="{{EN}}">EN</a></header>\n',
          en: '<header id="own">Head <a href="{{DE}}">DE</a></header>\n',
        },
        footer: {
          de: "<footer>Fuß {{EXTRA}}</footer>\n",
          en: "<footer>Foot {{EXTRA}}</footer>\n",
        },
        files: new Map([
          ["frame.css", "header { color: red }"],
          ["mark.svg", "<svg></svg>"],
        ]),
      },
    });
    const g = String(own.get("package/garden/index.html"));
    expect(g).toContain(
      '<header id="own">Kopf <img src="../../frame/mark.svg"><a href="../../en/package/garden/index.html">EN</a></header>',
    );
    expect(String(own.get("en/package/garden/index.html"))).toContain(
      'Head <a href="../../../package/garden/index.html">DE</a>',
    );
    expect(g).not.toContain('<header class="top">');
    expect(g).toMatch(
      /<nav class="site-links" aria-label="Paketkatalog"><a href="..\/..\/bundle.html">.*example.org\/registry.*data-app-address.*<\/nav>\n {2}<footer>Fuß /,
    );
    expect(g).not.toContain("/manual/");
    expect(g).toMatch(/<footer>Fuß .*example.org\/rules.*catalogue.json.*icons-LICENSE.txt/);
    expect(g).toMatch(
      /style.css\?v=\w+">\n {2}<link rel="stylesheet" href="..\/..\/frame\/frame.css\?v=/,
    );
    expect(own.get("frame/mark.svg")).toBe("<svg></svg>");
    expect([...own.values()].some((c) => String(c).includes("{{"))).toBe(false);
    // Without it nothing of it is in the pages.
    const plain = buildWebsite(options);
    expect(String(plain.get("index.html"))).toContain('<header class="top">');
    expect(String(plain.get("index.html"))).not.toContain("site-links");
    expect([...plain.keys()].some((f) => f.startsWith("frame/"))).toBe(false);
  });

  it("shows the tools and settings of the manifest, and an icon", () => {
    const withTools = buildWebsite({
      catalogue: catalogue(),
      title: "Demo packages",
      app: "Demo",
      logo: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
      manualUrl: "https://example.org/{lang}/manual/",
      manifests: {
        garden: {
          tools: [
            {
              name: "beds.list",
              title: "List beds",
              kind: "read",
              de: { title: "Beete auflisten" },
            },
            { name: "water.start", title: "Water", kind: "write" },
            { name: "garden.scan", title: "Find sensors", kind: "read", assistant: "none" },
          ],
          settings: [{ key: "url", name: "Address", type: "address", required: true }],
          addresses: ["url"],
          instances: "many",
        },
      },
    });
    const g = String(withTools.get("package/garden/index.html"));
    expect(g).toContain("3 Werkzeuge");
    // Locked for AI assistants until allowed (#344).
    expect(g).toContain(
      '<span class="kind locked">für KI-Assistenten gesperrt, bis du es erlaubst</span>',
    );
    expect(g).toContain("<strong>Beete auflisten</strong> <code>garden.beds.list</code>");
    expect(g).toContain('<span class="kind write">ändert – fragt vorher</span>');
    expect(g).toContain('<span class="required">Pflicht</span>');
    expect(g).toContain('<a href="https://example.org/de/manual/">Handbuch</a>');
    expect(String(withTools.get("en/package/garden/index.html"))).toContain(
      '<a href="https://example.org/en/manual/">',
    );
    expect(g).toContain('<img src="../../logo.svg"');
    expect(String(withTools.get("index.html"))).toContain("3 Werkzeuge");
    expect(withTools.get("logo.svg")).toContain("<svg");
    // An icon from site/icons, else the first letter.
    const k = catalogue();
    (k.packages[0] as { icon?: string }).icon = "house";
    const tile = String(buildWebsite({ catalogue: k, title: "D", app: "D" }).get("index.html"));
    expect(tile).toContain('<span class="icon svg" aria-hidden="true"><svg');
    // The website's own list wins, so a registry can change icons without new package versions.
    const listed = String(
      buildWebsite({
        catalogue: catalogue(),
        title: "D",
        app: "D",
        icons: { garden: "tree-pine" },
      }).get("package/garden/index.html"),
    );
    expect(listed).toContain('<span class="icon large svg" aria-hidden="true"><svg');
  });

  it("names each content once with how often it comes, in German where the content says", () => {
    const k = catalogue();
    const cur = k.packages[0]!.versions[1]!;
    cur.contents = {
      signs: [
        { key: "ssdp:box", name: "Box" },
        { key: "mac:00:00:01", name: "Network card", de: "Netzwerkkarte" },
        { key: "mac:00:00:02", name: "Network card", de: "Netzwerkkarte" },
        { key: "mac:00:00:03", name: "Network card", de: "Netzwerkkarte" },
      ],
    };
    const site = buildWebsite({ catalogue: k, title: "D", app: "D" });
    const de = String(site.get("package/garden/index.html"));
    expect(de).toContain(
      '<ul><li>Box</li><li>Netzwerkkarte <span class="quiet small">(3-mal)</span></li></ul>',
    );
    expect(String(site.get("en/package/garden/index.html"))).toContain(
      '<li>Network card <span class="quiet small">(3 times)</span></li>',
    );
  });

  it("ships the browser files next to the package", () => {
    expect(readFileSync(join(siteAssets(), "site.js"), "utf8")).toContain("app-address");
  });
});

describe("bundle in the browser", () => {
  const load = () => {
    const sandbox: Record<string, unknown> = {
      TextEncoder,
      TextDecoder,
      URL,
      crypto: webcrypto,
      Uint8Array,
      Uint32Array,
      DataView,
      ArrayBuffer,
    };
    sandbox.globalThis = sandbox;
    runInNewContext(readFileSync(join(siteAssets(), "bundle.js"), "utf8"), sandbox);
    return sandbox.BasisBundle as {
      crc32(b: Uint8Array): number;
      make(
        url: string,
        ids: string[],
        app: string | null,
        get: unknown,
        fits: unknown,
        now: number,
      ): Promise<Uint8Array>;
    };
  };

  it("computes CRC-32 like zlib", () => {
    expect(load().crc32(bytes("The quick brown fox jumps over the lazy dog"))).toBe(0x414fa339);
  });

  it("builds a bundle the app accepts, with the dependency", async () => {
    const key = testKey();
    const k = catalogue();
    const data = bytes(k);
    const files: Record<string, Uint8Array> = {
      "https://example.org/site/catalogue.json": data,
      "https://example.org/site/catalogue.sig": signatureFile(data, key),
      "https://example.org/site/archive/garden-1.1.0.zip": garden,
      "https://example.org/site/archive/garden.herbs-1.0.0.zip": herbs,
    };
    const get = async (url: string) => {
      const f = files[url];
      return {
        ok: !!f,
        status: f ? 200 : 404,
        arrayBuffer: async () => f!.buffer.slice(f!.byteOffset, f!.byteOffset + f!.byteLength),
      };
    };
    const b = await load().make(
      "https://example.org/site/catalogue.json",
      ["garden.herbs"],
      "0.3.0",
      get,
      satisfies,
      Date.parse("2026-12-02T00:00:00Z"),
    );
    const r = readBundle(b, {
      keys: [{ role: "signing", pem: key.pem, test: true }],
      now: Date.parse("2026-12-02T00:00:00Z"),
    });
    expect(r.check.kind).toBe("project");
    expect(r.packages.map((p) => [p.entry.id, p.entry.version, p.entry.chosen])).toEqual([
      ["garden", "1.1.0", false],
      ["garden.herbs", "1.0.0", true],
    ]);

    // An old app gets the older version that fits it; a changed archive is refused.
    await expect(
      load().make(
        "https://example.org/site/catalogue.json",
        ["garden"],
        "0.1.5",
        get,
        satisfies,
        0,
      ),
    ).rejects.toThrow(/garden-1.0.0.zip: 404/);
    files["https://example.org/site/archive/garden-1.1.0.zip"] = bytes("changed");
    await expect(
      load().make("https://example.org/site/catalogue.json", ["garden"], null, get, satisfies, 0),
    ).rejects.toThrow("differs from the catalogue");
  });
});

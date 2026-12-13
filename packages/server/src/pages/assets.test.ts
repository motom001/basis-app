import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { PAGES_CSS, brandLogo, html, layout } from "./html.js";
import { pageAssets, pageRoutes } from "./routes.js";
import type { PageOptions } from "./routes.js";

const info = { address: "127.0.0.1", origin: "http://localhost", https: false };

describe("look of the server's pages (#243)", () => {
  it("uses only colours that the tokens of @basis-app/ui define, so dark mode switches all of them", () => {
    const tokens = readFileSync(
      createRequire(import.meta.url).resolve("@basis-app/ui/tokens.css"),
      "utf8",
    );
    const defined = new Set([...tokens.matchAll(/(--ba-[a-z-]+)\s*:/gu)].map((m) => m[1]));
    const used = new Set([...PAGES_CSS.matchAll(/var\((--ba-[a-z-]+)/gu)].map((m) => m[1]));
    expect([...used].filter((v) => !defined.has(v))).toEqual([]);
  });

  it("serves the style sheets on their own, for a page before the services run", async () => {
    const assets = pageAssets();
    const pages = await assets(new Request("http://localhost/_basis/pages.css"), info);
    expect(pages?.headers.get("content-type")).toContain("text/css");
    expect(await pages?.text()).toContain(".bas-page");
    expect((await assets(new Request("http://localhost/_basis/ui/tokens.css"), info))?.status).toBe(
      200,
    );
    expect(await assets(new Request("http://localhost/_basis/ui/../../secret"), info)).toBeNull();
    expect(await assets(new Request("http://localhost/_basis/brand.css"), info)).toBeNull();
    expect(await assets(new Request("http://localhost/signin"), info)).toBeNull();
  });

  const LOGO =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30"/></svg>';

  it("serves an app's mark as logo.svg, where it cannot run anything", async () => {
    const assets = pageAssets({ logo: LOGO });
    const res = await assets(new Request("http://localhost/_basis/logo.svg"), info);
    expect(res?.headers.get("content-type")).toBe("image/svg+xml");
    expect(res?.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(await res?.text()).toBe(LOGO);
    expect(await pageAssets()(new Request("http://localhost/_basis/logo.svg"), info)).toBeNull();
  });

  it("shows the mark beside the name and as the tab's icon", () => {
    const page = layout("en", "Sign in", "Demo", html``, { logo: true, base: "/auth" });
    expect(page).toContain('<link rel="icon" type="image/svg+xml" href="/auth/_basis/logo.svg" />');
    expect(page).toMatch(/class="bas-site__logo"\s+src="\/auth\/_basis\/logo.svg"/u);
    expect(layout("en", "Sign in", "Demo", html``)).not.toContain("logo.svg");
  });

  it("takes only one SVG document as a mark", () => {
    expect(brandLogo({ logo: `  ${LOGO}\n` })).toBe(LOGO);
    expect(brandLogo({})).toBeNull();
    expect(() => brandLogo({ logo: "<html><script>alert(1)</script></html>" })).toThrow(TypeError);
    expect(() => brandLogo({ logo: `<svg>${"x".repeat(70_000)}</svg>` })).toThrow(TypeError);
  });

  it("keeps the colours of @basis-app/ui when a brand brings only a mark", async () => {
    const routes = pageRoutes({ site: "Demo", brand: { logo: LOGO } } as unknown as PageOptions);
    const signin = new Request("http://localhost/_basis/brand.css");
    expect(await routes(signin, info)).toBeNull();
    const logo = await routes(new Request("http://localhost/_basis/logo.svg"), info);
    expect(logo?.status).toBe(200);
  });
});

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { PAGES_CSS } from "./html.js";
import { pageAssets } from "./routes.js";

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
});

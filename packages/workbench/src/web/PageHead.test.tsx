import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { PageHead } from "./PageHead.js";
import { WorkbenchContext, type WorkbenchContextValue } from "./frame.js";
import { createTexts, WORKBENCH_TEXTS } from "../texts/texts.js";

afterEach(cleanup);
const texts = createTexts("en", WORKBENCH_TEXTS);
const context = (area: string): WorkbenchContextValue =>
  ({
    area,
    texts,
    narrow: false,
    helpHref: (path: string) =>
      path === "packages" ? "https://manual.demo.invalid/en/packages/" : undefined,
    manualHref: (page: string) => `https://manual.demo.invalid/en/${page}`,
    setCount: () => undefined,
    reloadCounts: async () => undefined,
  }) as unknown as WorkbenchContextValue;
const help = () => screen.queryByRole("link", { name: /help on/i })?.getAttribute("href");

describe("help link of a page head", () => {
  it("links the open area's page of the manual by itself", () => {
    render(
      <WorkbenchContext.Provider value={context("packages")}>
        <PageHead title="Packages" texts={texts} />
      </WorkbenchContext.Provider>,
    );
    expect(help()).toBe("https://manual.demo.invalid/en/packages/");
  });

  it("links a page of the manual for a section, and none when the area has no help", () => {
    render(
      <WorkbenchContext.Provider value={context("rights")}>
        <PageHead title="Rights" texts={texts} />
        <PageHead section title="Trusted" manual="connections/#trusted" texts={texts} />
      </WorkbenchContext.Provider>,
    );
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "https://manual.demo.invalid/en/connections/#trusted",
    ]);
  });

  it("shows no help outside the Workbench or with help={false}", () => {
    render(<PageHead title="Alone" texts={texts} />);
    expect(help()).toBeUndefined();
    cleanup();
    render(
      <WorkbenchContext.Provider value={context("packages")}>
        <PageHead title="Packages" help={false} texts={texts} />
      </WorkbenchContext.Provider>,
    );
    expect(help()).toBeUndefined();
  });
});

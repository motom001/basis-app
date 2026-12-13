import { describe, expect, it } from "vitest";
import { manualHref, safeLink, type HelpInfo } from "./help.js";

const both: HelpInfo = {
  mode: "online",
  online: "https://manual.demo.invalid/{version}/admin",
  offline: "/help/admin/",
  version: "1.2.0",
};

describe("manual links", () => {
  it("fills in the version and joins the page", () => {
    expect(manualHref(both, "backup/#restore")).toBe(
      "https://manual.demo.invalid/1.2.0/admin/backup/#restore",
    );
    expect(manualHref(both)).toBe("https://manual.demo.invalid/1.2.0/admin/");
  });

  it("uses the built-in manual offline and falls back when only one exists", () => {
    expect(manualHref({ ...both, mode: "offline" }, "/log/")).toBe("/help/admin/log/");
    const { offline: _offline, ...onlyOnline } = both;
    expect(manualHref({ ...onlyOnline, mode: "offline" }, "log/")).toBe(
      "https://manual.demo.invalid/1.2.0/admin/log/",
    );
    const { online: _online, ...onlyOffline } = both;
    expect(manualHref(onlyOffline, "log/")).toBe("/help/admin/log/");
  });

  it("fills in the language of the interface", () => {
    const lang = { ...both, online: "https://manual.demo.invalid/{lang}/manual/" };
    expect(manualHref(lang, "packages/", "de-DE")).toBe(
      "https://manual.demo.invalid/de/manual/packages/",
    );
    expect(manualHref(lang, "packages/")).toBe("https://manual.demo.invalid/en/manual/packages/");
    expect(manualHref(lang, "", "<x>")).toBe("https://manual.demo.invalid/en/manual/");
  });

  it("has no link without a manual", () => {
    expect(manualHref(null)).toBeNull();
    expect(manualHref({ mode: "online", version: "1.0.0" })).toBeNull();
  });

  it("lets only http(s) links and app paths through", () => {
    expect(safeLink("https://demo.invalid/x")).toBe("https://demo.invalid/x");
    expect(safeLink("/help/")).toBe("/help/");
    expect(safeLink("//evil.invalid/")).toBeUndefined();
    expect(safeLink("javascript:alert(1)")).toBeUndefined();
    expect(safeLink("not a link")).toBeUndefined();
    expect(safeLink(undefined)).toBeUndefined();
  });
});

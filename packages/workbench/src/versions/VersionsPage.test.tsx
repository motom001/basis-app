import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { DEMO_CHECK, DEMO_COMPONENTS, DEMO_VERSIONS } from "./demo.js";
import { VersionsPage } from "./VersionsPage.js";

afterEach(cleanup);
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("versions page", () => {
  it("shows the version, copies a summary for support and checks on button press only", async () => {
    const calls: string[] = [];
    const copied: string[] = [];
    render(
      <VersionsPage
        texts={createTexts("en")}
        copy={async (text) => {
          copied.push(text);
        }}
        fetcher={async (url, init) => {
          calls.push(`${init?.method ?? "GET"} ${String(url)}`);
          return answer(String(url).endsWith("/check") ? DEMO_CHECK : DEMO_VERSIONS);
        }}
      />,
    );
    expect(await screen.findByText("0.42.0")).toBeTruthy();
    expect(screen.getByText("0a1b2c3")).toBeTruthy();
    expect(screen.getByText("Weather forecast")).toBeTruthy();
    expect(screen.getByText("Licence changed")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /with the licence no licence found: 1/u }),
    ).toBeTruthy();
    expect(calls).toEqual(["GET /api/workbench/versions"]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy for support" }));
    });
    expect(copied[0]).toContain("**Demo House** 0.42.0");
    expect(screen.getByText(/The text holds versions only/u)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Check for newer versions" }));
    });
    expect(calls.at(-1)).toBe("POST /api/workbench/versions/check");
    expect(
      screen.getByText("2 newer versions up to 0.44.0. What is new is in the release notes."),
    ).toBeTruthy();
    expect(screen.getByText("You update")).toBeTruthy();
  });

  it("shows the summary to copy by hand when the clipboard refuses, in German", async () => {
    render(
      <VersionsPage
        texts={createTexts("de")}
        copy={async () => Promise.reject(new Error("denied"))}
        fetcher={async () => answer({ ...DEMO_VERSIONS, components: null, packages: [] })}
      />,
    );
    await screen.findByText("0.42.0");
    expect(screen.getByText("Dieser Bau bringt keine Liste der Bestandteile mit.")).toBeTruthy();
    expect(screen.getByText("Kein Paket installiert.")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Für den Support kopieren" }));
    });
    expect(screen.getByText(/Kopieren ging nicht/u)).toBeTruthy();
  });

  describe("all components", () => {
    const open = async (list: unknown = DEMO_COMPONENTS, status = 200) => {
      const calls: string[] = [];
      render(
        <VersionsPage
          texts={createTexts("en")}
          fetcher={async (url) => {
            calls.push(String(url));
            return String(url).endsWith("/components")
              ? answer(list, status)
              : answer(DEMO_VERSIONS);
          }}
        />,
      );
      await screen.findByText("0.42.0");
      return calls;
    };
    const press = (name: string | RegExp) =>
      act(async () => {
        fireEvent.click(screen.getByRole("button", { name }));
      });
    const names = () => {
      const table = screen.getByRole("table", { name: "All components" });
      return within(table)
        .getAllByRole("rowheader")
        .map((cell) => cell.textContent);
    };

    it("loads the list when it is opened and sorts by each column", async () => {
      const calls = await open();
      expect(calls).toHaveLength(1);
      await press("All components");
      expect(calls.at(-1)).toBe("/api/workbench/versions/components");
      expect(names()).toHaveLength(13);
      expect(names()[0]).toBe("demo-base");
      await press(/^Name/u);
      expect(names()[0]).toBe("node");
      await press("Version");
      expect(names().slice(0, 2)).toEqual(["demo-legacy", "demo-charts"]);
      await press("Licence");
      expect(names().at(-1)).toBe("demo-legacy");
      await press(/^Licence/u);
      // Without a licence stays last, the other way round too.
      expect(names().at(-1)).toBe("demo-legacy");
      expect(screen.getByRole("columnheader", { name: /Licence/u }).getAttribute("aria-sort")).toBe(
        "descending",
      );
    });

    it("shows the components of a licence, the way to one, and leads on by name", async () => {
      await open();
      await press("Show components with the licence GPL-2.0-only: 2");
      expect(names()).toEqual(["demo-tools", "demo-tools-net"]);
      await press("demo-tools-net");
      expect(screen.getByText("demo-tools, commit 333333333333")).toBeTruthy();
      const way = screen.getByText("Container image", { selector: "li" });
      expect(way.textContent).toBe("Container image→demo-base→demo-tools→demo-tools-net");
      // The libc is MIT: the filter gives way so that it can be seen.
      await press("demo-libc");
      expect(names()).toHaveLength(13);
      expect(document.activeElement?.textContent).toBe("demo-libc");
      expect(document.activeElement?.getAttribute("aria-expanded")).toBe("true");
    });

    it("searches in what brought it in too, and says when that is not known", async () => {
      await open([
        ...DEMO_COMPONENTS,
        { kind: "npm", name: "old", version: "1", licence: "MIT", level: 1 },
      ]);
      await press("All components");
      const search = screen.getByRole("searchbox");
      fireEvent.change(search, { target: { value: "demo-shapes" } });
      expect(names()).toEqual(["demo-legacy", "demo-shapes"]);
      fireEvent.change(search, { target: { value: "old" } });
      await press("old");
      expect(screen.getByText(/does not say what brought it in/u)).toBeTruthy();
      fireEvent.change(search, { target: { value: "nothing like it" } });
      await press("Clear search and filters");
      expect(names()).toHaveLength(14);
    });

    it("says when the list cannot be loaded", async () => {
      await open({}, 500);
      await press("All components");
      expect(screen.getByText(/The list could not be loaded/u)).toBeTruthy();
    });
  });
});

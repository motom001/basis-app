import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ViewAnswer } from "../customise.js";
import { DEMO_TEXTS, demoAreaList } from "../demo/demo.js";
import { parseLocation } from "../location.js";
import { createTexts } from "../texts/texts.js";
import { CustomisePage, HiddenNote, useView, type ViewApi } from "./Customise.js";
import type { FrameState } from "./frame.js";
import { Workbench } from "./Workbench.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const en = createTexts("en", DEMO_TEXTS);
const areas = demoAreaList();

const frame: FrameState = {
  managed: null,
  counts: {},
  loading: false,
  failed: false,
  reload: async () => {},
  setCount: () => {},
};

function fakeApi(start: Partial<ViewAnswer> = {}): ViewApi & { last: () => unknown } {
  let answer: ViewAnswer = {
    installation: { level: "start", on: [], off: [] },
    configured: true,
    own: { on: [] },
    setUp: ["log"],
    mayChangeAll: true,
    ...start,
  };
  let last: unknown;
  return {
    load: vi.fn(async () => answer),
    save: vi.fn(async (change) => {
      last = change;
      answer = {
        ...answer,
        ...(change.installation ? { installation: change.installation, configured: true } : {}),
        ...(change.own ? { own: change.own } : {}),
      };
      return answer;
    }),
    last: () => last,
  };
}

function App({ api, path = "/workbench" }: { api: ViewApi; path?: string }) {
  const view = useView(api, areas);
  const location = parseLocation(areas, path);
  return (
    <Workbench
      areas={areas}
      texts={en}
      location={location}
      frame={frame}
      shown={view.shown}
      navNote={<HiddenNote view={view} areas={areas} texts={en} managed={null} />}
      content={(area) =>
        area === "customise"
          ? { page: <CustomisePage view={view} areas={areas} texts={en} managed={null} /> }
          : { list: <p>{area}</p> }
      }
    />
  );
}

describe("customise in the browser", () => {
  it("hides areas below the level, says how many and how many are set up, finds them by search", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    render(<App api={fakeApi()} />);
    const nav = screen.getByRole("navigation", { name: "Areas of the Workbench" });
    const note = await screen.findByRole("button", { name: "5 areas hidden, 1 of them set up" });
    expect(within(nav).queryByRole("link", { name: "Log" })).toBeNull();
    fireEvent.change(within(nav).getByRole("searchbox"), { target: { value: "log" } });
    expect(within(nav).getByRole("link", { name: "Log" })).toBeTruthy();
    fireEvent.change(within(nav).getByRole("searchbox"), { target: { value: "" } });
    fireEvent.click(note);
    // Shown for a while, muted and italic, so they stand apart from the areas that show anyway.
    expect(within(nav).getByRole("link", { name: "Tours" }).className).toContain(
      "ba-sidenav__item--muted",
    );
    expect(within(nav).getByRole("link", { name: "Overview" }).className).not.toContain(
      "ba-sidenav__item--muted",
    );
    expect(screen.getByRole("link", { name: "Customise Workbench" }).getAttribute("href")).toBe(
      "/workbench/customise",
    );
  });

  it("saves the level for everyone and areas only for me", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const api = fakeApi();
    render(<App api={api} path="/workbench/customise" />);
    await screen.findByRole("heading", { name: /Customise Workbench/ });
    fireEvent.click(
      within(screen.getByRole("group", { name: "Level for everyone" })).getByRole("radio", {
        name: /^Household/,
      }),
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "Show Tours only for me" }));
    expect(screen.getByRole("checkbox", { name: "Show Log only for me" })).toHaveProperty(
      "disabled",
      true,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save selection" }));
    });
    expect(api.last()).toEqual({
      installation: { level: "household", on: [], off: [] },
      own: { on: ["tours"] },
    });
    expect(screen.getAllByRole("status").map((x) => x.textContent)).toContain(
      "Saved. The navigation now shows these areas.",
    );
  });

  it("lets someone without full admin rights change only their own navigation", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    render(<App api={fakeApi({ mayChangeAll: false })} path="/workbench/customise" />);
    await screen.findByText("Only people with full admin rights change the view for everyone.");
    expect(screen.getByRole("checkbox", { name: "Show Tours for everyone" })).toHaveProperty(
      "disabled",
      true,
    );
  });
});

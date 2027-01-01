import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ViewAnswer } from "../customise.js";
import { DEMO_TEXTS, demoAreaList } from "../demo/demo.js";
import { parseLocation } from "../location.js";
import { createTexts } from "../texts/texts.js";
import { CustomiseForm, CustomisePage, HiddenNote, useView, type ViewApi } from "./Customise.js";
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

function App({
  api,
  path = "/workbench",
  ownView = true,
  ...page
}: {
  api: ViewApi;
  path?: string;
  ownView?: boolean;
  sortable?: boolean;
  levelAs?: "cards" | "select";
}) {
  const view = useView(api, areas, { ownView });
  const location = parseLocation(areas, path);
  return (
    <Workbench
      areas={areas}
      texts={en}
      location={location}
      frame={frame}
      shown={view.shown}
      order={view.order}
      navNote={<HiddenNote view={view} areas={areas} texts={en} managed={null} />}
      content={(area) =>
        area === "customise"
          ? {
              page: <CustomisePage view={view} areas={areas} texts={en} managed={null} {...page} />,
            }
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
    const note = await screen.findByRole("button", {
      name: "Show 5 hidden areas 1 of them set up",
    });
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
    const hide = screen.getByRole("button", { name: "Hide hidden areas" });
    expect(hide.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(hide);
    expect(within(nav).queryByRole("link", { name: "Tours" })).toBeNull();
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

  it("puts groups and areas in order for everyone, also in the navigation", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const api = fakeApi({ installation: { level: "all", on: [], off: [] } });
    render(<App api={api} path="/workbench/customise" sortable ownView={false} levelAs="select" />);
    await screen.findByRole("heading", { name: /Customise Workbench/ });
    expect(screen.queryByRole("group", { name: "My navigation" })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: /only for me/ })).toBeNull();
    expect(screen.getByRole("combobox", { name: "Level for everyone" })).toHaveProperty(
      "value",
      "all",
    );
    const titles = () =>
      within(screen.getByRole("navigation", { name: "Areas of the Workbench" }))
        .getAllByRole("heading", { level: 2 })
        .map((x) => x.textContent);
    const before = titles();
    const [first, second] = before as [string, string];
    expect(screen.getByRole("button", { name: "Reset the order" })).toHaveProperty(
      "disabled",
      true,
    );
    fireEvent.keyDown(screen.getByRole("button", { name: `Move ${first}` }), { key: "ArrowDown" });
    expect(screen.getAllByRole("status").map((x) => x.textContent)).toContain(
      `${first} is now at place 2.`,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save selection" }));
    });
    expect(api.last()).toMatchObject({ installation: { level: "all" } });
    expect(api.last()).not.toHaveProperty("own");
    expect(titles()).toEqual([second, first, ...before.slice(2)]);
  });

  it("shows no handles unless the app asks for them", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    render(<App api={fakeApi()} path="/workbench/customise" />);
    await screen.findByRole("heading", { name: /Customise Workbench/ });
    expect(screen.queryByRole("button", { name: /^Move / })).toBeNull();
  });

  it("gives an app only the form: own head, own save bar, recommended level, one switch (#505)", async () => {
    const api = fakeApi();
    vi.mocked(api.save).mockRejectedValueOnce(new Error("maintenance"));
    const ask = vi.fn(async () => true);
    function Own() {
      const view = useView(api, areas, { ownView: false });
      return (
        <CustomiseForm
          view={view}
          areas={areas}
          texts={en}
          managed={null}
          levelAs="select"
          ask={ask}
          recommended="household"
          levelHelp={<a href="/help">Help</a>}
          errorText={(error) => (error as Error).message}
          saveBar={({ draft, message }) => (
            <button type="submit" disabled={!draft.changed}>
              {message?.text ?? "Keep"}
            </button>
          )}
        >
          <h1>Own head</h1>
        </CustomiseForm>
      );
    }
    render(<Own />);
    await screen.findByRole("heading", { name: "Own head" });
    expect(screen.queryByRole("heading", { name: /Customise Workbench/ })).toBeNull();
    expect(screen.getByRole("option", { name: "Household (recommended here)" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Help" })).toBeTruthy();
    const bar = screen.getByRole("button", { name: "Keep" });
    expect(bar).toHaveProperty("disabled", true);
    const tours = screen.getByRole("switch", { name: "Show Tours for everyone" });
    expect(tours.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(tours);
    expect(tours.getAttribute("aria-checked")).toBe("true");
    expect(bar).toHaveProperty("disabled", false);
    fireEvent.click(bar);
    expect(await screen.findByRole("button", { name: "maintenance" })).toBeTruthy();
    await act(async () => {
      fireEvent.keyDown(tours, { key: "Escape" });
    });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(tours.getAttribute("aria-checked")).toBe("false");
  });
});

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEMO_TEXTS, demoAreaList } from "../demo/demo.js";
import { parseLocation } from "../location.js";
import { createTexts } from "../texts/texts.js";
import type { FrameState } from "./frame.js";
import { useFrame, useWorkbench } from "./frame.js";
import { navigationGroups } from "./Navigation.js";
import { Workbench } from "./Workbench.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const en = createTexts("en", DEMO_TEXTS);
const de = createTexts("de", DEMO_TEXTS);

const frame = (over: Partial<FrameState> = {}): FrameState => ({
  managed: null,
  counts: { packages: 5, rooms: 3, accounts: 0 },
  loading: false,
  failed: false,
  reload: async () => {},
  setCount: () => {},
  ...over,
});

function phone(narrow: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: narrow && query.includes("767"),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

const content = (area: string, id: string | undefined) => ({
  list: <p>List of {area}</p>,
  ...(id ? { page: <p>Entry {id}</p> } : area === "region" ? { page: <p>Region page</p> } : {}),
});

describe("Workbench frame", () => {
  it("shows the overview on top, groups with their areas and counts, also the 0", () => {
    phone(false);
    const areas = demoAreaList();
    render(
      <Workbench
        areas={areas}
        texts={en}
        location={parseLocation(areas, "/workbench/rooms")}
        frame={frame()}
        content={content}
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Areas of the Workbench" });
    const titles = within(nav)
      .getAllByRole("heading")
      .map((h) => h.textContent);
    expect(titles).toEqual([
      "Build",
      "Your home",
      "Accounts and security",
      "Keep data safe",
      "Settings",
      "Maintenance and troubleshooting",
    ]);
    expect(within(nav).getByRole("link", { name: /Rooms/ }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(within(nav).getByRole("link", { name: /Accounts/ }).textContent).toContain("0");
    expect(within(nav).getByText("5 entries")).toBeTruthy();
    expect(screen.getByText("List of rooms")).toBeTruthy();
    expect(screen.getByText("Pick an item in the list.")).toBeTruthy();
  });

  it("shows a word as a notice, a finished job, the head and the app's own search", () => {
    phone(false);
    const areas = demoAreaList();
    const typed = vi.fn();
    const page = (query: string) => (
      <Workbench
        areas={areas}
        texts={en}
        location={parseLocation(areas, "/workbench")}
        frame={frame()}
        content={content}
        notices={{ backup: { count: 1, text: "off", title: "Backup is off" } }}
        jobs={{ packages: "done", rooms: "failed" }}
        navHead={<p>You are in the administration</p>}
        search={{
          query,
          onQuery: typed,
          ...(query ? { results: <p>Everything about {query}</p> } : {}),
        }}
      />
    );
    const { rerender } = render(page(""));
    const nav = screen.getByRole("navigation", { name: "Areas of the Workbench" });
    expect(within(nav).getByRole("link", { name: /Backup/ }).textContent).toContain(
      "off – Backup is off",
    );
    expect(within(nav).getByRole("link", { name: /Packages/ }).textContent).toContain("done");
    expect(within(nav).getByRole("link", { name: /Rooms/ }).textContent).toContain("failed");
    expect(within(nav).getByText("You are in the administration")).toBeTruthy();
    expect(document.querySelector('[data-anchor="workbench.area:backup"]')).toBeTruthy();
    fireEvent.change(within(nav).getByRole("searchbox"), { target: { value: "mail" } });
    expect(typed).toHaveBeenCalledWith("mail");
    rerender(page("mail"));
    expect(within(nav).getByText("Everything about mail")).toBeTruthy();
    expect(within(nav).queryByRole("link", { name: /Backup/ })).toBeNull();
  });

  it("shows the groups on the phone as tabs, the one of the address first", () => {
    phone(true);
    const areas = demoAreaList();
    const page = (search: string) => (
      <Workbench
        areas={areas}
        texts={en}
        location={parseLocation(areas, "/workbench", search)}
        frame={frame()}
        content={content}
        phoneGroups="tabs"
      />
    );
    const { rerender } = render(page("?areas=home"));
    const chosen = () => screen.getByRole("tab", { selected: true }).textContent;
    expect(screen.getByRole("heading", { name: "All areas" })).toBeTruthy();
    expect(chosen()).toBe("Your home");
    expect(within(screen.getByRole("tabpanel")).getByRole("link", { name: /Rooms/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Build" }));
    expect(chosen()).toBe("Build");
    expect(screen.queryByRole("link", { name: /Rooms/ })).toBeNull();
    rerender(page("?areas=settings"));
    expect(chosen()).toBe("Settings");
    // The search finds areas of every group.
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "room" } });
    expect(screen.getByRole("link", { name: /Rooms/ })).toBeTruthy();
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("shows only the areas a person may manage, and refuses an area without the right", () => {
    phone(false);
    const areas = demoAreaList();
    render(
      <Workbench
        areas={areas}
        texts={de}
        location={parseLocation(areas, "/workbench/log")}
        frame={frame({ managed: ["rooms"] })}
        content={content}
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Bereiche der Werkbank" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((l) => l.getAttribute("href")),
    ).toEqual(["/workbench", "/workbench/rooms"]);
    expect(screen.getByText("Diesen Bereich der Werkbank darfst du nicht verwalten.")).toBeTruthy();
    expect(screen.queryByText("List of log")).toBeNull();
  });

  it("shows only the overview while rights are loading", () => {
    phone(false);
    const areas = demoAreaList();
    render(
      <Workbench
        areas={areas}
        texts={en}
        location={parseLocation(areas, "/workbench")}
        frame={frame({ managed: undefined, loading: true })}
        content={content}
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Areas of the Workbench" });
    expect(within(nav).getAllByRole("link")).toHaveLength(1);
    expect(screen.getByText("Loading areas …")).toBeTruthy();
  });

  it("shows notices in yellow, also for an area hidden by the level", () => {
    phone(false);
    const areas = demoAreaList();
    render(
      <Workbench
        areas={areas}
        texts={en}
        location={parseLocation(areas, "/workbench")}
        frame={frame()}
        content={content}
        shown={(path) => areas.inLevel("start", path)}
        notices={{ log: { count: 2, title: "Errors in the last hour" } }}
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Areas of the Workbench" });
    expect(within(nav).queryByRole("link", { name: /Tours/ })).toBeNull();
    const log = within(nav).getByRole("link", { name: /Log/ });
    expect(log.querySelector("[data-count]")?.getAttribute("data-count")).toBe("warning");
    expect(within(log).getByText("2 – Errors in the last hour")).toBeTruthy();
    expect(log.querySelector("[data-count]")?.getAttribute("title")).toBe(
      "Errors in the last hour",
    );
    expect(log.getAttribute("title")).toBe("Hidden – shown here because of a notice");
  });

  it("takes the app's own icon of an area and its own name of the search", () => {
    const areas = demoAreaList();
    const groups = navigationGroups({
      areas,
      texts: en,
      current: "overview",
      managed: null,
      areaIcon: (path) => <i>{path}</i>,
    });
    render(<>{groups.flatMap((g) => g.items.map((item) => <p key={item.id}>{item.icon}</p>))}</>);
    expect(screen.getByText("overview").tagName).toBe("I");
    expect(screen.getByText("rooms").tagName).toBe("I");
  });

  it("shows an icon in front of every group and area that names one (#415)", () => {
    phone(false);
    const areas = demoAreaList();
    render(
      <Workbench
        areas={areas}
        texts={en}
        location={parseLocation(areas, "/workbench")}
        frame={frame()}
        content={content}
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Areas of the Workbench" });
    for (const heading of within(nav).getAllByRole("heading"))
      expect(heading.querySelector("svg.ba-icon")).not.toBeNull();
    const backup = within(nav).getByRole("link", { name: "Backup" });
    expect(backup.querySelector("svg.ba-icon")).not.toBeNull();
    expect(backup.querySelector(".ba-sidenav__icon")?.getAttribute("aria-hidden")).toBe("true");
    expect(within(nav).getByRole("link", { name: "Overview" }).querySelector("svg")).not.toBeNull();
  });

  it("shows things to do in bold and something new as a dot, also beside the overview", () => {
    phone(false);
    const areas = demoAreaList();
    render(
      <Workbench
        areas={areas}
        texts={en}
        location={parseLocation(areas, "/workbench/rooms")}
        frame={frame({
          counts: { overview: { todo: 3 }, packages: { hint: true }, rooms: { todo: 0 } },
        })}
        content={content}
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Areas of the Workbench" });
    const overview = within(nav).getByRole("link", { name: /Overview/ });
    expect(overview.querySelector("[data-count]")?.getAttribute("data-count")).toBe("waiting");
    expect(within(overview).getByText("3 still to do")).toBeTruthy();
    const packages = within(nav).getByRole("link", { name: /Packages/ });
    expect(packages.querySelector("[data-count]")?.getAttribute("data-count")).toBe("dot");
    expect(within(packages).getByText("New")).toBeTruthy();
    const rooms = within(nav).getByRole("link", { name: /Rooms/ });
    expect(rooms.querySelector("[data-count]")).toBeNull();
  });

  it("follows areas that a package adds at run time", () => {
    phone(false);
    const areas = demoAreaList();
    render(
      <Workbench
        areas={areas}
        texts={en}
        location={parseLocation(areas, "/workbench")}
        frame={frame()}
        content={content}
      />,
    );
    act(() => {
      areas.add({ path: "heating", group: "home" });
    });
    expect(screen.getByRole("link", { name: /workbench\.area\.heating\.name/ })).toBeTruthy();
  });

  it("goes step by step on the phone: areas, then the list with the way back", () => {
    phone(true);
    const areas = demoAreaList();
    const { container, rerender } = render(
      <Workbench
        areas={areas}
        texts={en}
        location={parseLocation(areas, "/workbench", "?areas")}
        frame={frame()}
        content={content}
      />,
    );
    expect(container.querySelector(".ba-wb")?.getAttribute("data-step")).toBe("areas");
    const nav = screen.getByRole("navigation", { name: "Areas of the Workbench" });
    const titles = within(nav)
      .getAllByRole("heading")
      .map((h) => h.textContent);
    expect(titles[0]).toBe("On the go");
    const first = within(nav)
      .getAllByRole("link")
      .slice(0, 5)
      .map((l) => l.getAttribute("href"));
    expect(first).toEqual([
      "/workbench",
      "/workbench/backup",
      "/workbench/health",
      "/workbench/accounts",
      "/workbench/packages",
    ]);
    rerender(
      <Workbench
        areas={areas}
        texts={en}
        location={parseLocation(areas, "/workbench/rooms")}
        frame={frame()}
        content={content}
      />,
    );
    expect(container.querySelector(".ba-wb")?.getAttribute("data-step")).toBe("list");
    expect(screen.getByRole("link", { name: "Your home" }).getAttribute("href")).toBe(
      "/workbench?areas=home",
    );
    expect(screen.getByText("Easier on a computer or tablet.")).toBeTruthy();
  });
});

describe("frame state", () => {
  it("loads rights and counts once, and lets a page set its own count", async () => {
    phone(false);
    const load = vi.fn(async () => ({ managed: null, counts: { rooms: 3 }, help: null }));
    const areas = demoAreaList();
    function Rooms() {
      const { setCount } = useWorkbench();
      return (
        <button
          type="button"
          onClick={() => {
            setCount("rooms", 4);
          }}
        >
          Add room
        </button>
      );
    }
    function App() {
      const state = useFrame(load);
      return (
        <Workbench
          areas={areas}
          texts={en}
          location={parseLocation(areas, "/workbench/rooms")}
          frame={state}
          content={() => ({ list: <Rooms /> })}
        />
      );
    }
    render(<App />);
    const nav = await screen.findByRole("link", { name: /Rooms.*3/ });
    expect(nav).toBeTruthy();
    act(() => {
      screen.getByRole("button", { name: "Add room" }).click();
    });
    expect(screen.getByRole("link", { name: /Rooms.*4/ })).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("entries below an area (#656)", () => {
  const show = () => {
    const areas = demoAreaList();
    return render(
      <Workbench
        areas={areas}
        texts={en}
        location={parseLocation(areas, "/workbench?areas")}
        frame={frame()}
        content={content}
        parts={{ rooms: [{ id: "a", label: "Attic", note: "2", href: "/workbench/rooms/a" }] }}
        storagePrefix="test:"
      />,
    );
  };
  const fold = () => screen.getByRole("button", { name: "Entries below Rooms" });
  afterEach(() => {
    localStorage.clear();
  });

  it("fold away, and stay as the person left them", () => {
    phone(false);
    show();
    expect(screen.getByRole("link", { name: /Attic/u })).toBeTruthy();
    fireEvent.click(fold());
    cleanup();
    show();
    expect(fold().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("link", { name: /Attic/u })).toBeNull();
  });

  it("start folded on the phone, which keeps its own choice", () => {
    phone(true);
    show();
    expect(fold().getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(fold());
    cleanup();
    show();
    expect(fold().getAttribute("aria-expanded")).toBe("true");
  });
});

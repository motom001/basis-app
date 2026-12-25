import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "./Button.js";
import { Count, CountPending } from "./Count.js";
import { Disclosure } from "./Disclosure.js";
import { Facts } from "./Facts.js";
import { EntryList, ListEntry } from "./ListEntry.js";
import { Notice } from "./Notice.js";
import { SideNav } from "./SideNav.js";
import { Icon, isIconName } from "./Icon.js";
import { TabPanel, Tabs } from "./Tabs.js";
import { Tag } from "./Tag.js";

afterEach(cleanup);

describe("Button", () => {
  it("is a secondary button by default and says what it is", () => {
    render(<Button>Look for new versions</Button>);
    const button = screen.getByRole("button", { name: "Look for new versions" });
    expect(button.dataset.button).toBe("secondary");
    expect(button.getAttribute("type")).toBe("button");
  });

  it("keeps its name but cannot be pressed while busy", () => {
    const press = vi.fn();
    render(
      <Button kind="primary" busy onClick={press}>
        Update all
      </Button>,
    );
    const button = screen.getByRole("button", { name: /Update all/ });
    expect(button.getAttribute("aria-busy")).toBe("true");
    fireEvent.click(button);
    expect(press).not.toHaveBeenCalled();
  });
});

describe("Count", () => {
  it("shows 0 and treats nothing waiting as an amount", () => {
    render(<Count value={0} kind="waiting" />);
    expect(screen.getByText("0").dataset.count).toBe("amount");
  });

  it("gives screen readers its own words", () => {
    render(<Count value={5} kind="warning" label="5 new versions" />);
    expect(screen.getByText("5 new versions")).toBeTruthy();
  });

  it("shows a short text as it is", () => {
    render(<Count value="!" kind="warning" title="Look" />);
    expect(screen.getByText("!").title).toBe("Look");
  });

  it("shows a dot without the number", () => {
    const { container } = render(<Count value={1} kind="dot" label="A newer version is out" />);
    const dot = container.querySelector("[data-count]") as HTMLElement;
    expect(dot.dataset.count).toBe("dot");
    expect(dot.textContent).toBe("A newer version is out");
  });
});

describe("CountPending", () => {
  it("says that it is being counted, without a live region", () => {
    const { container } = render(<CountPending label="being counted" title="Counting" />);
    const mark = container.querySelector("[data-count]") as HTMLElement;
    expect(mark.dataset.count).toBe("pending");
    expect(mark.title).toBe("Counting");
    expect(screen.getByText("being counted")).toBeTruthy();
    expect(container.querySelector("[aria-live], [role=status]")).toBeNull();
  });
});

describe("Tag", () => {
  it("is a plain mark that takes a class and attributes of its surroundings", () => {
    render(
      <Tag tone="warn" dot small className="mine" data-mark="x">
        beta
      </Tag>,
    );
    const tag = screen.getByText("beta");
    expect(tag.className).toBe("ba-tag ba-tag--warn ba-tag--dot ba-tag--small mine");
    expect(tag.dataset.mark).toBe("x");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("removes a chosen entry by its named button only", () => {
    const remove = vi.fn();
    render(
      <Tag onRemove={remove} removeLabel="Remove Car">
        Car
      </Tag>,
    );
    fireEvent.click(screen.getByText("Car"));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Remove Car" }));
    expect(remove).toHaveBeenCalledOnce();
  });
});

describe("Disclosure", () => {
  it("says whether it is open and toggles", () => {
    const toggle = vi.fn();
    render(
      <Disclosure open={false} onToggle={toggle} controls="expert" hint="More sources">
        Expert mode
      </Disclosure>,
    );
    const head = screen.getByRole("button", { name: /Expert mode/ });
    expect(head.getAttribute("aria-expanded")).toBe("false");
    expect(head.getAttribute("aria-controls")).toBe("expert");
    fireEvent.click(head);
    expect(toggle).toHaveBeenCalledOnce();
  });

  it("can be a row of a list and passes attributes on", () => {
    render(
      <Disclosure
        open
        onToggle={() => {}}
        shape="row"
        className="mine"
        title="Details"
        data-anchor="x"
      >
        Row
      </Disclosure>,
    );
    const row = screen.getByRole("button", { name: "Row" });
    expect(row.className).toBe("ba-disclosure ba-disclosure--row mine");
    expect(row.title).toBe("Details");
    expect(row.dataset.anchor).toBe("x");
  });
});

describe("Facts", () => {
  it("leaves out rows without a value", () => {
    render(
      <Facts
        rows={[
          { label: "Installed", value: "1.4.0" },
          { label: "Updated", value: undefined },
        ]}
      />,
    );
    expect(screen.getByText("Installed")).toBeTruthy();
    expect(screen.queryByText("Updated")).toBeNull();
  });
});

describe("Notice", () => {
  it("is a polite status, a problem an alert", () => {
    render(<Notice>5 new versions</Notice>);
    expect(screen.getByRole("status").textContent).toContain("5 new versions");
    cleanup();
    render(<Notice tone="bad">Could not reach the catalogue</Notice>);
    expect(screen.getByRole("alert")).toBeTruthy();
  });
});

describe("ListEntry", () => {
  it("marks the chosen entry and calls back", () => {
    const pick = vi.fn();
    render(
      <EntryList label="Installed">
        <ListEntry title="Furniture" id="home.furniture" sub="Version 1.0" current />
        <ListEntry title="Lights" id="home.lights" sub="Version 2.0" onSelect={pick} />
      </EntryList>,
    );
    expect(screen.getByRole("button", { name: /Furniture/ }).getAttribute("aria-current")).toBe(
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: /Lights/ }));
    expect(pick).toHaveBeenCalledOnce();
  });
});

describe("SideNav", () => {
  const groups = [
    { items: [{ id: "overview", label: "Overview", href: "#overview" }] },
    {
      title: "Data",
      items: [
        { id: "backup", label: "Backup", href: "#backup", keywords: ["restore"] },
        { id: "bin", label: "Recycle bin", href: "#bin", count: 82 },
      ],
    },
  ];
  const texts = { label: "Views", search: "Search areas …", nothing: "No area fits." };

  it("marks the chosen view and shows counts", () => {
    render(<SideNav groups={groups} current="backup" texts={texts} locale="en" />);
    expect(screen.getByRole("link", { name: "Backup" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: /Recycle bin/ }).textContent).toContain("82");
  });

  it("does not load the open view again when its link is pressed", () => {
    render(<SideNav groups={groups} current="backup" texts={texts} locale="en" />);
    const open = screen.getByRole("link", { name: "Backup" });
    expect(fireEvent.click(open)).toBe(false);
    expect(fireEvent.click(screen.getByRole("link", { name: "Overview" }))).toBe(true);
  });

  it("filters by name and keywords, and says when nothing fits", () => {
    render(<SideNav groups={groups} texts={texts} />);
    const search = screen.getByRole("searchbox", { name: "Search areas …" });
    fireEvent.change(search, { target: { value: "restore" } });
    expect(screen.getByRole("link", { name: "Backup" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Overview" })).toBeNull();
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(screen.getByText("No area fits.")).toBeTruthy();
  });

  it("ignores case and accents, and finds entries kept only for the search", () => {
    const more = [
      ...groups,
      {
        title: "Settings",
        items: [
          { id: "region", label: "Région", href: "#region", searchOnly: true },
          { id: "log", label: "Log", href: "#log", muted: true },
        ],
      },
    ];
    render(<SideNav groups={more} texts={texts} locale="en" />);
    expect(screen.queryByRole("link", { name: "Région" })).toBeNull();
    expect(screen.getByRole("link", { name: "Log" }).className).toContain("muted");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "REGION" } });
    expect(screen.getByRole("link", { name: "Région" })).toBeTruthy();
  });
});

describe("SideNav with icons (#415)", () => {
  it("draws the icon of a group and an entry, hidden from screen readers, the name as label", () => {
    render(
      <SideNav
        groups={[
          {
            title: "Data",
            icon: <Icon name="database" />,
            items: [
              { id: "backup", label: "Backup", href: "#backup", icon: <Icon name="archive" /> },
              { id: "log", label: "Log", href: "#log", muted: true, title: "Hidden" },
            ],
          },
        ]}
        texts={{ label: "Views", search: "Search", nothing: "Nothing" }}
      />,
    );
    const backup = screen.getByRole("link", { name: "Backup" });
    expect(backup.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByRole("heading", { name: "Data" }).querySelector("svg")).not.toBeNull();
    expect(screen.getByRole("link", { name: "Log" }).getAttribute("title")).toBe("Hidden");
    expect(screen.getByRole("link", { name: "Log" }).querySelector("svg")).toBeNull();
  });

  it("draws nothing for a name outside the icon set", () => {
    const { container } = render(<Icon name="no-such-icon" />);
    expect(container.innerHTML).toBe("");
    expect(isIconName("users")).toBe(true);
  });
});

describe("SideNav with parts of a view", () => {
  const groups = [
    {
      items: [
        {
          id: "house",
          label: "House",
          href: "#house",
          children: [
            { id: "floors", label: "Floors", href: "#floors", current: true, note: "3" },
            { id: "garden", label: "Garden" },
          ],
        },
        { id: "people", label: "People", href: "#people" },
      ],
    },
  ];
  const texts = {
    label: "Views",
    search: "Search areas …",
    nothing: "No area fits.",
    parts: "Parts of {view}",
    later: "later",
  };

  it("shows the parts, marks the chosen one and folds them away", () => {
    const fold = vi.fn();
    render(<SideNav groups={groups} current="house" texts={texts} onFold={fold} />);
    expect(screen.getByRole("link", { name: /Floors/ }).getAttribute("aria-current")).toBe(
      "location",
    );
    expect(screen.getByText("Garden").tagName).toBe("SPAN");
    const arrow = screen.getByRole("button", { name: "Parts of House" });
    expect(arrow.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(arrow);
    expect(arrow.getAttribute("aria-expanded")).toBe("false");
    expect(fold).toHaveBeenCalledWith(["house"]);
  });

  it("starts folded as the person left it and finds a view by its parts", () => {
    render(<SideNav groups={groups} texts={texts} closed={["house"]} />);
    expect(
      screen.getByRole("button", { name: "Parts of House" }).getAttribute("aria-expanded"),
    ).toBe("false");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "garden" } });
    expect(screen.getByRole("link", { name: "House" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "People" })).toBeNull();
  });
});

describe("Tabs", () => {
  it("is a tab list with one open tab, the arrow keys move on", () => {
    const change = vi.fn();
    render(
      <>
        <Tabs
          id="pkg"
          label="Tabs of the package"
          value="overview"
          onChange={change}
          choices={[
            { value: "overview", label: "Overview" },
            { value: "history", label: "History", errors: 2, errorLabel: "2 errors" },
          ]}
        />
        <TabPanel id="pkg" value="overview">
          Facts
        </TabPanel>
      </>,
    );
    const open = screen.getByRole("tab", { name: "Overview" });
    expect(open.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tab", { name: /History/ }).tabIndex).toBe(-1);
    expect(screen.getByRole("tabpanel", { name: "Overview" }).textContent).toBe("Facts");
    fireEvent.keyDown(open, { key: "ArrowRight" });
    expect(change).toHaveBeenCalledWith("history");
    fireEvent.keyDown(open, { key: "End" });
    expect(change).toHaveBeenLastCalledWith("history");
  });

  it("passes data attributes and class names on", () => {
    render(
      <>
        <Tabs
          id="a"
          label="Tabs"
          value="one"
          onChange={() => {}}
          className="row"
          data-anchor="tabs"
          choices={[{ value: "one", label: "One", data: { "data-anchor": "tabs.one" } }]}
        />
        <TabPanel id="a" value="one" className="panel" data-anchor="tabs.panel">
          Text
        </TabPanel>
      </>,
    );
    const row = screen.getByRole("tablist");
    expect(row.className).toBe("ba-tabrow row");
    expect(row.dataset.anchor).toBe("tabs");
    expect(screen.getByRole("tab").dataset.anchor).toBe("tabs.one");
    expect(screen.getByRole("tabpanel").className).toBe("ba-tabrow-panel panel");
    expect(screen.getByRole("tabpanel").dataset.anchor).toBe("tabs.panel");
  });

  it("scrolls the row, not the page, to the open tab", () => {
    // jsdom has no layout: a row of 100 px with tabs of 80 px each.
    const box = (left: number, right: number) => ({ left, right }) as DOMRect;
    const wide = vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(240);
    const room = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(100);
    const rects = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        if (this.getAttribute("role") !== "tab") return box(0, 100);
        const at = [...this.parentElement!.children].indexOf(this) * 80;
        return box(at - this.parentElement!.scrollLeft, at + 80 - this.parentElement!.scrollLeft);
      });
    const tabs = (value: "a" | "b" | "c") => (
      <Tabs
        id="wide"
        label="Tabs"
        value={value}
        onChange={() => {}}
        choices={[
          { value: "a", label: "A" },
          { value: "b", label: "B" },
          { value: "c", label: "C" },
        ]}
      />
    );
    const { rerender } = render(tabs("c"));
    const row = screen.getByRole("tablist");
    expect(row.scrollLeft).toBe(140);
    rerender(tabs("a"));
    expect(row.scrollLeft).toBe(0);
    for (const spy of [wide, room, rects]) spy.mockRestore();
  });
});

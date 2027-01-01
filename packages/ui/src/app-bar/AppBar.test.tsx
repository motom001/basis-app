import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  APP_BAR_TEXTS_DE,
  APP_BAR_TEXTS_EN,
  AdminModeBar,
  AppBar,
  minutesLeft,
  type AppBarAccount,
  type AppBarProps,
} from "./AppBar.js";

import { SEARCH_RESULTS_TEXTS_EN } from "../search/results.js";
afterEach(cleanup);

const AREAS = [
  { id: "rooms", label: "Rooms", href: "/rooms" },
  { id: "workbench", label: APP_BAR_TEXTS_EN.workbench, href: "/workbench" },
];

function Bar(props: Partial<AppBarProps> & { onEnter?: (v: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <>
      <input aria-label="Elsewhere" />
      <AppBar
        brand={<span>Demo house</span>}
        home="/"
        appName="Demo house"
        areas={AREAS}
        current="rooms"
        search={{
          value,
          onChange: setValue,
          ...(props.onEnter ? { onEnter: props.onEnter } : {}),
          label: "Search your rooms",
          placeholder: "Search in your rooms …",
        }}
        texts={APP_BAR_TEXTS_EN}
        {...props}
      />
    </>
  );
}

describe("AppBar", () => {
  it("shows logo, the work area and the Workbench, and marks where the person is", () => {
    render(<Bar />);
    expect(screen.getByRole("link", { name: "Demo house" }).getAttribute("href")).toBe("/");
    const nav = screen.getByRole("navigation", { name: "Areas" });
    const rooms = screen.getByRole("link", { name: "Rooms" });
    expect(nav.contains(rooms)).toBe(true);
    expect(rooms.getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Workbench" }).getAttribute("aria-current")).toBeNull();
  });

  it("has no account menu without an account", () => {
    render(<Bar />);
    expect(document.querySelector(".ba-appbar__account")).toBeNull();
  });

  it("jumps into the search with / but not while typing elsewhere", () => {
    render(<Bar />);
    const field = screen.getByRole("searchbox", { name: "Search your rooms" });
    const elsewhere = screen.getByRole("textbox", { name: "Elsewhere" });
    elsewhere.focus();
    fireEvent.keyDown(elsewhere, { key: "/" });
    expect(document.activeElement).toBe(elsewhere);
    elsewhere.blur();
    fireEvent.keyDown(document.body, { key: "/" });
    expect(document.activeElement).toBe(field);
  });

  it("hands the text to the app on Enter and clears it with Esc", () => {
    const enter = vi.fn();
    render(<Bar onEnter={enter} />);
    const field = screen.getByRole<HTMLInputElement>("searchbox");
    fireEvent.change(field, { target: { value: "kitchen" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(enter).toHaveBeenCalledWith("kitchen");
    fireEvent.keyDown(field, { key: "Escape" });
    expect(field.value).toBe("");
  });

  it("has a menu with My account, administer and sign out", () => {
    const start = vi.fn();
    const signOut = vi.fn();
    const account: AppBarAccount = {
      name: "Lea Example",
      detail: "lea@example.org",
      accountHref: "/account",
      adminMode: { allowed: true, on: false, start, end: vi.fn() },
      items: [{ id: "about", label: "About Demo house", onSelect: vi.fn() }],
      signOut,
    };
    render(<Bar account={account} />);
    const who = screen.getByRole("button", { name: "Lea Example" });
    expect(who.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(who);
    expect(screen.getByRole("link", { name: "My account" }).getAttribute("href")).toBe("/account");
    expect(screen.getByRole("button", { name: "About Demo house" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Administer Demo house" }));
    expect(start).toHaveBeenCalled();
    // the menu closes after a choice
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
    fireEvent.click(who);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalled();
  });

  it("offers to end the admin mode while it runs, and nothing without the right", () => {
    const end = vi.fn();
    const { rerender } = render(
      <Bar
        account={{ name: "Lea", adminMode: { allowed: true, on: true, start: vi.fn(), end } }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Lea" }));
    expect(screen.getByText("in administration mode")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "End administration" }));
    expect(end).toHaveBeenCalled();
    rerender(
      <Bar
        account={{ name: "Lea", adminMode: { allowed: false, on: false, start: vi.fn(), end } }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Lea" }));
    expect(screen.queryByRole("button", { name: /Administer|End administration/ })).toBeNull();
  });

  it("names Report an error and About itself, above Sign out", () => {
    const report = vi.fn();
    const account: AppBarAccount = {
      name: "Lea",
      accountHref: "/account",
      items: [{ id: "help", label: "Help", href: "/help" }],
      report: { onSelect: report },
      about: { href: "/about" },
      signOut: vi.fn(),
    };
    const { rerender } = render(<Bar account={account} />);
    const open = () => fireEvent.click(screen.getByRole("button", { name: /Lea/ }));
    const entries = () =>
      [...document.querySelectorAll(".ba-appbar__entry")].map((e) => e.textContent);
    open();
    expect(entries()).toEqual([
      "My account",
      "Help",
      "Report an error",
      "About Demo house",
      "Sign out",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Report an error" }));
    expect(report).toHaveBeenCalledOnce();
    rerender(<Bar account={{ name: "Lea", signOut: vi.fn() }} />);
    open();
    expect(entries()).toEqual(["Sign out"]);
  });

  it("closes the menu with Esc and gives the focus back", () => {
    render(<Bar account={{ name: "Lea", signOut: vi.fn() }} />);
    const who = screen.getByRole("button", { name: "Lea" });
    fireEvent.click(who);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
    expect(document.activeElement).toBe(who);
  });

  it("shows who an admin is signed in as above everything, with the way back (#347)", () => {
    render(
      <Bar
        account={{
          name: "Lea",
          signedInAs: { name: "Lea", back: "/signin/back" },
          signOut: vi.fn(),
        }}
      />,
    );
    const bar = document.querySelector(".ba-asbar")!;
    expect(bar.nextElementSibling?.classList.contains("ba-appbar")).toBe(true);
    expect(screen.getByRole("status").textContent).toBe("Signed in as Lea");
    const back = screen.getByRole("button", { name: "Back to my own account" });
    expect(back.closest("form")?.getAttribute("action")).toBe("/signin/back");
    expect(back.closest("form")?.getAttribute("method")).toBe("post");
  });

  it("has no such bar in an ordinary session", () => {
    render(<Bar account={{ name: "Lea" }} />);
    expect(document.querySelector(".ba-asbar")).toBeNull();
  });

  it("has every text in German too", () => {
    for (const key of Object.keys(APP_BAR_TEXTS_EN))
      expect(APP_BAR_TEXTS_DE[key as keyof typeof APP_BAR_TEXTS_DE]).toBeTruthy();
    expect(APP_BAR_TEXTS_DE.workbench).toBe("Werkbank");
  });
});

describe("AdminModeBar", () => {
  it("is red with the reason in the work area", () => {
    render(
      <AdminModeBar
        quiet={false}
        appName="Demo house"
        reason="You also see locked rooms."
        end={vi.fn()}
        texts={APP_BAR_TEXTS_EN}
      />,
    );
    expect(screen.getByRole("status").textContent).toBe(
      "You are administering Demo house. You also see locked rooms.",
    );
  });

  it("is a quiet line with the minutes left in the Workbench", () => {
    const end = vi.fn();
    const until = new Date(Date.now() + 14 * 60_000 - 1000).toISOString();
    render(
      <AdminModeBar quiet appName="Demo house" until={until} end={end} texts={APP_BAR_TEXTS_DE} />,
    );
    expect(screen.getByRole("status").textContent).toBe("");
    expect(screen.getByText("noch 14 Min.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Verwaltung beenden" }));
    expect(end).toHaveBeenCalled();
  });

  it("counts minutes up and never below 0", () => {
    expect(minutesLeft(null, 0)).toBeNull();
    expect(minutesLeft(new Date(90_000).toISOString(), 0)).toBe(2);
    expect(minutesLeft(new Date(0).toISOString(), 60_000)).toBe(0);
  });
});

describe("results below the search (#577)", () => {
  const results = {
    status: "2 results",
    items: [
      { id: "a", label: "Region", href: "#region" },
      { id: "b", label: "Time zone", path: "Region", href: "#zone", sub: "Settings" },
    ],
  };
  const Bar = () => {
    const [value, onChange] = useState("");
    return (
      <AppBar
        brand="Demo"
        home="/"
        appName="Demo"
        areas={[]}
        search={{ value, onChange, label: "Search the Workbench", placeholder: "…", results }}
        texts={APP_BAR_TEXTS_EN}
      />
    );
  };
  it("opens the chosen one with the arrow keys and Enter, then is empty again", () => {
    render(<Bar />);
    const field = screen.getByRole("combobox", { name: "Search the Workbench" });
    expect(screen.queryByRole("listbox")).toBeNull();
    fireEvent.change(field, { target: { value: "zone" } });
    const options = screen.getAllByRole("option");
    expect(options.map((o) => o.getAttribute("aria-selected"))).toEqual(["true", "false"]);
    expect(options[1]?.textContent).toBe("Region › Time zoneSettings");
    fireEvent.keyDown(field, { key: "ArrowDown" });
    expect(field.getAttribute("aria-activedescendant")).toBe(options[1]?.id);
    // The app's router takes real clicks on links.
    let opened: string | null | undefined;
    const router = (e: Event) => {
      e.preventDefault();
      opened = (e.target as Element).closest("a")?.getAttribute("href");
    };
    addEventListener("click", router, { once: true });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(opened).toBe("#zone");
    expect((field as HTMLInputElement).value).toBe("");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("goes away with a click beside it and comes back when one types on", () => {
    render(<Bar />);
    const field = screen.getByRole("combobox");
    fireEvent.change(field, { target: { value: "z" } });
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("listbox")).toBeNull();
    fireEvent.change(field, { target: { value: "zo" } });
    expect(screen.getByRole("status").textContent).toBe("2 results");
  });
});

describe("the wide window below the search", () => {
  const item = (n: number) => ({
    id: `user/${String(n)}`,
    label: `User ${String(n)}`,
    href: `#user-${String(n)}`,
  });
  const groups = [
    {
      id: "settings",
      label: "Settings",
      items: [
        {
          id: "zone",
          label: "Time zone",
          path: ["Region"],
          kind: "Setting",
          text: "Every user sees times in this zone.",
          value: "Europe/Berlin",
          href: "#zone",
        },
      ],
    },
    { id: "entries", label: "Entries", items: Array.from({ length: 9 }, (_, n) => item(n)) },
    {
      id: "manual",
      label: "Manual",
      items: [{ id: "m", label: "Users", href: "https://manual.example/users", external: true }],
    },
    { id: "empty", label: "Nothing here", items: [] },
  ];
  const Bar = ({ none = false }) => {
    const [value, onChange] = useState("");
    return (
      <AppBar
        brand="Demo"
        home="/"
        appName="Demo"
        areas={[]}
        search={{
          value,
          onChange,
          label: "Search the Workbench",
          placeholder: "…",
          results: {
            groups: none ? [] : groups,
            words: value,
            status: none ? "Nothing fits" : "11 results",
            texts: SEARCH_RESULTS_TEXTS_EN,
          },
        }}
        texts={APP_BAR_TEXTS_EN}
      />
    );
  };
  const typed = (props = {}) => {
    render(<Bar {...props} />);
    const field = screen.getByRole("combobox");
    fireEvent.change(field, { target: { value: "user" } });
    return field as HTMLInputElement;
  };

  it("shows groups with a few results each, and the whole group with its filter", () => {
    typed();
    expect(screen.queryByText("Nothing here")).toBeNull();
    // 1 setting, 5 of 9 entries with "Show all 9", 1 page of the manual.
    expect(screen.getAllByRole("option")).toHaveLength(8);
    fireEvent.click(screen.getByRole("option", { name: "Show all 9" }));
    expect(screen.getAllByRole("option")).toHaveLength(9);
    const filter = screen.getByRole("button", { name: "Entries 9" });
    expect(filter.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Everything 11" }));
    expect(screen.getAllByRole("option")).toHaveLength(8);
  });

  it("marks the words and previews the chosen one with its value", () => {
    const field = typed();
    const [zone] = screen.getAllByRole("option");
    expect(zone?.querySelector("mark")?.textContent).toBe("user");
    expect(screen.getByRole("heading", { name: "Time zone" })).toBeTruthy();
    expect(screen.getByRole("definition").textContent).toBe("Europe/Berlin");
    fireEvent.keyDown(field, { key: "ArrowDown" });
    expect(screen.getByRole("heading", { name: "User 0" })).toBeTruthy();
    expect(field.getAttribute("aria-activedescendant")).toBe(screen.getAllByRole("option")[1]?.id);
  });

  it("empties the field after a result here, and stays open after one in a new tab", () => {
    const stop = (e: Event) => e.preventDefault();
    addEventListener("click", stop);
    const field = typed();
    fireEvent.keyDown(field, { key: "ArrowUp" });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(field.value).toBe("user");
    expect(screen.getByRole("option", { selected: true }).getAttribute("target")).toBe("_blank");
    fireEvent.keyDown(field, { key: "ArrowDown" });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(field.value).toBe("");
    expect(screen.queryByRole("listbox")).toBeNull();
    removeEventListener("click", stop);
  });

  it("stays while the focus is on its filter, and goes when the focus leaves", () => {
    const field = typed();
    fireEvent.keyDown(field, { key: "Tab" });
    const filter = screen.getByRole("button", { name: "Entries 9" });
    fireEvent.blur(field, { relatedTarget: filter });
    expect(screen.getByRole("listbox")).toBeTruthy();
    fireEvent.keyDown(filter, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(field.value).toBe("user");
    fireEvent.change(field, { target: { value: "users" } });
    fireEvent.blur(field, {
      relatedTarget: screen.getByRole("link", { name: "Demo" }),
    });
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("says so when nothing was found", () => {
    const field = typed({ none: true });
    expect(screen.getByRole("status").textContent).toBe("Nothing fits");
    expect(field.getAttribute("aria-expanded")).toBe("false");
  });
});

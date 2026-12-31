// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Questions } from "../question/Questions.js";
import { Menu, type MenuControl, type MenuItem } from "./Menu.js";
import { nextByLetters, placeOf } from "./place.js";

afterEach(cleanup);

const run = { rename: vi.fn(), remove: vi.fn() };
const items: MenuItem[] = [
  {
    id: "remove",
    label: "Delete",
    danger: { title: "Delete room?", yes: "Delete room" },
    run: run.remove,
  },
  { id: "rename", label: "Rename", icon: "pencil", run: run.rename },
  { id: "plan", label: "Open plan", href: "#plan", group: "Show" },
  { id: "share", label: "Share", locked: "Only the owner may share.", group: "Show" },
];
const open = () => fireEvent.click(screen.getByRole("button", { name: "Room" }));
const focused = () => document.activeElement?.textContent;
const key = (name: string) => fireEvent.keyDown(document.activeElement!, { key: name });

describe("Menu", () => {
  it("puts groups together and what is lost at the end", () => {
    render(<Menu label="Room" items={items} />);
    open();
    const menu = screen.getByRole("menu", { name: "Room" });
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((one) => one.querySelector(".ba-menu__text")?.textContent),
    ).toEqual(["Rename", "Open plan", "Share", "Delete"]);
    expect(
      within(screen.getByRole("group", { name: "Show" })).getAllByRole("menuitem"),
    ).toHaveLength(2);
    expect(screen.getByRole("menuitem", { name: "Open plan" }).getAttribute("href")).toBe("#plan");
  });

  it("moves by keys and letters, and Esc gives the focus back", () => {
    render(<Menu label="Room" iconOnly items={items} />);
    const button = screen.getByRole("button", { name: "Room" });
    button.focus();
    key("ArrowDown");
    expect(focused()).toBe("Rename");
    key("ArrowUp");
    expect(focused()).toBe("Delete");
    key("ArrowDown");
    key("o");
    expect(focused()).toBe("Open plan");
    key("End");
    key("Home");
    expect(focused()).toBe("Rename");
    key("Escape");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("runs an entry, but not a locked one, which says why", () => {
    render(<Menu label="Room" items={items} />);
    open();
    const share = screen.getByRole("menuitem", { name: "Share" });
    expect(document.getElementById(share.getAttribute("aria-describedby")!)?.textContent).toBe(
      "Only the owner may share.",
    );
    fireEvent.click(share);
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
    expect(run.rename).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("asks before something is lost, and shows an error", async () => {
    run.remove.mockRejectedValueOnce(new Error("Two devices are in here."));
    render(
      <>
        <Questions />
        <Menu label="Room" items={items} />
      </>,
    );
    open();
    await act(async () => void fireEvent.click(screen.getByRole("menuitem", { name: "Delete" })));
    expect(run.remove).not.toHaveBeenCalled();
    await act(
      async () => void fireEvent.click(screen.getByRole("button", { name: "Delete room" })),
    );
    expect(run.remove).toHaveBeenCalledOnce();
    expect(screen.getByRole("alertdialog", { name: "That did not work" }).textContent).toContain(
      "Two devices are in here.",
    );
  });

  it("closes with a click outside and opens from outside", () => {
    const control = createRef<MenuControl>();
    render(<Menu label="Room" items={items} control={control} />);
    act(() => control.current?.open({ x: 10, y: 20 }));
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("placeOf", () => {
  const view = { width: 1000, height: 600 };
  const list = { width: 200, height: 300 };
  it("stands below, and above when there is no room", () => {
    expect(placeOf({ top: 20, bottom: 50, left: 500, right: 540 }, list, view, "end")).toEqual({
      top: 54,
      left: 340,
      maxHeight: 538,
    });
    expect(placeOf({ top: 500, bottom: 530, left: 500, right: 540 }, list, view, "start")).toEqual({
      top: 196,
      left: 500,
      maxHeight: 488,
    });
  });
  it("stays inside the window", () => {
    expect(placeOf({ top: 20, bottom: 50, left: 960, right: 990 }, list, view, "start").left).toBe(
      790,
    );
    expect(
      placeOf(
        { top: 20, bottom: 50, left: 90, right: 130 },
        list,
        { width: 230, height: 600 },
        "end",
      ).left,
    ).toBe(8);
  });
});

describe("nextByLetters", () => {
  const labels = ["Rename", "Remove", "Share"];
  it("walks on with the same letter and looks for a word with several", () => {
    expect(nextByLetters(labels, 0, "r")).toBe(1);
    expect(nextByLetters(labels, 1, "rr")).toBe(0);
    expect(nextByLetters(labels, 0, "rem")).toBe(1);
    expect(nextByLetters(labels, 0, "x")).toBe(-1);
  });
});

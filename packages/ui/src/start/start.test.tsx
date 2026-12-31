// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_START_TILES, readLayout } from "./layout.js";
import { StartPage, type StartTile } from "./StartPage.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const tiles: StartTile[] = [
  { key: "tasks", name: "Tasks", content: <a href="#t">3 tasks</a> },
  { key: "rooms", name: "Rooms", content: <a href="#r">12 rooms</a>, size: "medium" },
  { key: "mail", name: "Mail", content: null },
  { key: "energy", name: "Energy", content: <p>4 kWh</p>, offered: true },
];

describe("readLayout", () => {
  it("starts with everything that is not only offered, and keeps an empty page empty", () => {
    expect(readLayout(null, tiles)).toEqual([
      { key: "tasks", size: "small" },
      { key: "rooms", size: "medium" },
      { key: "mail", size: "small" },
    ]);
    expect(readLayout([], tiles)).toEqual([]);
  });
  it("forgives what it does not understand, and keeps tiles that are gone for now", () => {
    const saved = [
      { key: "rooms", size: "huge" },
      { key: "from-a-package", size: "large" },
      { key: "rooms", size: "small" },
      null,
      7,
      { size: "small" },
    ];
    expect(readLayout(saved, tiles)).toEqual([
      { key: "rooms", size: "medium" },
      { key: "from-a-package", size: "large" },
    ]);
    const many = Array.from({ length: 99 }, (_, i) => ({ key: String(i), size: "small" }));
    expect(readLayout(many, tiles)).toHaveLength(MAX_START_TILES);
  });
});

describe("StartPage", () => {
  const saved = vi.fn();
  function Page({ start = null }: { readonly start?: unknown }) {
    const [layout, setLayout] = useState<unknown>(start);
    const [arranging, setArranging] = useState(false);
    return (
      <>
        <button
          type="button"
          onClick={() => {
            setArranging(true);
          }}
        >
          Arrange
        </button>
        <StartPage
          tiles={tiles}
          layout={layout}
          onChange={(next) => {
            saved(next);
            setLayout(next);
          }}
          arranging={arranging}
          onArranging={setArranging}
        />
      </>
    );
  }
  const press = (name: string) => {
    fireEvent.click(screen.getByRole("button", { name }));
  };
  const order = () => screen.getAllByRole("group").map((bar) => bar.getAttribute("aria-label"));
  const last = () => saved.mock.lastCall?.[0] as unknown;

  it("shows the tiles, without those that have nothing to show", () => {
    render(<Page />);
    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(screen.queryByText("There is nothing to show here right now.")).toBeNull();
  });

  it("moves, resizes, removes and adds, says so, and leads back to the start state", () => {
    render(<Page />);
    press("Arrange");
    expect(order()).toEqual(["Tasks", "Rooms", "Mail"]);
    press("Move Rooms forward");
    expect(order()).toEqual(["Rooms", "Tasks", "Mail"]);
    expect(screen.getByRole("status").textContent).toBe("Rooms: place 1");
    fireEvent.keyDown(screen.getByRole("button", { name: "Move Rooms" }), { key: "ArrowRight" });
    expect(order()).toEqual(["Tasks", "Rooms", "Mail"]);
    expect(last()).toBeNull();
    fireEvent.change(screen.getByRole("combobox", { name: "Size of Tasks" }), {
      target: { value: "large" },
    });
    press("Remove Mail");
    press("+ Energy");
    expect(last()).toEqual([
      { key: "tasks", size: "large" },
      { key: "rooms", size: "medium" },
      { key: "energy", size: "small" },
    ]);
    press("Back to the start state");
    expect(last()).toBeNull();
    expect(order()).toEqual(["Tasks", "Rooms", "Mail"]);
    press("Done");
    expect(screen.queryAllByRole("group")).toHaveLength(0);
  });

  it("moves past a tile whose package is gone, and keeps it", () => {
    render(<Page start={["tasks", "gone", "rooms"].map((key) => ({ key, size: "small" }))} />);
    press("Arrange");
    press("Move Rooms forward");
    expect((last() as { key: string }[]).map((tile) => tile.key)).toEqual([
      "rooms",
      "tasks",
      "gone",
    ]);
  });

  it("keeps the focus when the focused button is gone", () => {
    const { container } = render(<Page />);
    press("Arrange");
    const remove = screen.getByRole("button", { name: "Remove Mail" });
    remove.focus();
    fireEvent.click(remove);
    expect(document.activeElement).toBe(container.querySelector(".ba-start"));
  });

  it("drops beside a tile in the same row", () => {
    const { container } = render(<Page />);
    press("Arrange");
    const cells = [...container.querySelectorAll<HTMLElement>(".ba-start__cell")];
    const box = (element: Element, x: number, width: number) =>
      vi.spyOn(element, "getBoundingClientRect").mockReturnValue(new DOMRect(x, 0, width, 100));
    const grid = container.querySelector(".ba-start__grid");
    if (grid) box(grid, 0, 300);
    cells.forEach((cell, i) => box(cell, i * 100, 100));
    document.elementFromPoint = (x) => cells[Math.floor(x / 100)] ?? null;
    const first = cells[0];
    if (!first) throw new Error("no tile");
    const handle = within(first).getByRole("button", { name: "Move Tasks" });
    const at = (type: string, x: number) => {
      const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: 90, button: 0 });
      Object.assign(event, { pointerId: 1, pointerType: "mouse", isPrimary: true });
      fireEvent(handle, event);
    };
    at("pointerdown", 10);
    at("pointermove", 120);
    expect(cells[1]?.dataset.sort).toBe("before");
    at("pointermove", 180);
    expect(cells[1]?.dataset.sort).toBe("after");
    expect(cells[1]?.dataset.sortAcross).toBe("");
    at("pointerup", 180);
    expect(order()).toEqual(["Rooms", "Tasks", "Mail"]);
  });
});

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DragHandle, movedBeside, movedBy, useSort } from "./useSort.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the order of a list", () => {
  it("puts an entry before or after another one", () => {
    expect(movedBeside(["a", "b", "c"], "a", "c", "before")).toEqual(["b", "a", "c"]);
    expect(movedBeside(["a", "b", "c"], "a", "c", "after")).toEqual(["b", "c", "a"]);
    expect(movedBeside(["a", "b", "c"], "c", "a", "before")).toEqual(["c", "a", "b"]);
    expect(movedBeside(["a", "b"], "a", "x", "after")).toEqual(["a", "b"]);
  });

  it("moves an entry one place and stops at the ends", () => {
    expect(movedBy(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(movedBy(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
    expect(movedBy(["a", "b", "c"], "a", -1)).toEqual(["a", "b", "c"]);
    expect(movedBy(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
  });
});

function List({ may }: { readonly may?: (id: string, beside: string) => boolean }) {
  const [list, setList] = useState(["a", "b", "c"]);
  const sort = useSort({
    ...(may ? { may } : {}),
    onDrop: (id, beside, side) => {
      setList(movedBeside(list, id, beside, side));
    },
  });
  return (
    <ul>
      {list.map((id) => (
        <li key={id} {...sort.item(id)}>
          <DragHandle
            label={`Move ${id}`}
            start={(event) => {
              sort.start(event, id);
            }}
            onDown={() => {
              setList(movedBy(list, id, 1));
            }}
          />
          <span>{id}</span>
        </li>
      ))}
    </ul>
  );
}

const order = () => screen.getAllByRole("listitem").map((x) => x.textContent);
/** Lays the entries out 40 px high each; jsdom has no layout. */
function layOut() {
  const rows = screen.getAllByRole("listitem");
  rows.forEach((row, index) => {
    vi.spyOn(row, "getBoundingClientRect").mockReturnValue(new DOMRect(0, index * 40, 200, 40));
  });
  document.elementFromPoint = (_x, y) => rows[Math.floor(y / 40)] ?? null;
}
const drag = (name: string, to: number, end: () => void) => {
  layOut();
  fireEvent.pointerDown(screen.getByRole("button", { name }), {
    button: 0,
    pointerId: 1,
    clientX: 5,
    clientY: 5,
  });
  fireEvent.pointerMove(window, { pointerId: 1, clientX: 5, clientY: to });
  end();
};
const drop = () => fireEvent.pointerUp(window, { pointerId: 1 });

describe("useSort", () => {
  it("drops an entry beside the one under the pointer and shows where", () => {
    render(<List />);
    drag("Move a", 110, () => {
      expect(screen.getAllByRole("listitem").map((x) => x.dataset.sort)).toEqual([
        "dragged",
        undefined,
        "after",
      ]);
      drop();
    });
    expect(order()).toEqual(["b", "c", "a"]);
  });

  it("gives up on Escape and where it may not land", () => {
    render(<List />);
    drag("Move a", 110, () => fireEvent.keyDown(window, { key: "Escape" }));
    drop();
    expect(order()).toEqual(["a", "b", "c"]);
    cleanup();
    render(<List may={(_id, beside) => beside !== "c"} />);
    drag("Move a", 110, drop);
    expect(order()).toEqual(["a", "b", "c"]);
  });

  it("moves with the arrow keys", () => {
    render(<List />);
    fireEvent.keyDown(screen.getByRole("button", { name: "Move a" }), { key: "ArrowDown" });
    expect(order()).toEqual(["b", "a", "c"]);
  });
});

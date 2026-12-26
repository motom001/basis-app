import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetThreeColumns, ThreeColumns, THREE_COLUMNS_TEXTS_DE } from "./ThreeColumns.js";

function frame(props: Partial<Parameters<typeof ThreeColumns>[0]> = {}) {
  return render(
    <ThreeColumns place="workbench" {...props}>
      <nav>views</nav>
      <ul>
        <li>
          <a href="#one">one</a>
        </li>
      </ul>
      <section>
        <h1>Chosen package</h1>
      </section>
    </ThreeColumns>,
  );
}

const columns = () =>
  (document.querySelector(".ba-three") as HTMLElement).style.gridTemplateColumns;

beforeEach(() => {
  localStorage.clear();
  window.innerWidth = 1600;
});
afterEach(cleanup);

describe("ThreeColumns", () => {
  it("has a grip on both lines, so list and chosen item share the room", () => {
    frame();
    expect(screen.getAllByRole("separator")).toHaveLength(2);
    expect(columns()).toBe("220px 340px minmax(0px, 1fr)");
  });

  it("moves the right grip with the arrow keys and keeps the width", () => {
    frame();
    const grip = screen.getByRole("separator", { name: "Fold Details away" });
    fireEvent.keyDown(grip, { key: "ArrowRight" });
    fireEvent.keyDown(grip, { key: "ArrowRight" });
    expect(columns()).toBe("220px 380px minmax(0px, 1fr)");
    cleanup();
    frame();
    expect(columns()).toBe("220px 380px minmax(0px, 1fr)");
  });

  it("folds a column away on Enter and leaves a tab that opens it again", () => {
    frame();
    fireEvent.click(screen.getByRole("separator", { name: "Fold Views away" }), { detail: 0 });
    expect(columns()).toBe("32px 340px minmax(0px, 1fr)");
    fireEvent.click(screen.getByRole("button", { name: "Open Views" }));
    expect(columns()).toBe("220px 340px minmax(0px, 1fr)");
  });

  it("names the open item on the tab of a folded right column", () => {
    frame({ open: "one" });
    fireEvent.click(screen.getByRole("separator", { name: "Fold Details away" }), { detail: 0 });
    expect(screen.getByRole("button", { name: "Open Details: Chosen package" })).toBeTruthy();
  });

  it("opens a folded right column when a link in the list is clicked", () => {
    frame();
    fireEvent.click(screen.getByRole("separator", { name: "Fold Details away" }), { detail: 0 });
    fireEvent.click(screen.getByRole("link", { name: "one" }));
    expect(screen.getAllByRole("separator")).toHaveLength(2);
  });

  it("returns to the usual width on Home", () => {
    frame();
    const grip = screen.getByRole("separator", { name: "Fold Views away" });
    fireEvent.keyDown(grip, { key: "ArrowRight" });
    fireEvent.keyDown(grip, { key: "Home" });
    expect(columns()).toBe("220px 340px minmax(0px, 1fr)");
  });

  it("keeps widths per person and forgets them on reset", () => {
    frame({ person: "a" });
    fireEvent.keyDown(screen.getByRole("separator", { name: "Fold Views away" }), {
      key: "ArrowRight",
    });
    expect(columns()).toBe("240px 340px minmax(0px, 1fr)");
    act(() => {
      resetThreeColumns(["workbench"], "a");
    });
    expect(columns()).toBe("220px 340px minmax(0px, 1fr)");
  });

  it("stands the columns one below the other on a narrow screen, without grips", () => {
    window.innerWidth = 600;
    frame();
    expect(screen.queryAllByRole("separator")).toHaveLength(0);
    expect(columns()).toBe("");
  });

  it("drags the whole line, not only the grip", () => {
    frame();
    const line = document.querySelectorAll<HTMLElement>(".ba-divider")[1] as HTMLElement;
    line.setPointerCapture = () => undefined;
    fireEvent.pointerDown(line, { button: 0, clientX: 560 });
    fireEvent.pointerMove(line, { clientX: 562 });
    expect(columns()).toBe("220px 340px minmax(0px, 1fr)");
    fireEvent.pointerMove(line, { clientX: 620 });
    expect(columns()).toBe("220px 400px minmax(0px, 1fr)");
    expect(document.body.classList.contains("ba-dragging")).toBe(true);
    fireEvent.pointerUp(line);
    expect(document.body.classList.contains("ba-dragging")).toBe(false);
    fireEvent.doubleClick(line);
    expect(columns()).toBe("220px 340px minmax(0px, 1fr)");
  });

  it("does not fold on a tap on the line", () => {
    frame();
    const line = document.querySelector<HTMLElement>(".ba-divider") as HTMLElement;
    line.setPointerCapture = () => undefined;
    fireEvent.pointerDown(line, { button: 0, clientX: 220 });
    fireEvent.pointerUp(line);
    expect(columns()).toBe("220px 340px minmax(0px, 1fr)");
  });

  it("takes larger steps with Shift and the largest width with End, and says the limits", () => {
    frame();
    const grip = screen.getByRole("separator", { name: "Fold Views away" });
    fireEvent.keyDown(grip, { key: "ArrowRight", shiftKey: true });
    expect(columns()).toBe("300px 340px minmax(0px, 1fr)");
    fireEvent.keyDown(grip, { key: "End" });
    expect(columns()).toBe("420px 340px minmax(0px, 1fr)");
    expect(grip.getAttribute("aria-valuemin")).toBe("140");
    expect(grip.getAttribute("aria-valuemax")).toBe("420");
    expect(grip.getAttribute("aria-valuetext")).toBe("420 pixels");
  });

  it("starts with the usual widths of its place and returns to them", () => {
    const usual = (width: number) => ({ middle: width / 2, leftFolded: width <= 820 });
    frame({ usual });
    expect(columns()).toBe("220px 800px minmax(0px, 1fr)");
    const grip = screen.getByRole("separator", { name: "Fold Details away" });
    fireEvent.keyDown(grip, { key: "ArrowLeft" });
    expect(columns()).toBe("220px 780px minmax(0px, 1fr)");
    fireEvent.keyDown(grip, { key: "Home" });
    expect(columns()).toBe("220px 800px minmax(0px, 1fr)");
  });

  it("starts folded on a tablet held upright and keeps it open once opened", () => {
    window.innerWidth = 800;
    const usual = (width: number) => ({ leftFolded: width <= 820 });
    frame({ usual, narrowUpTo: 767 });
    fireEvent.click(screen.getByRole("button", { name: "Open Views" }));
    cleanup();
    frame({ usual, narrowUpTo: 767 });
    expect(screen.queryByRole("button", { name: "Open Views" })).toBeNull();
  });

  it("carries the data attributes of the app", () => {
    frame({ data: { "data-step": "list" } });
    expect(document.querySelector(".ba-three")?.getAttribute("data-step")).toBe("list");
  });

  it("speaks German when given the German words", () => {
    frame({ texts: THREE_COLUMNS_TEXTS_DE });
    expect(screen.getByRole("separator", { name: "Ansichten einklappen" })).toBeTruthy();
  });
});

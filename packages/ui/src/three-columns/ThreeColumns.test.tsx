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

  it("speaks German when given the German words", () => {
    frame({ texts: THREE_COLUMNS_TEXTS_DE });
    expect(screen.getByRole("separator", { name: "Ansichten einklappen" })).toBeTruthy();
  });
});

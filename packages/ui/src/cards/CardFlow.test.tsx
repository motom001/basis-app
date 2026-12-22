import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CardCatalog } from "./CardCatalog.js";
import { CardChoices, CardFlow, type CardFlowProps } from "./CardFlow.js";
import { mayMove, type CardPlace, type FlowCard, type FlowLane } from "./model.js";
import { dropIndex } from "./useCardDrag.js";

afterEach(cleanup);

const card = (id: string, more: Partial<FlowCard> = {}): FlowCard => ({
  id,
  name: `Card ${id}`,
  sentence: [`Do ${id}.`],
  ...more,
});

const lanes = (): FlowLane[] => [
  {
    id: "when",
    title: "When",
    cards: [card("w", { own: false, outputs: ["Title", "Date", "Days left"] })],
  },
  {
    id: "then",
    title: "Then",
    moves: "steps",
    add: "Add a card",
    cards: [card("a"), card("b"), card("g", { lane: group() })],
  },
  { id: "else", title: "Else", moves: "steps", empty: "Nothing", cards: [] },
];
const group = (): FlowLane => ({ id: "in", title: "Group", moves: "steps", cards: [card("x")] });

const show = (props: Partial<CardFlowProps> = {}) =>
  render(<CardFlow label="Flow" lanes={lanes()} {...props} />);
const menu = (name: string) => screen.getByRole("button", { name: `More for “Card ${name}”` });
const items = () => screen.getAllByRole("menuitem").map((item) => item.textContent);

/** An app that keeps one value and one order of cards. */
function App({ onSaved }: { readonly onSaved?: (who: string) => void }) {
  const [who, setWho] = useState("Petra");
  const [order, setOrder] = useState(["a", "b"]);
  const cards = order.map((id) =>
    id === "a"
      ? card(id, {
          sentence: [
            "Give ",
            {
              id: "who",
              label: "Who gets it?",
              text: who,
              edit: (close) => (
                <CardChoices
                  options={[
                    { id: "Petra", label: "Petra" },
                    { id: "Jonas", label: "Jonas" },
                  ]}
                  value={who}
                  onPick={(id) => {
                    setWho(id);
                    onSaved?.(id);
                    close();
                  }}
                />
              ),
            },
            " a task.",
          ],
        })
      : card(id),
  );
  return (
    <CardFlow
      label="Flow"
      lanes={[{ id: "then", title: "Then", cards }]}
      onMove={(from, to) => {
        const next = order.filter((_, index) => index !== from.index);
        next.splice(to.index, 0, order[from.index] ?? "");
        setOrder(next);
      }}
      onRemove={(place) => setOrder(order.filter((_, index) => index !== place.index))}
    />
  );
}

describe("CardFlow", () => {
  it("reads as sentences and says which values a card passes on", () => {
    show({ shownOutputs: 2 });
    const when = screen.getByRole("group", { name: "When" });
    expect(when.textContent).toContain("Passes on:TitleDate1 more");
    fireEvent.click(within(when).getByRole("button", { name: "1 more" }));
    expect(within(when).getByText("Days left")).toBeTruthy();
    expect(screen.getByText("Nothing")).toBeTruthy();
  });

  it("keeps a comma or full stop on the line of its value, and every word of the sentence", () => {
    const value = (id: string) => ({ id, label: id, text: id });
    const sentence = ["Set ", value("name"), ", ", "days", ": ", value("30"), "."];
    render(
      <CardFlow label="Flow" lanes={[{ id: "l", title: "L", cards: [card("a", { sentence })] }]} />,
    );
    const text = document.querySelector(".ba-flow__sentence");
    expect(text?.textContent).toBe("Set name, days: 30.");
    const bound = [...document.querySelectorAll(".ba-flow__bound")].map((x) => x.textContent);
    expect(bound).toEqual(["name,", "30."]);
  });

  it("puts its titles below the heading above the flow", () => {
    show({ headingLevel: 2 });
    expect(screen.getByRole("heading", { level: 2, name: "Then" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3, name: "Group" })).toBeTruthy();
  });

  it("opens the choice at the value, takes the new one and gives the focus back", async () => {
    render(<App />);
    const value = screen.getByRole("button", { name: "Petra" });
    fireEvent.click(value);
    const choice = screen.getByRole("dialog", { name: "Who gets it?" });
    expect(document.activeElement).toBe(within(choice).getByRole("button", { name: "Petra" }));
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowDown" });
    fireEvent.click(document.activeElement as Element);
    expect(screen.queryByRole("dialog")).toBeNull();
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Jonas" })),
    );
  });

  it("closes the choice with Esc, with a press outside and with the value itself", () => {
    const outer = vi.fn();
    render(
      // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- stands for a form around the flow
      <div onKeyDown={outer}>
        <App />
      </div>,
    );
    const value = screen.getByRole("button", { name: "Petra" });
    fireEvent.click(value);
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(value);
    expect(outer).not.toHaveBeenCalled();

    fireEvent.click(value);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(value);
    fireEvent.pointerDown(value);
    fireEvent.click(value);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes the choice with Enter in a one-line field, without sending the form around it", () => {
    const edit = () => (
      <>
        <input aria-label="Text" />
        <textarea aria-label="Long text" />
      </>
    );
    const sentence = [{ id: "text", label: "Which text?", text: "Hello", edit }];
    show({ lanes: [{ id: "then", title: "Then", cards: [card("a", { sentence })] }] });
    const value = screen.getByRole("button", { name: "Hello" });
    fireEvent.click(value);
    expect(fireEvent.keyDown(screen.getByLabelText("Long text"), { key: "Enter" })).toBe(true);
    expect(fireEvent.keyDown(screen.getByLabelText("Text"), { key: "Enter" })).toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(value);
  });

  it("offers in the menu only what is possible for the card", () => {
    const all = {
      onMove: vi.fn(),
      onDuplicate: vi.fn(),
      onRemove: vi.fn(),
      onTestFrom: vi.fn(),
    };
    show({ ...all, testable: (c) => c.id !== "b" });
    fireEvent.click(menu("w"));
    expect(items()).toEqual(["Test from here"]);
    fireEvent.click(menu("b"));
    expect(items()).toEqual([
      "Move up",
      "Move down",
      "Move to “Group”",
      "Move to “Else”",
      "Duplicate",
      "Delete",
    ]);
    // A group does not go into a group, and it is the last one.
    fireEvent.click(menu("g"));
    expect(items()).toEqual(["Move up", "Move to “Else”", "Duplicate", "Test from here", "Delete"]);
  });

  it("moves with the keyboard: focus follows the card, a screen reader hears where it is", () => {
    render(<App />);
    fireEvent.click(menu("a"));
    fireEvent.keyDown(document.activeElement as Element, { key: "End" });
    expect(document.activeElement?.textContent).toBe("Delete");
    fireEvent.keyDown(document.activeElement as Element, { key: "Home" });
    fireEvent.click(document.activeElement as Element);
    expect(
      [...document.querySelectorAll("[data-card]")].map((c) => c.getAttribute("data-card")),
    ).toEqual(["b", "a"]);
    expect(document.activeElement).toBe(menu("a"));
    expect(screen.getByRole("status").textContent).toBe("Card a moved: Then, position 2 of 2");
  });

  it("puts the focus on the next card after deleting one", () => {
    render(<App />);
    fireEvent.click(menu("a"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    expect(document.activeElement).toBe(menu("b"));
  });

  it("moves a card to the end of another lane", () => {
    const onMove = vi.fn<(from: CardPlace, to: CardPlace) => void>();
    show({ onMove });
    fireEvent.click(menu("a"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Move to “Group”" }));
    expect(onMove).toHaveBeenCalledWith({ lane: "then", index: 0 }, { lane: "in", index: 1 });
  });

  it("drags a card by its symbol into another lane; Esc leaves it where it is", () => {
    const onMove = vi.fn<(from: CardPlace, to: CardPlace) => void>();
    show({ onMove });
    const grip = document.querySelector("[data-card=a] .ba-flow__icon") as HTMLElement;
    const empty = screen.getByText("Nothing");
    document.elementFromPoint = () => empty;
    const drag = () => {
      fireEvent.pointerDown(grip, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
      fireEvent.pointerMove(window, { pointerId: 1, clientX: 0, clientY: 40 });
    };
    drag();
    expect(empty.getAttribute("data-drop")).toBe("before");
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.pointerUp(window, { pointerId: 1 });
    expect(onMove).not.toHaveBeenCalled();
    drag();
    fireEvent.pointerUp(window, { pointerId: 1 });
    expect(onMove).toHaveBeenCalledWith({ lane: "then", index: 0 }, { lane: "else", index: 0 });
  });

  it("shows a fixed value as text and nothing to change without callbacks", () => {
    show({
      lanes: [
        {
          id: "then",
          title: "Then",
          add: "Add",
          cards: [card("a", { sentence: ["Set ", { id: "f", label: "Field", text: "Status" }] })],
        },
      ],
    });
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Status").tagName).toBe("STRONG");
  });
});

describe("mayMove", () => {
  const all = lanes();
  it("needs the same word, room, and no group in a group", () => {
    expect(mayMove(all, card("a"), "then", "else")).toBe(true);
    expect(mayMove(all, card("a"), "then", "when")).toBe(false);
    expect(mayMove(all, card("g", { lane: group() }), "then", "in")).toBe(false);
    expect(
      mayMove(
        all.map((lane) => ({ ...lane, full: true })),
        card("a"),
        "then",
        "else",
      ),
    ).toBe(false);
    expect(mayMove(all, card("w", { own: false }), "when", "when")).toBe(false);
  });
});

it("finds the position between the cards by their middle", () => {
  const boxes = [
    { top: 0, height: 40 },
    { top: 50, height: 40 },
  ];
  expect([10, 30, 60, 80].map((y) => dropIndex(boxes, y))).toEqual([0, 1, 1, 2]);
});

it("CardCatalog: searches in the large window and picks a card", () => {
  const onPick = vi.fn();
  render(
    <CardCatalog
      title="Add a card"
      groups={[{ title: "Often", items: [{ id: "task", label: "Give a task" }] }]}
      onPick={onPick}
      onClose={vi.fn()}
    />,
  );
  const search = screen.getByRole("combobox");
  fireEvent.change(search, { target: { value: "task" } });
  fireEvent.keyDown(search, { key: "Enter" });
  expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "task" }));
});

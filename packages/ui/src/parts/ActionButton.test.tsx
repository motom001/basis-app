// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ACTION_BUTTON_TEXTS_DE,
  ActionButton,
  ActionResult,
  ResultBlock,
  buttonLook,
  isActionOutcome,
} from "./ActionButton.js";

afterEach(cleanup);

/** A promise the test settles itself. */
function later<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const button = (name: string) => screen.getByRole("button", { name });

describe("ActionButton", () => {
  it("looks like Button and passes attributes and the ref on", () => {
    const ref = createRef<HTMLButtonElement>();
    render(
      <ActionButton kind="primary" small className="mine" data-anchor="x" ref={ref}>
        Save
      </ActionButton>,
    );
    const save = button("Save");
    expect(save.className).toBe("ba-button ba-button--primary ba-button--small ba-action mine");
    expect(save.getAttribute("type")).toBe("button");
    expect(save.dataset.button).toBe("primary");
    expect(save.dataset.anchor).toBe("x");
    expect(ref.current).toBe(save);
    // Nothing to report: no empty status in the page.
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("runs a promise: busy, no second click, name and focus stay, then the outcome", async () => {
    const job = later<unknown>();
    const click = vi.fn(() => job.promise);
    render(<ActionButton onClick={click}>Check</ActionButton>);
    button("Check").focus();
    fireEvent.click(button("Check"));
    expect(button("Check").getAttribute("aria-busy")).toBe("true");
    expect(button("Check").getAttribute("aria-disabled")).toBe("true");
    expect(button("Check").hasAttribute("disabled")).toBe(false);
    expect(button("Check").textContent).toContain("Running …");
    fireEvent.click(button("Check"));
    expect(click).toHaveBeenCalledOnce();
    await act(async () => job.resolve({ tone: "good", text: "All fine" }));
    expect(button("Check").getAttribute("aria-busy")).toBeNull();
    expect(document.activeElement).toBe(button("Check"));
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("All fine");
    expect(status.dataset.result).toBe("good");
    expect(button("Check").getAttribute("aria-describedby")).toBe(status.id);
  });

  it("shows an error at the button, with a text of its own where there is none", async () => {
    render(
      <>
        <ActionButton onClick={() => Promise.reject(new Error("No network"))}>One</ActionButton>
        <ActionButton texts={ACTION_BUTTON_TEXTS_DE} onClick={() => Promise.reject(new Error(""))}>
          Two
        </ActionButton>
      </>,
    );
    await act(async () => {
      fireEvent.click(button("One"));
      fireEvent.click(button("Two"));
    });
    const [one, two] = screen.getAllByRole("status");
    expect(one?.textContent).toBe("No network");
    expect(one?.dataset.result).toBe("bad");
    expect(two?.textContent).toBe(ACTION_BUTTON_TEXTS_DE.error);
  });

  it("hides an outcome from outside on the next click and shows a new one", () => {
    const outcome = { tone: "info", text: "Looked up" } as const;
    const { rerender } = render(<ActionButton outcome={outcome} onClick={() => {}} />);
    expect(screen.getByRole("status").textContent).toBe("Looked up");
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByRole("status").textContent).toBe("");
    rerender(<ActionButton outcome={{ tone: "warn", text: "Again" }} onClick={() => {}} />);
    expect(screen.getByRole("status").textContent).toBe("Again");
  });

  it("is pale without an explanation when there is nothing to do", () => {
    render(<ActionButton locked>Save</ActionButton>);
    expect(button("Save").hasAttribute("disabled")).toBe(true);
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("locked for a reason: reachable, says why, never acts or sends the form", () => {
    const click = vi.fn();
    const send = vi.fn((event: React.FormEvent) => event.preventDefault());
    render(
      <form onSubmit={send}>
        <ActionButton
          type="submit"
          onClick={click}
          locked={{
            reason: "Two contracts refer to this folder.",
            entries: ["Power", "Water"],
            more: 3,
            instead: <button type="button">Delete with contracts</button>,
          }}
        >
          Delete
        </ActionButton>
      </form>,
    );
    const locked = button("Delete");
    expect(locked.getAttribute("type")).toBe("submit");
    expect(locked.hasAttribute("disabled")).toBe(false);
    expect(locked.getAttribute("aria-disabled")).toBe("true");
    const reason = document.getElementById(locked.getAttribute("aria-describedby") ?? "");
    expect(reason?.textContent).toBe("Two contracts refer to this folder.");
    expect(screen.queryByRole("region")).toBeNull();

    fireEvent.click(locked);
    const region = screen.getByRole("region", { name: "Why locked? Delete" });
    expect(locked.getAttribute("aria-controls")).toBe(region.id);
    expect(region.textContent).toContain("Not possible right now: Two contracts");
    expect(region.textContent).toContain("and 3 more");
    expect(button("Delete with contracts")).toBeTruthy();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("region")).toBeNull();
    expect(document.activeElement).toBe(locked);

    fireEvent.click(button("Why locked? Delete"));
    expect(screen.getByRole("region")).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("region")).toBeNull();
    expect(click).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("false, an empty text and null do not lock", () => {
    for (const locked of [false, "", null]) {
      render(<ActionButton locked={locked}>Go</ActionButton>);
      expect(button("Go").getAttribute("aria-disabled")).toBeNull();
      cleanup();
    }
  });

  it("asks first and hands the answer on; no means nothing happens", async () => {
    const click = vi.fn();
    const confirm = vi.fn<() => Promise<{ why: string } | null>>();
    confirm.mockResolvedValueOnce(null).mockResolvedValueOnce({ why: "old" });
    render(
      <ActionButton kind="danger" type="submit" confirm={confirm} onClick={click}>
        Delete
      </ActionButton>,
    );
    expect(button("Delete").getAttribute("aria-haspopup")).toBe("dialog");
    // Stays a submit button, or Enter in the only field would send the form without asking.
    expect(button("Delete").getAttribute("type")).toBe("submit");
    await act(async () => fireEvent.click(button("Delete")));
    expect(click).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(button("Delete")));
    expect(click).toHaveBeenCalledOnce();
    expect(click.mock.calls[0]?.[1]).toEqual({ why: "old" });
  });

  it("with a question the click never sends the form", async () => {
    const send = vi.fn((event: React.FormEvent) => event.preventDefault());
    const confirm = vi.fn(() => Promise.resolve(true as const));
    render(
      <form onSubmit={send}>
        <ActionButton type="submit" confirm={confirm} onClick={() => {}}>
          Delete
        </ActionButton>
      </form>,
    );
    await act(async () => fireEvent.click(button("Delete")));
    expect(confirm).toHaveBeenCalledOnce();
    expect(send).not.toHaveBeenCalled();
  });

  it("shows errors and outcomes without a promise, and a question that fails", async () => {
    const fail = (): never => {
      throw new Error("Broken");
    };
    render(
      <>
        <ActionButton onClick={fail}>One</ActionButton>
        <ActionButton onClick={() => ({ tone: "good", text: "Done" })}>Two</ActionButton>
        <ActionButton confirm={() => Promise.reject(new Error("No dialog"))} onClick={fail}>
          Three
        </ActionButton>
      </>,
    );
    for (const name of ["One", "Two", "Three"])
      await act(async () => fireEvent.click(button(name)));
    expect(screen.getAllByRole("status").map((status) => status.textContent)).toEqual([
      "Broken",
      "Done",
      "No dialog",
    ]);
  });

  it("keeps the focus when a lock comes or goes, and never takes it from elsewhere", () => {
    const view = (locked: string) => (
      <>
        <input aria-label="Name" />
        <ActionButton locked={locked}>Save</ActionButton>
      </>
    );
    const { rerender } = render(view(""));
    button("Save").focus();
    rerender(view("Nothing has changed."));
    expect(document.activeElement).toBe(button("Save"));
    button("Why locked? Save").focus();
    rerender(view(""));
    expect(document.activeElement).toBe(button("Save"));
    screen.getByLabelText("Name").focus();
    rerender(view("Nothing has changed."));
    expect(document.activeElement).toBe(screen.getByLabelText("Name"));
  });

  it("an open explanation does not come back with the next lock", () => {
    const { rerender } = render(<ActionButton locked="No name">Save</ActionButton>);
    fireEvent.click(button("Save"));
    expect(screen.getByRole("region")).toBeTruthy();
    rerender(<ActionButton>Save</ActionButton>);
    rerender(<ActionButton locked="No name">Save</ActionButton>);
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("a click while busy from outside does nothing", () => {
    const click = vi.fn();
    render(
      <ActionButton busy busyText="Saving …" onClick={click}>
        Save
      </ActionButton>,
    );
    fireEvent.click(button("Save"));
    expect(click).not.toHaveBeenCalled();
    expect(button("Save").textContent).toContain("Saving …");
  });

  it("with only an icon it has a name and a tooltip", () => {
    render(<ActionButton iconOnly="Reload">↻</ActionButton>);
    expect(button("Reload").title).toBe("Reload");
  });
});

describe("buttonLook, ActionResult, ResultBlock", () => {
  it("gives links the look of a button or of a link", () => {
    expect(buttonLook()).toEqual({
      className: "ba-button ba-button--secondary ba-action",
      "data-button": "secondary",
    });
    expect(buttonLook({ kind: "link", small: true, className: "x" }).className).toBe(
      "ba-plain ba-plain--link ba-plain--small ba-action x",
    );
  });

  it("knows an outcome from anything else", () => {
    expect(isActionOutcome({ tone: "good", text: "Done" })).toBe(true);
    for (const other of [true, null, undefined, "good", { tone: "great", text: "x" }])
      expect(isActionOutcome(other)).toBe(false);
  });

  it("scrolls a new result into view, never what stood there already", () => {
    const scroll = vi.fn();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      top: 5000,
      bottom: 5100,
    } as DOMRect);
    HTMLElement.prototype.scrollIntoView = scroll;
    const { rerender } = render(<ActionResult outcome={{ tone: "good", text: "One" }} />);
    rerender(<ActionResult outcome={{ tone: "good", text: "One" }} />);
    expect(scroll).not.toHaveBeenCalled();
    rerender(<ActionResult outcome={{ tone: "good", text: "Two" }} />);
    expect(scroll).toHaveBeenCalledOnce();
    cleanup();
    render(<ResultBlock cause={null} />).rerender(<ResultBlock cause="new">List</ResultBlock>);
    expect(scroll).toHaveBeenCalledTimes(2);
    vi.restoreAllMocks();
  });
});

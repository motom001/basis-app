import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  discardStep,
  SAVE_BAR_TEXTS_DE,
  SAVE_BAR_TEXTS_EN,
  SaveBar,
  sameState,
  useDraft,
  type Ask,
} from "./SaveBar.js";

afterEach(cleanup);

/** The state of the form, not the outcome of a button. */
const status = () => document.querySelector(".ba-savebar__status")?.textContent;

function Form({ isNew = false, ask, close }: { isNew?: boolean; ask?: Ask; close?: () => void }) {
  const saved = { name: "Invoices" };
  const [current, setCurrent] = useState(saved);
  const draft = useDraft(saved, current, {
    isNew,
    reset: () => {
      setCurrent(saved);
    },
    ...(close ? { close } : {}),
    ...(ask ? { ask } : {}),
  });
  return (
    <form onKeyDown={draft.onKeyDown}>
      <input
        aria-label="Name"
        value={current.name}
        onChange={(event) => {
          setCurrent({ name: event.currentTarget.value });
        }}
      />
      <SaveBar draft={draft} item="Number sequence" texts={SAVE_BAR_TEXTS_EN} />
    </form>
  );
}

describe("SaveBar", () => {
  it("names the item, and does nothing while nothing changed", () => {
    render(<Form />);
    expect(
      screen.getByRole("button", { name: "Save Number sequence" }).hasAttribute("disabled"),
    ).toBe(true);
    expect(screen.getByRole("button", { name: "Discard changes" }).hasAttribute("disabled")).toBe(
      true,
    );
    expect(status()).toBe("");
  });

  it("says there are unsaved changes and discards them without asking", () => {
    const ask = vi.fn(() => true);
    render(<Form ask={ask} />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Bills" } });
    expect(status()).toBe("Unsaved changes");
    fireEvent.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(ask).not.toHaveBeenCalled();
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Invoices");
  });

  it("asks on Esc before changes are lost, and keeps them on no", async () => {
    const ask = vi.fn(() => false);
    render(<Form ask={ask} />);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Bills" } });
    fireEvent.keyDown(screen.getByLabelText("Name"), { key: "Escape" });
    await Promise.resolve();
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ title: "Discard changes?" }));
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Bills");
  });

  it("closes a new draft through the discard button", async () => {
    const close = vi.fn();
    render(<Form isNew close={close} />);
    expect(screen.getByRole("button", { name: "Create Number sequence" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Discard draft" }));
    await Promise.resolve();
    expect(close).toHaveBeenCalled();
  });

  it("deletes after the question, from data, and says why it is locked", async () => {
    const draft = { isNew: false, changed: false, discard: async () => {}, onKeyDown: () => {} };
    const gone = vi.fn<(answer?: string) => void>();
    const remove = {
      label: "Delete area",
      icon: <i />,
      confirm: () => Promise.resolve("old"),
      onClick: gone,
    };
    const bar = (locked?: string) => (
      <SaveBar draft={draft} remove={{ ...remove, locked }} className="mine" anchor="area.save" />
    );
    const { container, rerender } = render(bar());
    expect(container.firstElementChild?.className).toBe("ba-savebar mine");
    expect(container.firstElementChild?.getAttribute("data-anchor")).toBe("area.save");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Delete area" })));
    expect(gone).toHaveBeenCalledWith("old");
    rerender(bar("Two rooms use it."));
    expect(screen.getByRole("button", { name: "Why locked? Delete area" })).toBeTruthy();
    // An element of your own keeps its fixed place too.
    rerender(<SaveBar draft={draft} remove={<b>x</b>} />);
    expect(container.querySelector(".ba-savebar__remove")?.textContent).toBe("x");
  });

  it("shows an error of saving at the button", async () => {
    const draft = { isNew: false, changed: true, discard: async () => {}, onKeyDown: () => {} };
    render(<SaveBar draft={draft} onSave={() => Promise.reject(new Error("Server is gone"))} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
    expect(screen.getByText("Server is gone")).toBeTruthy();
  });

  it("the browser asks before leaving, unless the app has a guard of its own", () => {
    function Changed({ leaveGuard }: { leaveGuard?: boolean }) {
      useDraft(
        { a: 1 },
        { a: 2 },
        { reset: () => {}, ...(leaveGuard === false && { leaveGuard }) },
      );
      return null;
    }
    // dispatchEvent returns false when the default was prevented, i.e. the browser asks.
    const leave = () => window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    const { unmount } = render(<Changed />);
    expect(leave()).toBe(false);
    unmount();
    render(<Changed leaveGuard={false} />);
    expect(leave()).toBe(true);
  });

  it("Esc in a dialog over the form leaves the draft alone", () => {
    const ask = vi.fn(() => true);
    function Over() {
      const draft = useDraft({ a: 1 }, { a: 2 }, { reset: () => {}, ask });
      return (
        <div onKeyDown={draft.onKeyDown}>
          <dialog open>
            <input aria-label="Inside" />
          </dialog>
          <input aria-label="Outside" />
        </div>
      );
    }
    render(<Over />);
    fireEvent.keyDown(screen.getByLabelText("Inside"), { key: "Escape" });
    expect(ask).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByLabelText("Outside"), { key: "Escape" });
    expect(ask).toHaveBeenCalledOnce();
  });

  it("leaves room for the corner button only when it reaches the window's right edge", () => {
    document.documentElement.style.setProperty("--ba-assistant-room", "76px");
    const width = document.documentElement.clientWidth || 1024;
    Object.defineProperty(document.documentElement, "clientWidth", {
      configurable: true,
      value: width,
    });
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect");
    try {
      rect.mockReturnValue({ right: width - 200 } as DOMRect);
      const { container, unmount } = render(<Form />);
      expect(container.querySelector(".ba-savebar--at-edge")).toBeNull();
      unmount();
      rect.mockReturnValue({ right: width - 10 } as DOMRect);
      const edge = render(<Form />);
      expect(edge.container.querySelector(".ba-savebar--at-edge")).not.toBeNull();
    } finally {
      rect.mockRestore();
      document.documentElement.style.removeProperty("--ba-assistant-room");
    }
  });

  it("has every text in German too", () => {
    expect(Object.keys(SAVE_BAR_TEXTS_DE).sort()).toEqual(Object.keys(SAVE_BAR_TEXTS_EN).sort());
    expect(SAVE_BAR_TEXTS_DE.saveItem).toContain("{item}");
  });
});

describe("discardStep and sameState", () => {
  it("only Esc asks, and only when something would be lost", () => {
    expect(discardStep({ isNew: false, changed: false }, "esc")).toEqual({
      step: "nothing",
      ask: false,
    });
    expect(discardStep({ isNew: false, changed: true }, "button")).toEqual({
      step: "reset",
      ask: false,
    });
    expect(discardStep({ isNew: true, changed: true }, "esc")).toEqual({
      step: "close",
      ask: true,
    });
  });

  it("ignores the order of keys", () => {
    expect(sameState({ a: 1, b: [1, { c: 2, d: 3 }] }, { b: [1, { d: 3, c: 2 }], a: 1 })).toBe(
      true,
    );
    expect(sameState({ a: 1 }, { a: 2 })).toBe(false);
  });
});

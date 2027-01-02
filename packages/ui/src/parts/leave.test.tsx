import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mayLeave } from "./leave.js";
import { SaveBar, SAVE_BAR_TEXTS_DE, useDraft, useLeaveGuard, type Ask } from "./SaveBar.js";

/** What the app's router does with a click. */
const opened = vi.fn();
const router = (event: MouseEvent) => {
  const link = (event.target as Element).closest("a");
  if (!link || event.defaultPrevented) return;
  event.preventDefault();
  opened(link.getAttribute("href"));
};

beforeEach(() => {
  window.history.replaceState(null, "", "/rooms/1");
  opened.mockClear();
  document.addEventListener("click", router);
});
afterEach(() => {
  cleanup();
  document.removeEventListener("click", router);
  Reflect.deleteProperty(window, "navigation");
});

function Page({ ask, changed = true }: { ask: Ask; changed?: boolean }) {
  const draft = useDraft(
    { name: "Hall" },
    { name: changed ? "Attic" : "Hall" },
    {
      reset: () => {},
      ask,
      texts: SAVE_BAR_TEXTS_DE,
    },
  );
  return (
    <>
      <a href="/rooms/2">Other</a>
      <a href="/rooms/1#top">Same</a>
      <a href="/rooms/3" target="_blank">
        New tab
      </a>
      <a href="/account" data-ba-keeps-page="">
        My account
      </a>
      <form>
        <SaveBar draft={draft} />
      </form>
    </>
  );
}

const click = (name: string, init?: MouseEventInit) =>
  act(async () => fireEvent.click(screen.getByText(name), init));

describe("leaving a page with unsaved changes", () => {
  it("asks on a link, and stays on no", async () => {
    const ask = vi.fn(() => false);
    render(<Page ask={ask} />);
    await click("Other");
    expect(ask).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Änderungen verwerfen?",
        text: "Du verlässt die Seite. Was du eingegeben hast, ist noch nicht gespeichert.",
      }),
    );
    expect(opened).not.toHaveBeenCalled();
  });

  it("goes on through the app's router on yes, without a second question", async () => {
    const ask = vi.fn(() => true);
    render(<Page ask={ask} />);
    await click("Other");
    expect(ask).toHaveBeenCalledOnce();
    expect(opened).toHaveBeenCalledExactlyOnceWith("/rooms/2");
    expect(window.dispatchEvent(new Event("beforeunload", { cancelable: true }))).toBe(true);
  });

  it("goes on when the list with the link closed while it asked", async () => {
    const found = document.body.appendChild(document.createElement("a"));
    found.href = "/rooms/4";
    found.textContent = "Found";
    render(
      <Page
        ask={() => {
          found.remove();
          return true;
        }}
      />,
    );
    await click("Found");
    expect(opened).toHaveBeenCalledExactlyOnceWith("/rooms/4");
  });

  it("does not ask when nothing is lost", async () => {
    const ask = vi.fn(() => false);
    const { rerender } = render(<Page ask={ask} />);
    await click("Same");
    await click("New tab");
    await click("My account");
    await click("Other", { ctrlKey: true });
    rerender(<Page ask={ask} changed={false} />);
    await click("Other");
    expect(ask).not.toHaveBeenCalled();
    expect(opened).toHaveBeenLastCalledWith("/rooms/2");
  });

  it("asks for a form inside a window that keeps the page", async () => {
    const ask = vi.fn(() => false);
    render(
      <dialog open data-ba-keeps-page="">
        <Page ask={ask} />
      </dialog>,
    );
    await click("Other");
    expect(ask).toHaveBeenCalledOnce();
  });

  it("a button asks with mayLeave()", async () => {
    await expect(mayLeave()).resolves.toBe(true);
    render(<Page ask={() => false} />);
    await expect(mayLeave()).resolves.toBe(false);
  });

  it("without a question of its own, useLeaveGuard leaves links alone", async () => {
    function Plain() {
      useLeaveGuard(true);
      return <a href="/rooms/2">Other</a>;
    }
    render(<Plain />);
    await click("Other");
    expect(opened).toHaveBeenCalledOnce();
  });
});

describe("the back button", () => {
  function browser() {
    const navigation = Object.assign(new EventTarget(), {
      traverseTo: vi.fn(() => ({ committed: Promise.resolve(), finished: Promise.resolve() })),
    });
    Object.defineProperty(window, "navigation", { configurable: true, value: navigation });
    /** False when the step was held up. */
    const back = (path: string) =>
      navigation.dispatchEvent(
        Object.assign(new Event("navigate", { cancelable: true }), {
          navigationType: "traverse",
          destination: { url: new URL(path, location.href).href, key: "k1", sameDocument: true },
        }),
      );
    return { navigation, back };
  }

  it("asks, and goes back on yes", async () => {
    const { navigation, back } = browser();
    let answer = false;
    render(<Page ask={() => answer} />);
    await act(async () => expect(back("/rooms")).toBe(false));
    expect(navigation.traverseTo).not.toHaveBeenCalled();
    answer = true;
    await act(async () => expect(back("/rooms")).toBe(false));
    expect(navigation.traverseTo).toHaveBeenCalledExactlyOnceWith("k1");
    expect(back("/rooms")).toBe(true);
  });

  it("closes a window over the form without asking", () => {
    const { back } = browser();
    const ask = vi.fn(() => false);
    render(
      <>
        <Page ask={ask} />
        <dialog open />
      </>,
    );
    expect(back("/rooms")).toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });
});

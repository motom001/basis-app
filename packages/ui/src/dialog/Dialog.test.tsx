import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "../parts/Button.js";
import { DIALOG_TEXTS_DE, Dialog, DialogStep, DialogSteps, wrapFocus } from "./Dialog.js";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

function Opener({ onClose = () => {} }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Update all
      </button>
      {open && (
        <Dialog
          title="Update 14 packages"
          intro="Ablago does it in one go."
          texts={DIALOG_TEXTS_DE}
          onClose={() => {
            onClose();
            setOpen(false);
          }}
          hint="Without your consent Divider stays on 1.2.1."
          actions={
            <>
              <Button onClick={() => setOpen(false)}>Cancel</Button>
              <Button kind="primary">Update 13</Button>
            </>
          }
        >
          <label>
            <input type="checkbox" /> I allow it
          </label>
        </Dialog>
      )}
    </>
  );
}

describe("Dialog", () => {
  it("is a dialog named by its title and described by its intro", () => {
    render(<Opener />);
    fireEvent.click(screen.getByRole("button", { name: "Update all" }));
    const dialog = screen.getByRole("dialog", { name: "Update 14 packages" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-describedby")).toBeTruthy();
    expect(screen.getByText("Ablago does it in one go.").id).toBe(
      dialog.getAttribute("aria-describedby"),
    );
  });

  it("puts the focus on the first control of the body and gives it back on closing", async () => {
    render(<Opener />);
    const opener = screen.getByRole("button", { name: "Update all" });
    opener.focus();
    fireEvent.click(opener);
    expect(document.activeElement).toBe(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Schließen" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await new Promise((r) => setTimeout(r, 0));
    expect(document.activeElement).toBe(opener);
  });

  it("closes with Esc and with the X", () => {
    const close = vi.fn();
    render(<Opener onClose={close} />);
    fireEvent.click(screen.getByRole("button", { name: "Update all" }));
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    expect(close).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Update all" }));
    fireEvent.click(screen.getByRole("button", { name: "Schließen" }));
    expect(close).toHaveBeenCalledTimes(2);
  });

  it("has no X and ignores Esc without onClose", () => {
    render(
      <Dialog title="Updating" history={false}>
        runs
      </Dialog>,
    );
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    const cancel = new Event("cancel", { cancelable: true });
    fireEvent(screen.getByRole("dialog"), cancel);
    expect(cancel.defaultPrevented).toBe(true);
  });

  it("shows the hint above the buttons, the main action last", () => {
    render(<Opener />);
    fireEvent.click(screen.getByRole("button", { name: "Update all" }));
    const foot = screen.getByRole("dialog").querySelector(".ba-dialog__foot")!;
    expect(foot.firstElementChild?.textContent).toContain("Without your consent");
    const buttons = foot.querySelectorAll("button");
    expect(buttons[buttons.length - 1]?.textContent).toBe("Update 13");
  });

  it("closes with the back button and takes its history entry away on closing", async () => {
    const close = vi.fn();
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    render(<Opener onClose={close} />);
    const length = window.history.length;
    fireEvent.click(screen.getByRole("button", { name: "Update all" }));
    expect(window.history.length).toBe(length + 1);
    fireEvent(window, new PopStateEvent("popstate", { state: null }));
    expect(close).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    // the entry is gone already, so closing does not go back once more
    await new Promise((r) => setTimeout(r, 0));
    expect(back).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Update all" }));
    fireEvent.click(screen.getByRole("button", { name: "Schließen" }));
    await new Promise((r) => setTimeout(r, 0));
    expect(back).toHaveBeenCalledTimes(1);
    back.mockRestore();
  });

  it("keeps one history entry when mounted twice in strict mode", async () => {
    const length = window.history.length;
    render(
      <StrictMode>
        <Dialog title="Update all" onClose={() => {}}>
          x
        </Dialog>
      </StrictMode>,
    );
    await new Promise((r) => setTimeout(r, 0));
    expect(window.history.length).toBe(length + 1);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("carries its own address while open", () => {
    render(
      <Dialog title="Update all" address="#/packages/update-all" onClose={() => {}}>
        x
      </Dialog>,
    );
    expect(window.location.hash).toBe("#/packages/update-all");
  });

  it("is large when asked", () => {
    render(
      <Dialog title="My account" size="large" history={false}>
        x
      </Dialog>,
    );
    expect(screen.getByRole("dialog").className).toContain("ba-dialog--large");
  });
});

describe("wrapFocus", () => {
  const a = document.createElement("button");
  const b = document.createElement("button");
  it("goes from the last to the first and back", () => {
    expect(wrapFocus([a, b], b, false)).toBe(a);
    expect(wrapFocus([a, b], a, true)).toBe(b);
    expect(wrapFocus([a, b], a, false)).toBeNull();
    expect(wrapFocus([], a, false)).toBeNull();
  });
});

describe("DialogSteps", () => {
  it("lists steps with their state for screen readers", () => {
    render(
      <DialogSteps label="Steps">
        <DialogStep state="done" title="13 packages run without asking" stateLabel="done" />
        <DialogStep state="ask" nr={1} title="Divider needs your consent">
          New rights
        </DialogStep>
      </DialogSteps>,
    );
    const items = screen.getAllByRole("listitem");
    expect(items.map((i) => i.dataset.state)).toEqual(["done", "ask"]);
    expect(items[0]?.textContent).toContain("(done)");
    expect(items[1]?.textContent).toContain("1");
  });
});

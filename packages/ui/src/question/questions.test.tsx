// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ask, askReason, tell } from "./ask.js";
import { Questions } from "./Questions.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
/** Starts it inside act, without waiting for the answer. */
async function start<T>(run: () => Promise<T>): Promise<{ answer: Promise<T> }> {
  let answer!: Promise<T>;
  await act(async () => {
    answer = run();
  });
  return { answer };
}

describe("ask", () => {
  beforeEach(() => {
    render(<Questions />);
  });

  it("starts on the safe button when something is lost, else on the way on", async () => {
    const lost = await start(() => ask({ title: "Delete room?", yes: "Delete", danger: true }));
    expect(screen.getByRole("alertdialog", { name: "Delete room?" })).toBeTruthy();
    expect(document.activeElement?.textContent).toBe("Cancel");
    press("Delete");
    expect(await lost.answer).toBe(true);
    const calm = await start(() => ask({ title: "Restart?", yes: "Restart", no: "Later" }));
    expect(document.activeElement?.textContent).toBe("Restart");
    press("Later");
    expect(await calm.answer).toBe(false);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("asks one after the other, and Esc means no", async () => {
    const first = await start(() => ask({ title: "One?", yes: "Yes" }));
    const second = await start(() => ask({ title: "Two?", yes: "Yes" }));
    fireEvent(screen.getByRole("alertdialog", { name: "One?" }), new Event("cancel"));
    expect(await first.answer).toBe(false);
    screen.getByRole("alertdialog", { name: "Two?" });
    press("Yes");
    expect(await second.answer).toBe(true);
  });

  it("wants the word typed before it goes on", async () => {
    const { answer } = await start(() =>
      ask({ title: "Delete all?", yes: "Delete", typeToConfirm: "House" }),
    );
    const yes = screen.getByRole<HTMLButtonElement>("button", { name: "Delete" });
    const word = screen.getByLabelText("To confirm, type “House”");
    expect(document.activeElement).toBe(word);
    expect(yes.disabled).toBe(true);
    fireEvent.change(word, { target: { value: " house " } });
    fireEvent.click(yes);
    expect(await answer).toBe(true);
  });

  it("offers a milder way, which counts as no and stays open when it fails", async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error("Busy.")).mockResolvedValueOnce(undefined);
    const { answer } = await start(() =>
      ask({ title: "Delete?", yes: "Delete", instead: { label: "Switch off", run } }),
    );
    await act(async () => press("Switch off"));
    expect(screen.getByRole("alertdialog").textContent).toContain("Busy.");
    await act(async () => press("Switch off"));
    expect(await answer).toBe(false);
  });

  it("asks for a reason", async () => {
    const question = {
      title: "Delete?",
      yes: "Delete",
      reasons: [
        { id: "old", label: "Not needed any more" },
        { id: "wrong", label: "Created by mistake" },
      ],
    };
    const { answer } = await start(() => askReason(question));
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "wrong" } });
    fireEvent.change(screen.getByLabelText("Note (optional)"), { target: { value: " twice " } });
    press("Delete");
    expect(await answer).toEqual({ id: "wrong", note: "twice" });
    const no = await start(() => askReason(question));
    press("Cancel");
    expect(await no.answer).toBeNull();
  });

  it("tells something with one button", async () => {
    const { answer } = await start(() => tell({ title: "Saved", text: "All good." }));
    expect(screen.getAllByRole("button")).toHaveLength(1);
    press("Got it");
    await answer;
  });

  it("counts as no when the window goes away", async () => {
    const { answer } = await start(() => ask({ title: "Sure?", yes: "Yes" }));
    cleanup();
    expect(await answer).toBe(false);
  });
});

describe("without <Questions />", () => {
  it("the browser asks and tells", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    expect(await ask({ title: "Sure?", text: "Gone for good.", yes: "Yes" })).toBe(false);
    expect(confirm).toHaveBeenCalledWith("Sure?\n\nGone for good.");
    const prompt = vi.fn(() => "HOUSE");
    vi.stubGlobal("prompt", prompt);
    expect(await ask({ title: "Sure?", yes: "Yes", typeToConfirm: "House" })).toBe(true);
    const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
    await tell({ title: "Saved" });
    expect(alert).toHaveBeenCalledWith("Saved");
    vi.unstubAllGlobals();
  });
});

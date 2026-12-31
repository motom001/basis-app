// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Questions } from "../question/Questions.js";
import { DeletedEntries } from "./DeletedEntries.js";
import { httpVersions, type VersionEntry, type VersionsSource } from "./source.js";
import { Versions } from "./Versions.js";

afterEach(cleanup);

const entry = (number: number, over: Partial<VersionEntry> = {}): VersionEntry => ({
  number,
  name: "Hall",
  who: "Lea Muster",
  startedAt: 0,
  endedAt: number * 3_600_000,
  changes: [`Change ${String(number)}`],
  deleted: null,
  current: false,
  ...over,
});
const three = { versions: [entry(3, { current: true }), entry(2), entry(1)], state: "3@1" };

const source = (over: Partial<VersionsSource> = {}): VersionsSource => ({
  list: vi.fn(async () => three),
  compare: vi.fn(async () => ["Name: “A” → “B”"]),
  preview: vi.fn(async () => ({
    changes: ["Heated: yes → no"],
    warnings: ["Cold!"],
    state: "3@1",
  })),
  restore: vi.fn(async () => ({ versions: [entry(4, { current: true })], state: "4@1" })),
  ...over,
});

async function show(from: VersionsSource) {
  const onRestored = vi.fn();
  render(
    <>
      <Versions source={from} onRestored={onRestored} locale="en" />
      <Questions />
    </>,
  );
  await screen.findAllByRole("listitem");
  return onRestored;
}
const open = (number: number) => {
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`Change ${String(number)}`) }));
};
const press = async (name: string) => {
  fireEvent.click(await screen.findByRole("button", { name }));
};

describe("Versions", () => {
  it("compares two, the older first", async () => {
    const from = source();
    await show(from);
    open(3);
    expect(screen.queryByRole("button", { name: "Restore this version" })).toBeNull();
    await press("Compare");
    expect(screen.getByText("Choose a second version to compare with.")).toBeTruthy();
    open(1);
    await press("Compare");
    expect(await screen.findByText("From version 1 to version 3")).toBeTruthy();
    expect(from.compare).toHaveBeenCalledWith(1, 3);
    await press("Close");
    expect(screen.queryByText("From version 1 to version 3")).toBeNull();
  });

  it("says what will change, asks what the app wants to know, and restores", async () => {
    const restore = vi
      .fn<VersionsSource["restore"]>()
      .mockResolvedValueOnce({ question: "Switch it off?" })
      .mockResolvedValueOnce({ versions: [entry(4, { current: true })], state: "4@1" });
    const onRestored = await show(source({ restore }));
    open(2);
    await press("Restore this version");
    const dialog = await screen.findByRole("alertdialog").catch(() => screen.findByRole("dialog"));
    expect(dialog.textContent).toContain("Heated: yes → no");
    expect(dialog.textContent).toContain("Cold!");
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore" }));
    await screen.findByText("Switch it off?");
    await press("Restore");
    await screen.findByText("Version 2 is restored.");
    expect(restore.mock.calls).toEqual([
      [2, { state: "3@1", confirmed: false }],
      [2, { state: "3@1", confirmed: true }],
    ]);
    expect(onRestored).toHaveBeenCalledTimes(1);
  });

  it("shows why it did not work, and loads the list again", async () => {
    const from = source({
      restore: async () => {
        throw new Error("Somebody has changed it.");
      },
    });
    const onRestored = await show(from);
    open(1);
    await press("Restore this version");
    await press("Restore");
    expect((await screen.findByRole("alert")).textContent).toBe("Somebody has changed it.");
    await waitFor(() => {
      expect(from.list).toHaveBeenCalledTimes(2);
    });
    expect(onRestored).not.toHaveBeenCalled();
  });

  it("does not offer to restore what is deleted", async () => {
    const deleted = entry(2, { deleted: { at: 0, who: "Alex" } });
    await show(source({ list: async () => ({ versions: [deleted], state: "2@1" }) }));
    open(2);
    expect(screen.getByText(/by Alex/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Restore|Compare/ })).toBeNull();
  });
});

describe("httpVersions", () => {
  it("speaks with the routes of the server", async () => {
    const answers = [
      Response.json({ versions: [], state: null }),
      Response.json({ question: "Sure?" }, { status: 409 }),
      Response.json({ error: "Not allowed" }, { status: 403 }),
    ];
    const load = vi.fn(async (_path: string, _init?: RequestInit) => {
      const next = answers.shift();
      if (!next) throw new Error("no answer");
      return next;
    });
    const from = httpVersions("room", "a/b", { load, language: "de" });
    await from.list();
    expect(await from.restore(2, { state: "1", confirmed: false })).toEqual({ question: "Sure?" });
    await expect(from.compare(1, 2)).rejects.toThrow("Not allowed");
    expect(load.mock.calls.map(([path]) => path)).toEqual([
      "/api/versions/room/a%2Fb",
      "/api/versions/room/a%2Fb/2/restore",
      "/api/versions/room/a%2Fb/compare?from=1&to=2",
    ]);
  });
});

describe("DeletedEntries", () => {
  it("stands there only when something was deleted", () => {
    const { container, rerender } = render(<DeletedEntries entries={[]} />);
    expect(container.textContent).toBe("");
    rerender(<DeletedEntries entries={[{ item: "a", name: "Hall", at: 0, who: "Lea" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Deleted entries (1)" }));
    expect(screen.getByRole("listitem").textContent).toMatch(/^Hall deleted on .* by Lea$/);
  });
});

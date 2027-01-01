import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { INFO_TILE_TEXTS_DE, InfoTile } from "../lists/InfoTile.js";
import { ReloadButton } from "./ReloadButton.js";

afterEach(cleanup);

/** Loads until `finish` is called. */
function slow() {
  let finish = () => {};
  const load = vi.fn(() => new Promise<void>((done) => (finish = done)));
  return { load, finish: () => act(async () => finish()) };
}
const arrow = () => document.querySelector(".ba-reload__arrow") as HTMLElement;
/** jsdom has no AnimationEvent, so React listens for the old name there. */
const roundEnds = () =>
  fireEvent(arrow(), new Event("webkitAnimationIteration", { bubbles: true }));

describe("ReloadButton", () => {
  it("turns while it loads, takes no second click and ends its round", async () => {
    const { load, finish } = slow();
    render(<ReloadButton onReload={load} />);
    const button = screen.getByRole("button", { name: "Reload" });
    expect(arrow().dataset.turning).toBeUndefined();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(load).toHaveBeenCalledTimes(1);
    expect(button.getAttribute("aria-busy")).toBe("true");
    roundEnds();
    expect(arrow().dataset.turning).toBe("true");
    await finish();
    expect(button.getAttribute("aria-busy")).toBeNull();
    // The round is not complete yet.
    expect(arrow().dataset.turning).toBe("true");
    roundEnds();
    expect(arrow().dataset.turning).toBeUndefined();
  });

  it("has a name as a bare arrow too", () => {
    render(<ReloadButton short onReload={() => {}} />);
    const button = screen.getByRole("button", { name: "Reload" });
    expect(button.textContent).toBe("");
    expect(button.title).toBe("Reload");
  });

  it("says what went wrong, and forgets it with the next try", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("The sensor does not answer."));
    render(<ReloadButton onReload={load} />);
    await act(async () => fireEvent.click(screen.getByRole("button")));
    expect(screen.getByRole("alert").textContent).toBe("The sensor does not answer.");
    await act(async () => fireEvent.click(screen.getByRole("button")));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("InfoTile", () => {
  it("shows the information, its time and a button of its own beside the link", async () => {
    const load = vi.fn();
    render(
      <InfoTile
        title="Temperatur"
        value={1234}
        locale="de"
        asOf="2026-12-12T12:00:00Z"
        href="/rooms"
        onReload={load}
        texts={INFO_TILE_TEXTS_DE}
      />,
    );
    const link = screen.getByRole("link", { name: /Temperatur.*1\.234.*Stand: 12\.12\./u });
    const button = screen.getByRole("button", { name: "Neu laden: Temperatur" });
    expect(link.contains(button)).toBe(false);
    await act(async () => fireEvent.click(button));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("has no button when nothing can be fetched again", () => {
    render(<InfoTile title="Version" value="1.2.0" />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

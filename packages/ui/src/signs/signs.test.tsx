// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FavouriteStar } from "./FavouriteStar.js";
import { HelpSign } from "./HelpSign.js";
import { PackageChip } from "./PackageChip.js";
import { Person } from "./Person.js";

afterEach(cleanup);

describe("HelpSign", () => {
  it("says what it is about and that a new tab opens", () => {
    render(<HelpSign href="/manual/backup" about="Backup" />);
    const sign = screen.getByRole("link", { name: "Help: Backup (opens in a new tab)" });
    expect(sign.getAttribute("target")).toBe("_blank");
    cleanup();
    render(
      <HelpSign href="/manual/backup" about="Backup">
        More about backups
      </HelpSign>,
    );
    expect(screen.getByRole("link").textContent).toBe("More about backups (opens in a new tab)");
  });
});

describe("PackageChip", () => {
  it("names package and version, and is a link only with an address", () => {
    render(<PackageChip name="Vehicles" version="1.4.0" href="#p" />);
    screen.getByRole("link", { name: "From the package Vehicles, version 1.4.0" });
    cleanup();
    render(<PackageChip name="Demo house" builtIn />);
    expect(screen.queryByRole("link")).toBeNull();
    screen.getByText("Comes with Demo house");
  });
});

describe("Person", () => {
  it("says in words who is deactivated, and no longer leads to who is deleted", () => {
    render(<Person name="Lena Muster" href="#lena" state="deactivated" away="away" />);
    expect(screen.getByRole("link").textContent).toBe("Lena Muster (deactivated)");
    expect(screen.queryByText("away")).toBeNull();
    cleanup();
    const { container, rerender } = render(<Person name="Lena" href="#lena" state="deleted" />);
    expect(container.textContent).toBe("Lena (deleted)");
    expect(screen.queryByRole("link")).toBeNull();
    rerender(<Person state="deleted" />);
    expect(container.textContent).toBe("Deleted person");
    rerender(<Person name="Lena" href="#lena" away="away until 4 January" />);
    expect(container.textContent).toBe("Lena away until 4 January");
  });
  it("keeps everything about a hidden person out of the page", () => {
    const { container } = render(
      <Person name="Lena" id="lena" picture="/lena.png" href="#lena" state="hidden" />,
    );
    expect(container.textContent).toBe("Hidden person");
    expect(container.innerHTML.toLowerCase()).not.toContain("lena");
  });
});

describe("FavouriteStar", () => {
  it("changes at once, saves once and goes back when saving fails", async () => {
    let fail = () => {};
    const save = vi.fn(
      () =>
        new Promise<void>((_, reject) => {
          fail = () => {
            reject(new Error("offline"));
          };
        }),
    );
    const row = vi.fn();
    render(
      // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a clickable row around the star
      <div onClick={row}>
        <FavouriteStar name="Bathroom" on={false} onChange={save} />
      </div>,
    );
    const star = screen.getByRole("button", { name: "Favourite: Bathroom" });
    fireEvent.click(star);
    fireEvent.click(star);
    expect(star.getAttribute("aria-pressed")).toBe("true");
    expect(save.mock.calls).toEqual([[true]]);
    expect(row).not.toHaveBeenCalled();
    await act(async () => {
      fail();
      await Promise.resolve();
    });
    expect(star.getAttribute("aria-pressed")).toBe("false");
  });
});

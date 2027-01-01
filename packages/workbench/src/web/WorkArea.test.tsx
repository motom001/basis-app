import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTexts } from "../texts/texts.js";
import { WorkArea } from "./WorkArea.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const base = { name: "Rooms", texts: createTexts("en"), home: "/rooms", page: <p>Kitchen</p> };
const phone = () =>
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));

describe("work area (#575)", () => {
  it("shows views, list and the chosen item side by side", () => {
    const { container } = render(<WorkArea {...base} views={<p>Floors</p>} list={<p>All</p>} />);
    for (const side of ["left", "middle", "right"])
      expect(container.querySelector(`.ba-col--${side}`), side).not.toBeNull();
    expect(screen.getByRole("region", { name: "Rooms" }).textContent).toBe("All");
  });

  it("has two columns without views: the list stands on the left", () => {
    const { container } = render(<WorkArea {...base} list={<p>All</p>} />);
    expect(container.querySelector(".ba-col--left")?.textContent).toContain("All");
    expect(container.querySelector(".ba-col--middle")).toBeNull();
  });

  it("goes one step at a time on a phone, with the way back", () => {
    phone();
    const { container, rerender } = render(<WorkArea {...base} list={<p>All</p>} />);
    expect(container.querySelector(".ba-work")?.getAttribute("data-step")).toBe("list");
    rerender(<WorkArea {...base} list={<p>All</p>} open="kitchen" />);
    expect(container.querySelector(".ba-work")?.getAttribute("data-step")).toBe("page");
    expect(screen.getByRole("link", { name: "‹ Rooms" }).getAttribute("href")).toBe("/rooms");
  });

  it("shows support at the bottom left, on a phone below the list", () => {
    const support = "https://sponsor.demo.invalid/";
    const all = { ...base, views: <p>Floors</p>, list: <p>All</p> };
    const where = (side: string) =>
      document.querySelector(`.ba-work__${side} a[href="${support}"]`) !== null;
    const { rerender } = render(<WorkArea {...all} />);
    expect(screen.queryByRole("link")).toBeNull();
    rerender(<WorkArea {...all} support={support} />);
    expect([where("views"), where("list")]).toEqual([true, false]);
    cleanup();
    render(<WorkArea {...base} list={<p>All</p>} support={support} />);
    expect(where("list")).toBe(true);
    cleanup();
    phone();
    render(<WorkArea {...all} support={support} />);
    expect([where("views"), where("list")]).toEqual([false, true]);
  });
});

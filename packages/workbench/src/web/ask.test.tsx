import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEMO_TEXTS, demoAreaList } from "../demo/demo.js";
import { parseLocation } from "../location.js";
import { createTexts } from "../texts/texts.js";
import { askFirst } from "./ask.js";
import { Workbench } from "./Workbench.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const question = "Zimmer löschen? Seine Geräte bleiben.";

describe("questions of the Workbench", () => {
  it("asks in the window of the Workbench, never in the browser's", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const browser = vi.fn(() => true);
    vi.stubGlobal("confirm", browser);
    const areas = demoAreaList();
    render(
      <Workbench
        areas={areas}
        texts={createTexts("de", DEMO_TEXTS)}
        location={parseLocation(areas, "/workbench/rooms")}
        frame={{
          managed: null,
          counts: {},
          loading: false,
          failed: false,
          reload: async () => {},
          setCount: () => {},
        }}
        content={() => null}
      />,
    );
    const press = async (name: string) => {
      let answer: Promise<boolean> | undefined;
      act(() => void (answer = askFirst(question, { yes: "Löschen", danger: true })));
      const box = screen.getByRole("alertdialog", { name: "Zimmer löschen?" });
      expect(box.textContent).toContain("Seine Geräte bleiben.");
      act(() => void fireEvent.click(screen.getByRole("button", { name })));
      return answer;
    };
    expect(await press("Löschen")).toBe(true);
    expect(await press("Abbrechen")).toBe(false);
    expect(browser).not.toHaveBeenCalled();
  });

  it("falls back to the browser with the whole question where no window stands", async () => {
    const browser = vi.fn(() => false);
    vi.stubGlobal("confirm", browser);
    expect(await askFirst(question, { yes: "Löschen" })).toBe(false);
    expect(browser).toHaveBeenCalledWith("Zimmer löschen?\n\nSeine Geräte bleiben.");
  });
});

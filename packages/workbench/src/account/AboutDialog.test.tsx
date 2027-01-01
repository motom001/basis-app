import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTexts } from "../texts/texts.js";
import { AboutDialog } from "./AboutDialog.js";

afterEach(cleanup);

describe("about the app", () => {
  it("shows version, licence, source and links in a window, and closes", () => {
    const onClose = vi.fn();
    render(
      <AboutDialog
        texts={createTexts("de")}
        app={{
          name: "Demo House",
          version: "0.42.0",
          text: "Ein ausgedachtes Haus.",
          licence: "Apache-2.0",
          source: "https://code.demo.invalid/house",
          manual: "https://demo.invalid/manual",
          notices: "/third-party-notices.txt",
          support: "https://sponsor.demo.invalid/",
          links: [{ label: "Forum", href: "https://demo.invalid/forum" }],
        }}
        onClose={onClose}
      />,
    );
    expect(screen.getByRole("dialog", { name: "Über Demo House" })).toBeTruthy();
    expect(screen.getByText("0.42.0")).toBeTruthy();
    expect(screen.getByText("Ein ausgedachtes Haus.")).toBeTruthy();
    expect(screen.getAllByRole("link").map((a) => a.textContent)).toEqual([
      "code.demo.invalid/house",
      "Handbuch",
      "Hinweise zu Werken anderer",
      "Forum",
      "Projekt unterstützen",
    ]);
    expect(screen.getByText(/freiwillig, Betrag frei wählbar/u)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Schließen" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("does not ask for support without a web address", () => {
    const app = { name: "Demo House", version: "0.42.0" };
    const { rerender } = render(
      <AboutDialog texts={createTexts("en")} app={app} onClose={vi.fn()} />,
    );
    expect(screen.queryByRole("link")).toBeNull();
    rerender(
      <AboutDialog texts={createTexts("en")} app={{ ...app, support: "" }} onClose={vi.fn()} />,
    );
    expect(screen.queryByText(/Support the project/u)).toBeNull();
  });
});

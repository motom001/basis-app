import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTexts } from "../texts/texts.js";
import type { DiscoverState } from "../discover/discover.js";
import { ANCHOR_WANTED, createDiscover, findAnchor } from "../discover/state.js";
import { Assistant, mkdocsManual, type AssistantAsk, type AssistantManual } from "./Assistant.js";
import { manualFromMkdocs } from "./manual.js";

afterEach(cleanup);
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue({ length: 1 } as DOMRectList);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const texts = createTexts("en");
const de = createTexts("de");

const STATE: DiscoverState = {
  tours: [],
  tips: [
    {
      key: "backup",
      origin: "app",
      text: "Keep a backup of the house.",
      target: { anchor: "backup.plan", page: "/workbench/backup" },
      isNew: false,
      hidden: false,
    },
  ],
  tip: { key: "backup", more: 0, seen: false },
  tipsOn: true,
  firstVisit: [],
};

function discoverWith(state: DiscoverState) {
  const calls: string[] = [];
  const fetcher = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${String(url)}`);
    return Promise.resolve(new Response(JSON.stringify(state)));
  }) as unknown as typeof fetch;
  return { discover: createDiscover({ fetcher, navigate: () => undefined }), calls };
}

const MANUAL: AssistantManual = {
  name: "admin manual",
  href: (path = "") => `/help/admin/${path}`,
  load: () =>
    Promise.resolve(
      manualFromMkdocs({
        docs: [
          { location: "backup/", title: "Backup", text: "Keep a copy." },
          { location: "backup/#restore", title: "Restore", text: "Press restore." },
        ],
      }),
    ),
};

const open = () => {
  fireEvent.click(screen.getByRole("button", { name: /Open the assistant|Assistent öffnen/u }));
};

describe("Assistant", () => {
  it("shows nothing without any tab", () => {
    const { container } = render(<Assistant texts={texts} />);
    expect(container.innerHTML).toBe("");
  });

  it("never opens by itself and opens with the button; Esc closes and focus goes back", async () => {
    render(<Assistant texts={texts} manual={MANUAL} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    open();
    const dialog = screen.getByRole("dialog", { name: "Assistant" });
    expect(document.activeElement).toBe(dialog);
    // One tab only: no tab list, its name as the head.
    expect(screen.queryByRole("tablist")).toBeNull();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole("button", { name: /Open/u }));
    });
  });

  it("shows only the tabs that have content, in the app's order", () => {
    const { discover } = discoverWith(STATE);
    render(
      <Assistant texts={de} discover={discover} manual={MANUAL} tabs={["manual", "tips", "ask"]} />,
    );
    open();
    expect(screen.getAllByRole("tab").map((x) => x.textContent)).toEqual(["Handbuch", "Tipps"]);
    expect(screen.getByRole("tab", { name: "Handbuch" }).getAttribute("aria-selected")).toBe(
      "true",
    );
    // Arrow keys move between the tabs.
    fireEvent.keyDown(screen.getByRole("tab", { name: "Handbuch" }), { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: /Tipps/u }).getAttribute("aria-selected")).toBe("true");
  });

  it("puts a dot on the button for a new tip of the day and shows the tip", async () => {
    const { discover, calls } = discoverWith(STATE);
    render(<Assistant texts={texts} discover={discover} allTipsHref="/workbench/tips" />);
    const button = await screen.findByRole("button", {
      name: "Open the assistant: a new tip of the day",
    });
    fireEvent.click(button);
    expect(await screen.findByText("Keep a backup of the house.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "All tours and tips" }).getAttribute("href")).toBe(
      "/workbench/tips",
    );
    await waitFor(() => {
      expect(calls).toContain("POST /api/discover/tips/backup");
    });
  });

  it("says so when tips are off", async () => {
    const { discover } = discoverWith({ ...STATE, tip: null, tipsOn: false });
    render(<Assistant texts={texts} discover={discover} />);
    await act(() => discover.load());
    open();
    expect(screen.getByText(/tip of the day is switched off/u)).toBeTruthy();
  });

  it("searches the manual and links the hits and the whole manual", async () => {
    render(<Assistant texts={texts} manual={MANUAL} />);
    open();
    const field = screen.getByRole("searchbox", { name: "Search the manual" });
    await screen.findByText("Searches the admin manual.");
    fireEvent.change(field, { target: { value: "restore" } });
    const hit = await screen.findByRole("link", { name: /^Restore/u });
    expect(hit.getAttribute("href")).toBe("/help/admin/backup/#restore");
    expect(hit.getAttribute("target")).toBe("_blank");
    expect(screen.getByText("admin manual › Backup")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Open the whole manual/u }).getAttribute("href")).toBe(
      "/help/admin/",
    );
    fireEvent.change(field, { target: { value: "nothing-like-this" } });
    expect(screen.getByText("Nothing found for “nothing-like-this”.")).toBeTruthy();
  });

  it("says so when the manual has no index here", async () => {
    render(
      <Assistant
        texts={texts}
        manual={{ href: () => "/help/", load: () => Promise.reject(new Error("x")) }}
      />,
    );
    open();
    expect(await screen.findByText(/cannot be searched here/u)).toBeTruthy();
  });

  it("asks the app's provider, shows sources and marks examples; keeps the talk while closed", async () => {
    const ask: AssistantAsk = {
      note: "Made up for the demo.",
      ask: vi.fn((question: string) =>
        Promise.resolve({
          text: `About ${question}`,
          example: true,
          sources: [{ title: "Backup", href: "/help/backup/" }],
        }),
      ),
    };
    render(<Assistant texts={texts} ask={ask} manual={MANUAL} />);
    open();
    expect(screen.getByRole("tab", { name: "Ask" }).getAttribute("aria-selected")).toBe("true");
    const field = screen.getByRole("textbox");
    fireEvent.change(field, { target: { value: "backups" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(await screen.findByText("About backups")).toBeTruthy();
    expect(screen.getByText("Example")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Backup" }).getAttribute("href")).toBe("/help/backup/");
    expect(screen.getByText(/Made up for the demo\./u)).toBeTruthy();
    // Close and open again: the conversation is still there.
    // Two buttons close it: × in the panel and the round button.
    fireEvent.click(screen.getAllByRole("button", { name: "Close the assistant" })[0]!);
    expect(screen.queryByRole("dialog")).toBeNull();
    open();
    expect(screen.getByText("About backups")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start a new conversation" }));
    expect(screen.queryByText("About backups")).toBeNull();
  });

  it("shows a failed question and keeps it in the field", async () => {
    const ask: AssistantAsk = { ask: () => Promise.reject(new Error("down")) };
    render(<Assistant texts={texts} ask={ask} />);
    open();
    const field = screen.getByRole("textbox");
    fireEvent.change(field, { target: { value: "Why?" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByText("No answer this time. Try again.")).toBeTruthy();
    expect((field as HTMLTextAreaElement).value).toBe("Why?");
  });

  it("opens on the tab a tour or tip points at", () => {
    render(
      <Assistant
        texts={texts}
        manual={MANUAL}
        ask={{ ask: () => Promise.resolve({ text: "" }) }}
      />,
    );
    // What waitForAnchor sends while it looks for the place.
    act(() => {
      window.dispatchEvent(new CustomEvent(ANCHOR_WANTED, { detail: ["assistant.manual"] }));
    });
    expect(findAnchor("assistant.manual")).not.toBeNull();
    expect(screen.getByRole("tab", { name: "Manual" }).getAttribute("aria-selected")).toBe("true");
  });
});

describe("mkdocsManual", () => {
  it("loads the index from the app itself, never through a redirect", async () => {
    const fetcher = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ docs: [{ location: "", title: "Start", text: "" }] })),
      ),
    ) as unknown as typeof fetch;
    const m = mkdocsManual({ base: "/help/user", fetcher });
    expect(await m.load()).toHaveLength(1);
    expect(fetcher).toHaveBeenCalledWith("/help/user/search/search_index.json", {
      redirect: "error",
      credentials: "same-origin",
    });
    expect(m.href("backup/#restore")).toBe("/help/user/backup/#restore");
    expect(m.href()).toBe("/help/user/");
  });
});

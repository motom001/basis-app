// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { createTexts } from "@basis-app/workbench";
import { TEXTS } from "../shared/texts.ts";
import { NoteList } from "./Notes.tsx";

const show = (answer: Response) => {
  vi.stubGlobal("fetch", async () => answer);
  render(<NoteList texts={createTexts("de", TEXTS)} hrefOf={(id) => `/notes/${id}`} />);
};

describe("the list of notes", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows each note as a link", async () => {
    show(Response.json({ notes: [{ id: "1", title: "Kräuter gießen", text: "" }] }));
    const link = (await screen.findByText("Kräuter gießen")).closest("a");
    expect(link?.getAttribute("href")).toBe("/notes/1");
  });

  it("says when there are none, and when loading failed", async () => {
    show(Response.json({ notes: [] }));
    expect(await screen.findByText("Noch keine Notizen.")).toBeTruthy();
    cleanup();
    show(new Response("{}", { status: 500 }));
    expect(await screen.findByText("Die Notizen konnten nicht geladen werden.")).toBeTruthy();
  });
});

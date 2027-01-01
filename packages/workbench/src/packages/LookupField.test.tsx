// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { LookupField } from "./LookupField.js";
import type { LookupResult } from "./packages.js";

afterEach(cleanup);

const LIST: LookupResult = {
  ok: true,
  entries: [
    { value: "example/app", note: "private", noteDe: "privat", also: "https://git.example/app" },
    { value: "example/site" },
    { value: "example/tools" },
  ],
  hint: "Hint",
  hintDe: "Hinweis",
};

function setup(start: string, answer: LookupResult = LIST, all?: string) {
  const seen: string[] = [];
  function Field() {
    const [value, setValue] = useState(start);
    return (
      <>
        <span id="l">Repositorys</span>
        <LookupField
          id="f"
          labelId="l"
          value={value}
          all={all}
          texts={createTexts("de")}
          load={async () => answer}
          onChange={(v) => {
            seen.push(v);
            setValue(v);
          }}
        />
      </>
    );
  }
  render(<Field />);
  if (!all) fireEvent.click(screen.getByRole("button", { name: "Aus einer Liste auswählen" }));
  return seen;
}
const box = (name: RegExp) => screen.getByRole<HTMLInputElement>("checkbox", { name });

describe("choosing the entries of a setting from a list (#805)", () => {
  it("ticks what is entered, in any way of writing, and keeps what the list does not know", async () => {
    const seen = setup("https://git.example/app/\nold/gone");
    const list = await screen.findByRole("list", { name: "Repositorys" });
    expect(within(list).getAllByRole("checkbox")).toHaveLength(4);
    expect(box(/example\/app · privat/u).checked).toBe(true);
    expect(box(/old\/gone · eingetragen, nicht in der Liste/u).checked).toBe(true);
    expect(screen.getByText("2 ausgewählt, 3 in der Liste")).toBeTruthy();
    expect(screen.getByText("Hinweis")).toBeTruthy();
    fireEvent.click(box(/example\/site/u));
    expect(seen.at(-1)).toBe("https://git.example/app/\nold/gone\nexample/site");
    fireEvent.click(box(/old\/gone/u));
    fireEvent.click(box(/example\/app/u));
    expect(seen.at(-1)).toBe("example/site");
  });

  it("searches, and chooses all found at once", async () => {
    const seen = setup("");
    fireEvent.change(await screen.findByRole("searchbox"), { target: { value: "t" } });
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "example/ s" } });
    fireEvent.click(screen.getByRole("button", { name: "Alle gefundenen auswählen" }));
    expect(seen.at(-1)).toBe("example/site\nexample/tools");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zzz" } });
    expect(screen.getByText("Nichts gefunden.")).toBeTruthy();
  });

  it("stops at the most that may be chosen", async () => {
    setup("example/app", { ...LIST, max: 2 });
    await screen.findByRole("list");
    // Both others would be one too many.
    expect(screen.queryByRole("button", { name: "Alle auswählen" })).toBeNull();
    fireEvent.click(box(/example\/site/u));
    expect(box(/example\/tools/u).disabled).toBe(true);
    expect(box(/example\/site/u).disabled).toBe(false);
    expect(screen.getByText("Höchstens 2 lassen sich auswählen.")).toBeTruthy();
  });

  it("offers everything as a choice of its own and remembers what was chosen (#805)", async () => {
    const seen = setup("example/app", LIST, "Alle des Tokens");
    const all = screen.getByRole<HTMLInputElement>("radio", { name: "Alle des Tokens" });
    const some = screen.getByRole<HTMLInputElement>("radio", { name: "Nur ausgewählte" });
    expect(some.checked).toBe(true);
    fireEvent.click(all);
    expect(seen.at(-1)).toBe("");
    expect(all.checked).toBe(true);
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(some);
    expect(seen.at(-1)).toBe("example/app");
    // The list loads by itself, and stays open when the last entry is taken out.
    fireEvent.click(await screen.findByRole("checkbox", { name: /example\/app/u }));
    expect(seen.at(-1)).toBe("");
    expect(some.checked).toBe(true);
    expect(screen.getByText("Solange nichts ausgewählt ist, gelten alle.")).toBeTruthy();
  });

  it("keeps the text field and says why there is no list", async () => {
    setup("example/app", { ok: false, error: "Refused", errorDe: "Abgelehnt", entries: [] });
    expect(await screen.findByText("Keine Liste: Abgelehnt")).toBeTruthy();
    expect(screen.getByRole<HTMLTextAreaElement>("textbox").value).toBe("example/app");
  });
});

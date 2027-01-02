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

const RECORDS: LookupResult = {
  ok: true,
  columns: [
    { name: "Name" },
    { name: "Type", nameDe: "Art", filter: true, tags: true },
    { name: "Domain", filter: true },
  ],
  entries: [
    { value: "A www.example.org", cells: ["www.example.org", "A", "example.org"] },
    { value: "AAAA www.example.org", cells: ["www.example.org", "AAAA", "example.org"] },
    { value: "A db.example.net", cells: ["db.example.net", "A", "example.net"] },
  ],
};

function setup(
  start: string,
  answer: LookupResult = LIST,
  choice: { all?: string; allValue?: string } = {},
) {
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
          {...choice}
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
  const button = screen.queryByRole("button", { name: "Aus einer Liste auswählen" });
  if (button) fireEvent.click(button);
  return seen;
}
const table = () => screen.findByRole("table", { name: "Repositorys" });
const box = (name: string) =>
  screen.getByRole<HTMLInputElement>("checkbox", { name: `${name} auswählen` });
const names = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getByRole("checkbox").getAttribute("aria-label"));

describe("choosing the entries of a setting from a list (#805)", () => {
  it("ticks nothing by itself", async () => {
    const seen = setup("");
    await table();
    expect(screen.getAllByRole<HTMLInputElement>("checkbox").some((x) => x.checked)).toBe(false);
    expect(screen.getByText("0 ausgewählt")).toBeTruthy();
    expect(seen).toEqual([]);
  });

  it("ticks what is entered, in any way of writing, and keeps what the list does not know", async () => {
    const seen = setup("https://git.example/app/\nold/gone");
    const rows = within(await table()).getAllByRole("row");
    expect(rows).toHaveLength(5);
    expect(rows[1]!.textContent).toBe("old/gone eingetragen, nicht in der Liste");
    expect(rows[2]!.textContent).toBe("example/appprivat");
    expect(box("example/app").checked).toBe(true);
    expect(box("old/gone").checked).toBe(true);
    expect(screen.getByText("2 ausgewählt")).toBeTruthy();
    expect(screen.getByText("3 in der Liste")).toBeTruthy();
    expect(screen.getByText("Hinweis", { selector: "small" })).toBeTruthy();
    fireEvent.click(box("example/site"));
    expect(seen.at(-1)).toBe("https://git.example/app/\nold/gone\nexample/site");
    fireEvent.click(box("old/gone"));
    fireEvent.click(box("example/app"));
    expect(seen.at(-1)).toBe("example/site");
    // A click anywhere in the row counts too.
    fireEvent.click(screen.getByText("example/tools"));
    expect(seen.at(-1)).toBe("example/site\nexample/tools");
    fireEvent.click(screen.getByRole("button", { name: "Auswahl aufheben" }));
    expect(seen.at(-1)).toBe("");
  });

  it("searches, and the head takes only what is shown", async () => {
    const seen = setup("example/app");
    fireEvent.change(await screen.findByRole("searchbox"), { target: { value: "example/ s" } });
    const head = () => box("Alle angezeigten");
    fireEvent.click(head());
    expect(seen.at(-1)).toBe("example/app\nexample/site\nexample/tools");
    expect(head().checked).toBe(true);
    fireEvent.click(head());
    expect(seen.at(-1)).toBe("example/app");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zzz" } });
    expect(screen.getByText("Nichts passt dazu.")).toBeTruthy();
  });

  it("sorts by a column and filters by the ones of the package (#814)", async () => {
    setup("A db.example.net", RECORDS);
    await table();
    // At first by the domain.
    expect(names()[0]).toBe("A db.example.net auswählen");
    expect(screen.getByRole("columnheader", { name: /^Domain/u }).getAttribute("aria-sort")).toBe(
      "ascending",
    );
    fireEvent.click(screen.getByRole("button", { name: /Domain/u }));
    expect(names().at(-1)).toBe("A db.example.net auswählen");
    fireEvent.click(screen.getByRole("radio", { name: "AAAA" }));
    expect(names()).toEqual(["AAAA www.example.org auswählen"]);
    fireEvent.click(screen.getByRole("radio", { name: "Alle" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Domain" }), {
      target: { value: "example.org" },
    });
    expect(names()).toHaveLength(2);
    fireEvent.click(screen.getByRole("checkbox", { name: "Nur ausgewählte" }));
    fireEvent.click(screen.getByRole("button", { name: "Suche und Filter zurücksetzen" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Nur ausgewählte" }));
    expect(names()).toEqual(["A db.example.net auswählen"]);
  });

  it("stops at the most that may be chosen", async () => {
    setup("example/app", { ...LIST, max: 2 });
    await table();
    // Both others would be one too many.
    expect(box("Alle angezeigten").disabled).toBe(true);
    fireEvent.click(box("example/site"));
    expect(box("example/tools").disabled).toBe(true);
    expect(box("example/site").disabled).toBe(false);
    expect(screen.getByText("Höchstens 2 lassen sich auswählen.")).toBeTruthy();
  });

  it("offers everything as a switch and remembers what was chosen (#805)", async () => {
    const seen = setup("example/app", LIST, { all: "Alle des Tokens" });
    const all = screen.getByRole("switch", { name: /Alle des Tokens/u });
    expect(all.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(all);
    expect(seen.at(-1)).toBe("");
    expect(all.getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(all);
    expect(seen.at(-1)).toBe("example/app");
    await table();
    fireEvent.click(box("example/app"));
    expect(seen.at(-1)).toBe("");
    expect(all.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText("Solange nichts ausgewählt ist, gelten alle.")).toBeTruthy();
  });

  it("saves the line that means everything where an empty value means nothing (#814)", async () => {
    const seen = setup("", LIST, { all: "Alle Einträge", allValue: "*" });
    const all = screen.getByRole("switch", { name: /Alle Einträge/u });
    expect(all.getAttribute("aria-checked")).toBe("false");
    await table();
    fireEvent.click(box("example/site"));
    fireEvent.click(all);
    expect(seen.at(-1)).toBe("*");
    expect(
      screen.getByText("Gilt für alle 3 und für jeden Eintrag, der später dazukommt."),
    ).toBeTruthy();
    fireEvent.click(all);
    expect(seen.at(-1)).toBe("example/site");
    cleanup();
    const later = setup("*", LIST, { all: "Alle Einträge", allValue: "*" });
    fireEvent.click(screen.getByRole("switch", { name: /Alle Einträge/u }));
    expect(later).toEqual([""]);
    await table();
    expect(screen.getByText("0 ausgewählt")).toBeTruthy();
  });

  it("keeps the text field and says why there is no list", async () => {
    setup("example/app", { ok: false, error: "Refused", errorDe: "Abgelehnt", entries: [] });
    expect(await screen.findByText("Keine Liste: Abgelehnt")).toBeTruthy();
    expect(screen.getByRole<HTMLTextAreaElement>("textbox").value).toBe("example/app");
  });
});

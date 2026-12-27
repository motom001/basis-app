import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PICKER_TEXTS_EN, Picker, placeAt } from "./Picker.js";
import { firstFit, fits, nextPickable, pickerRows, type PickerGroup } from "./rows.js";

afterEach(cleanup);

const groups: PickerGroup[] = [
  {
    title: "Files",
    items: [
      { id: "overview", label: "Overview" },
      { id: "vehicles", label: "Vehicles" },
      { id: "inspections", label: "Inspections", depth: 1, keywords: ["MOT"] },
      { id: "insurance", label: "Insurance", depth: 1 },
    ],
  },
  {
    title: "Organisations",
    items: [
      { id: "garage", label: "Garage Example", hint: "Workshop" },
      { id: "school", label: "Übungsschule", hint: "School" },
    ],
  },
];

describe("pickerRows", () => {
  it("puts suggestions on top, then every group with its title", () => {
    const rows = pickerRows({
      groups,
      suggestions: [{ id: "garage", label: "Garage Example" }],
      query: "",
      suggestionsTitle: "Suggestions",
    });
    expect(rows.map((row) => (row.kind === "option" ? row.item.id : row.kind))).toEqual([
      "title",
      "garage",
      "title",
      "overview",
      "vehicles",
      "inspections",
      "insurance",
      "title",
      "garage",
      "school",
    ]);
  });

  it("leaves out the suggestions while searching, so that no entry stands twice", () => {
    const rows = pickerRows({
      groups,
      suggestions: [{ id: "garage", label: "Garage Example" }],
      query: "garage",
      suggestionsTitle: "Suggestions",
    });
    expect(rows.filter((row) => row.kind === "option")).toHaveLength(1);
    expect(rows[0]).toEqual({ kind: "title", key: "t-1", text: "Organisations" });
  });

  it("keeps the parent of a nested entry that fits, as context", () => {
    const rows = pickerRows({ groups, query: "mot", suggestionsTitle: "Suggestions" });
    const options = rows.flatMap((row) => (row.kind === "option" ? [row] : []));
    expect(options.map((row) => [row.item.id, row.context])).toEqual([
      ["vehicles", true],
      ["inspections", false],
    ]);
  });

  it("ignores case and accents and needs every word", () => {
    expect(fits({ id: "a", label: "Übungsschule" }, "ubungs")).toBe(true);
    expect(fits({ id: "a", label: "Garage Example", hint: "Workshop" }, "garage work")).toBe(true);
    expect(fits({ id: "a", label: "Garage Example" }, "garage school")).toBe(false);
  });

  it("offers to create only when nothing fits, or always", () => {
    const base = { groups, suggestionsTitle: "Suggestions" };
    expect(pickerRows({ ...base, query: "garage", create: "nothing" }).at(-1)?.kind).toBe("option");
    expect(pickerRows({ ...base, query: "Test centre", create: "nothing" })).toEqual([
      { kind: "create", key: "create", text: "Test centre" },
    ]);
    expect(pickerRows({ ...base, query: "", create: "nothing" }).at(-1)?.kind).toBe("option");
    expect(pickerRows({ ...base, query: "", create: "always" }).at(-1)?.kind).toBe("create");
  });

  it("shows every entry given when the app filters itself", () => {
    const rows = pickerRows({ groups, query: "zzz", suggestionsTitle: "S", filter: false });
    expect(rows.filter((row) => row.kind === "option")).toHaveLength(6);
  });

  it("steps over titles and disabled entries, wrapping around", () => {
    const rows = pickerRows({
      groups: [
        {
          title: "A",
          items: [
            { id: "1", label: "One" },
            { id: "2", label: "Two", disabled: true },
          ],
        },
      ],
      query: "",
      suggestionsTitle: "S",
    });
    expect(nextPickable(rows, -1, 1)).toBe(1);
    expect(nextPickable(rows, 1, 1)).toBe(1);
    expect(nextPickable(rows, 1, -1)).toBe(1);
  });
});

describe("Picker", () => {
  it("keeps the app's actions last, says when nothing fits above them and leaves them to the arrows", () => {
    const onPick = vi.fn();
    const actions = [
      { id: "new-garage", label: "+ Create garage …" },
      { id: "new-school", label: "+ Create school …" },
    ];
    render(
      <Picker groups={groups} actions={actions} onPick={onPick} texts={PICKER_TEXTS_EN} inline />,
    );
    const box = screen.getByRole("combobox");
    expect(screen.getAllByRole("option").at(-1)?.textContent).toBe("+ Create school …");
    fireEvent.change(box, { target: { value: "Gar" } });
    expect(box.getAttribute("aria-activedescendant")).toBe(
      screen.getByRole("option", { name: /Garage Example/ }).id,
    );
    fireEvent.change(box, { target: { value: "nowhere" } });
    expect(document.querySelector(".ba-picker__nothing")?.textContent).toBe("Nothing found");
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "+ Create garage …",
      "+ Create school …",
    ]);
    expect(box.getAttribute("aria-activedescendant")).toBeNull();
    fireEvent.keyDown(box, { key: "ArrowDown" });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onPick).toHaveBeenCalledWith(actions[0]);
  });

  it("keeps Esc to itself while it closes the list, so a dialog around it stays open", () => {
    const outside = vi.fn();
    render(
      // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- only listens, like a dialog would
      <div onKeyDown={outside}>
        <Picker groups={groups} onPick={() => {}} texts={PICKER_TEXTS_EN} />
      </div>,
    );
    const box = screen.getByRole("combobox");
    fireEvent.focus(box);
    fireEvent.keyDown(box, { key: "Escape" });
    expect(outside).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: "Escape" });
    expect(outside).toHaveBeenCalledTimes(1);
  });

  it("takes its name from a visible label when the app names one", () => {
    render(
      <>
        <span id="field-label">Folder</span>
        <Picker
          groups={groups}
          onPick={() => {}}
          texts={PICKER_TEXTS_EN}
          labelledBy="field-label"
          inline
        />
      </>,
    );
    expect(screen.getByRole("combobox", { name: "Folder" })).toBeTruthy();
    expect(screen.getByRole("listbox", { name: "Folder" })).toBeTruthy();
  });

  const texts = { ...PICKER_TEXTS_EN, label: "Choose a view" };

  it("is a combobox whose list opens on focus and names its groups", () => {
    render(<Picker groups={groups} texts={texts} onPick={() => {}} />);
    const box = screen.getByRole("combobox", { name: "Choose a view" });
    expect(box.getAttribute("aria-expanded")).toBe("false");
    fireEvent.focus(box);
    expect(box.getAttribute("aria-expanded")).toBe("true");
    const list = screen.getByRole("listbox", { name: "Choose a view" });
    expect(within(list).getByRole("group", { name: "Organisations" })).toBeTruthy();
    expect(within(list).getAllByRole("option")).toHaveLength(6);
  });

  it("filters while typing and picks the first fit with Enter", () => {
    const pick = vi.fn();
    render(<Picker groups={groups} texts={texts} onPick={pick} />);
    const box = screen.getByRole("combobox");
    fireEvent.change(box, { target: { value: "garage" } });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Garage ExampleWorkshop",
    ]);
    expect(screen.getByRole("status").textContent).toBe("1 entry");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(pick).toHaveBeenCalledWith(expect.objectContaining({ id: "garage" }));
    expect(box.getAttribute("aria-expanded")).toBe("false");
    expect((box as HTMLInputElement).value).toBe("");
  });

  it("moves with the arrows and tells screen readers the active entry", () => {
    const pick = vi.fn();
    render(<Picker groups={groups} texts={texts} onPick={pick} />);
    const box = screen.getByRole("combobox");
    fireEvent.keyDown(box, { key: "ArrowDown" });
    fireEvent.keyDown(box, { key: "ArrowDown" });
    const active = document.getElementById(box.getAttribute("aria-activedescendant") ?? "");
    expect(active?.textContent).toBe("Vehicles");
    fireEvent.keyDown(box, { key: "ArrowUp" });
    fireEvent.keyDown(box, { key: "ArrowUp" });
    expect(
      document.getElementById(box.getAttribute("aria-activedescendant") ?? "")?.textContent,
    ).toBe("ÜbungsschuleSchool");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(pick).toHaveBeenCalledWith(expect.objectContaining({ id: "school" }));
  });

  it("readies the entry that fits for Enter, not its parent shown as context", () => {
    const pick = vi.fn();
    render(<Picker groups={groups} texts={texts} onPick={pick} />);
    const box = screen.getByRole("combobox");
    fireEvent.change(box, { target: { value: "insur" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(pick).toHaveBeenCalledWith(expect.objectContaining({ id: "insurance" }));
  });

  it("shows the chosen entry until someone types, and again after leaving", () => {
    const onPick = vi.fn();
    render(
      <Picker groups={groups} value="garage" showValue onPick={onPick} texts={PICKER_TEXTS_EN} />,
    );
    const field = screen.getByRole<HTMLInputElement>("combobox");
    expect(field.value).toBe("Garage Example");
    fireEvent.focus(field);
    expect(screen.getAllByRole("option")).toHaveLength(6);
    const chosen = screen.getByRole("option", { name: /Garage/ });
    expect(chosen.getAttribute("aria-selected")).toBe("true");
    expect(field.getAttribute("aria-activedescendant")).toBe(chosen.id);
    fireEvent.change(field, { target: { value: "" } });
    expect(field.value).toBe("");
    fireEvent.change(field, { target: { value: "vehi" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    fireEvent.blur(field);
    expect(field.value).toBe("Garage Example");
    expect(onPick).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: "vehi" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "vehicles" }));
    expect(field.value).toBe("Garage Example");
  });

  it("readies the entry called like the search, then one that begins with it", () => {
    const items = [
      { id: "io", label: "Britisches Territorium im Indischen Ozean", keywords: ["Indian Ocean"] },
      { id: "id", label: "Indonesien", keywords: ["Indonesia"] },
      { id: "in", label: "Indien", keywords: ["India"] },
    ];
    const ready = (query: string) => {
      const rows = pickerRows({ groups: [{ items }], query, suggestionsTitle: "" });
      const row = rows[firstFit(rows, query)];
      return row?.kind === "option" ? row.item.id : undefined;
    };
    expect(ready("india")).toBe("in");
    expect(ready("indo")).toBe("id");
    expect(ready("ozean")).toBe("io");
  });

  it("closes with Esc, then clears the search with a second Esc", () => {
    render(<Picker groups={groups} texts={texts} onPick={() => {}} />);
    const box = screen.getByRole("combobox") as HTMLInputElement;
    fireEvent.change(box, { target: { value: "ins" } });
    fireEvent.keyDown(box, { key: "Escape" });
    expect(box.getAttribute("aria-expanded")).toBe("false");
    expect(box.value).toBe("ins");
    fireEvent.keyDown(box, { key: "Escape" });
    expect(box.value).toBe("");
  });

  it("shows suggestions on top and a tick at the chosen entry", () => {
    render(
      <Picker
        inline
        groups={groups}
        suggestions={[{ id: "garage", label: "Garage Example" }]}
        value="vehicles"
        texts={texts}
        onPick={() => {}}
      />,
    );
    const first = screen.getAllByRole("group")[0];
    expect(first?.getAttribute("aria-labelledby")).toBeTruthy();
    expect(within(first as HTMLElement).getByText("Suggestions")).toBeTruthy();
    const chosen = screen.getByRole("option", { selected: true });
    expect(chosen.textContent).toBe("Vehicles");
  });

  it("indents nested entries and shows their symbols", () => {
    render(
      <Picker
        inline
        groups={[
          {
            items: [
              { id: "a", label: "Vehicles", icon: <span data-testid="car">🚗</span> },
              { id: "b", label: "Inspections", depth: 1 },
            ],
          },
        ]}
        texts={texts}
        onPick={() => {}}
      />,
    );
    expect(screen.getByTestId("car")).toBeTruthy();
    const nested = screen.getByRole("option", { name: "Inspections" });
    expect(nested.style.getPropertyValue("--ba-picker-depth")).toBe("1");
  });

  it("offers + Create … when nothing fits and hands over the text", () => {
    const create = vi.fn();
    render(<Picker inline groups={groups} texts={texts} onPick={() => {}} onCreate={create} />);
    const box = screen.getByRole("combobox");
    fireEvent.change(box, { target: { value: "Test centre North" } });
    const line = screen.getByRole("option", { name: "Create “Test centre North”" });
    fireEvent.click(line);
    expect(create).toHaveBeenCalledWith("Test centre North");
  });

  it("says when nothing fits and does not pick disabled entries", () => {
    const pick = vi.fn();
    render(
      <Picker
        inline
        groups={[{ items: [{ id: "x", label: "Taken", disabled: true }] }]}
        texts={texts}
        onPick={pick}
      />,
    );
    fireEvent.click(screen.getByRole("option", { name: "Taken" }));
    expect(pick).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "nothing like it" } });
    expect(screen.getAllByText("Nothing found")[0]?.className).toBe("ba-picker__nothing");
  });
});

describe("placeAt", () => {
  const visible = { top: 0, bottom: 800 };
  const want = { list: 300, frame: 14, cap: 380 };

  it("opens below the field when the list fits there", () => {
    expect(placeAt({ top: 100, bottom: 140 }, visible, want)).toEqual({
      side: "below",
      listHeight: 380,
    });
  });

  it("opens above near the bottom, cut to the room there", () => {
    expect(placeAt({ top: 700, bottom: 740 }, visible, want)).toEqual({
      side: "above",
      listHeight: 380,
    });
    expect(placeAt({ top: 250, bottom: 790 }, visible, want)).toEqual({
      side: "above",
      listHeight: 224,
    });
  });

  it("stays below when there is no more room above", () => {
    expect(
      placeAt({ top: 250, bottom: 290 }, { top: 0, bottom: 600 }, { ...want, list: 600 }),
    ).toEqual({
      side: "below",
      listHeight: 284,
    });
  });
});

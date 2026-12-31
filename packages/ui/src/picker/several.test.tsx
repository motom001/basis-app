// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Field } from "../fields/Field.js";
import { Segments } from "../fields/Segments.js";
import { countries, countryName, isCountry } from "./countries.js";
import { CountryPicker } from "./CountryPicker.js";
import { Checks, MultiPicker } from "./MultiPicker.js";

afterEach(cleanup);
const rooms = ["Kitchen", "Bath", "Hall"].map((label) => ({ id: label.toLowerCase(), label }));
const options = () => screen.queryAllByRole("option").map((one) => one.textContent);

describe("Segments", () => {
  const seen = vi.fn();
  function Views() {
    const [value, setValue] = useState<"list" | "month" | "year">("list");
    return (
      <Segments
        label="View"
        value={value}
        onChange={(next) => {
          seen(next);
          setValue(next);
        }}
        choices={[
          { value: "list", label: "List" },
          { value: "month", label: "Month", disabled: true },
          { value: "year", label: "Year" },
        ]}
      />
    );
  }
  it("is one stop for Tab, and the arrows choose and skip what is locked", () => {
    render(<Views />);
    const group = screen.getByRole("radiogroup", { name: "View" });
    const [list, , year] = within(group).getAllByRole("radio");
    expect(list?.tabIndex).toBe(0);
    expect(year?.tabIndex).toBe(-1);
    fireEvent.keyDown(list!, { key: "ArrowRight" });
    expect(document.activeElement).toBe(year);
    expect(year?.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(year!);
    expect(seen.mock.calls).toEqual([["year"]]);
  });
  it("takes its name from a field", () => {
    render(
      <Field label="View" error="Choose one.">
        <Segments<"a"> value="" onChange={vi.fn()} choices={[{ value: "a", label: "A" }]} />
      </Field>,
    );
    expect(screen.getByRole("radiogroup", { name: "View" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "A" }).tabIndex).toBe(0);
  });
});

describe("MultiPicker", () => {
  function Rooms() {
    const [value, setValue] = useState<string[]>(["bath"]);
    return (
      <Field label="Rooms" hint="As many as you like.">
        <MultiPicker groups={[{ items: rooms }]} value={value} onChange={setValue} />
      </Field>
    );
  }
  it("stays open while picking, and what is chosen moves below", () => {
    render(<Rooms />);
    const search = screen.getByRole("combobox", { name: "Rooms" });
    expect(search.getAttribute("aria-describedby")).toBeTruthy();
    fireEvent.focus(search);
    expect(options()).toEqual(["Kitchen", "Hall"]);
    fireEvent.click(screen.getByRole("option", { name: "Kitchen" }));
    fireEvent.click(screen.getByRole("option", { name: "Hall" }));
    expect(screen.getByText("Everything is chosen")).toBeTruthy();
    expect(
      within(screen.getByRole("list", { name: "Chosen" })).getAllByRole("listitem"),
    ).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Remove Bath" }));
    expect(document.activeElement).toBe(search);
    expect(options()).toEqual(["Bath"]);
  });
});

describe("Checks", () => {
  it("shows check marks for few and a search for many", () => {
    const change = vi.fn();
    const { rerender } = render(
      <Checks label="Rooms" items={rooms} value={["hall"]} onChange={change} />,
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "Kitchen" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Hall" }));
    expect(change.mock.calls).toEqual([[["hall", "kitchen"]], [[]]]);
    const many = Array.from({ length: 9 }, (_, i) => ({
      id: String(i),
      label: `Room ${String(i)}`,
    }));
    rerender(<Checks label="Rooms" items={many} value={[]} onChange={change} />);
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByRole("combobox", { name: "Rooms" })).toBeTruthy();
  });
});

describe("countries", () => {
  it("knows them by code and name", () => {
    expect(isCountry("DE")).toBe(true);
    expect(isCountry("ZZ")).toBe(false);
    expect(countryName("AT", "de")).toBe("Österreich");
    expect(countryName("?", "de")).toBe("?");
    expect(countries("de").length).toBeGreaterThan(240);
    expect(countries("de", ["CH", "DE"]).map((one) => one.label)).toEqual([
      "Deutschland",
      "Schweiz",
    ]);
  });
  it("finds a country by its English and its own name", () => {
    const change = vi.fn();
    render(<CountryPicker value="DE" onChange={change} locale="de" />);
    const search = screen.getByRole<HTMLInputElement>("combobox", { name: "Country" });
    expect(search.value).toBe("Deutschland");
    for (const typed of ["Switzerland", "Svizzera"]) {
      fireEvent.change(search, { target: { value: typed } });
      expect(options()).toEqual(["Schweiz"]);
    }
    fireEvent.keyDown(search, { key: "Enter" });
    expect(change).toHaveBeenCalledWith("CH");
  });
});

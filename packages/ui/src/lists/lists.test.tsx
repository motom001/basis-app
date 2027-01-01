// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_BAR_TEXTS_EN, AppBar } from "../app-bar/AppBar.js";
import { FilterCheck, FoundIn, ListSearch, Marked, NoHits, useListSearch } from "./ListSearch.js";
import { markWords, searchList, type SearchSource } from "./search.js";
import { useSelection } from "./selection.js";
import { Table } from "./Table.js";
import { Tile } from "./Tiles.js";

afterEach(cleanup);

const devices = [
  { id: "lamp", name: "Stehlampe", note: "Steht am Fenster" },
  {
    id: "heat",
    name: "Heizkörper",
    note: "Im Winter regelmäßig prüfen und danach die Schrauben nachziehen, sonst kündigen sich Schäden erst spät an",
  },
  { id: "door", name: "Türkontakt", note: "" },
];
type Device = (typeof devices)[number];
const sources = (one: Device): SearchSource[] => [
  { where: "", text: one.name, title: true },
  { where: "Notiz", text: one.note },
];
const marked = (parts: readonly { text: string; hit: boolean }[] | undefined) =>
  parts?.map((part) => (part.hit ? `[${part.text}]` : part.text)).join("");
const find = (query: string) => searchList(devices, sources, query).map((hit) => hit.item.id);

describe("searchList", () => {
  it("finds an umlaut in every way to write it, and needs every word", () => {
    for (const query of ["heizkorper", "Heizkoerper", "HEIZKÖRPER"])
      expect(find(query)).toEqual(["heat"]);
    expect(find("lampe fenster")).toEqual(["lamp"]);
    expect(find("lampe winter")).toEqual([]);
    expect(find("  ")).toHaveLength(3);
  });
  it("marks what it found, and cuts a long text around it", () => {
    const [hit] = searchList(devices, sources, "kuendigen koerper");
    expect(marked(hit?.title)).toBe("Heiz[körper]");
    expect(hit?.places.map((place) => [place.where, marked(place.parts)])).toEqual([
      ["Notiz", "… Schrauben nachziehen, sonst [kündigen] sich Schäden erst spät an"],
    ]);
    expect(marked(markWords("Straße", "strasse"))).toBe("[Straße]");
    expect(marked(markWords("blauer Neubau", "neu"))).toBe("blauer [Neu]bau");
  });
});

describe("ListSearch", () => {
  function Devices() {
    const { query, setQuery, hits, searching } = useListSearch(devices, sources);
    const [noted, setNoted] = useState(false);
    const shown = hits.filter((hit) => !noted || hit.item.note);
    const reset = () => {
      setQuery("");
      setNoted(false);
    };
    return (
      <>
        <ListSearch
          label="Devices"
          value={query}
          onChange={setQuery}
          count={shown.length}
          active={searching || noted}
          total="3 devices"
          filters={
            <FilterCheck checked={noted} onChange={setNoted}>
              With a note
            </FilterCheck>
          }
        />
        {shown.map((hit) => (
          <p key={hit.item.id}>
            <Marked parts={hit.title} text={hit.item.name} /> <FoundIn places={hit.places} />
          </p>
        ))}
        {shown.length === 0 && <NoHits onReset={reset} />}
      </>
    );
  }
  it("counts, filters and leads back", () => {
    render(<Devices />);
    expect(screen.getByText("3 devices")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "With a note" }));
    expect(screen.getByText("2 hits")).toBeTruthy();
    const field = screen.getByRole("searchbox", { name: "Devices" });
    fireEvent.change(field, { target: { value: "fenster" } });
    expect(screen.getByText("1 hit")).toBeTruthy();
    expect(screen.getByText("Fenster").tagName).toBe("MARK");
    fireEvent.change(field, { target: { value: "garage" } });
    fireEvent.click(screen.getByRole("button", { name: "Clear search and filters" }));
    expect(screen.getByText("3 devices")).toBeTruthy();
  });
  it("shows the first places and how many more there are", () => {
    const place = (where: string) => ({ where, parts: [{ text: "x", hit: true }] });
    const { container } = render(<FoundIn places={["A", "B", "C", "D"].map(place)} />);
    expect(container.textContent).toBe("A: xB: xand 2 more");
  });
});

describe("Table", () => {
  const all = devices.map((one) => ({
    key: one.id,
    href: `#/${one.id}`,
    name: one.name,
    cells: { note: one.note },
  }));
  function Devices({ rows = all }) {
    const selection = useSelection(rows.map((row) => row.key));
    return (
      <>
        <Table
          label="Devices"
          columns={[
            { key: "name", title: "Name" },
            { key: "note", title: "Note" },
          ]}
          rows={rows}
          selection={selection}
          empty="No devices yet"
        />
        <output>{selection.chosen.join(" ")}</output>
      </>
    );
  }
  const check = (name: string) => screen.getByRole<HTMLInputElement>("checkbox", { name });
  const chosen = () => screen.getByRole("status").textContent;

  it("follows the link of a row, wherever it is clicked", () => {
    render(<Devices />);
    const link = screen.getByRole("link", { name: "Stehlampe" });
    const seen = vi.fn((event: Event) => event.preventDefault());
    link.addEventListener("click", seen);
    fireEvent.click(screen.getByText("Steht am Fenster"), { ctrlKey: true });
    fireEvent.click(check("Select Stehlampe"));
    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen.mock.calls[0]?.[0]).toHaveProperty("ctrlKey", true);
  });

  it("selects with a tap beside the check mark, without opening the row", () => {
    render(<Devices />);
    const seen = vi.fn((event: Event) => event.preventDefault());
    screen.getByRole("link", { name: "Stehlampe" }).addEventListener("click", seen);
    fireEvent.click(check("Select Stehlampe").parentElement as HTMLElement);
    expect(chosen()).toBe("lamp");
    expect(seen).not.toHaveBeenCalled();
  });

  it("selects one, a range with Shift, and all", () => {
    render(<Devices />);
    fireEvent.click(check("Select Stehlampe"));
    expect(check("Select all").indeterminate).toBe(true);
    fireEvent.click(check("Select Türkontakt"), { shiftKey: true });
    expect(chosen()).toBe("lamp heat door");
    expect(check("Select all").checked).toBe(true);
    fireEvent.click(check("Select Heizkörper"));
    expect(chosen()).toBe("lamp door");
    fireEvent.click(check("Select all"));
    expect(chosen()).toBe("lamp heat door");
    fireEvent.click(check("Select all"));
    expect(chosen()).toBe("");
  });

  it("does not keep what a filter hides", () => {
    const { rerender } = render(<Devices />);
    fireEvent.click(check("Select all"));
    rerender(<Devices rows={all.slice(0, 1)} />);
    expect(chosen()).toBe("lamp");
    rerender(<Devices rows={[]} />);
    expect(screen.getByText("No devices yet")).toBeTruthy();
  });
});

describe("Tile", () => {
  it("writes a number, says what nothing means, and waits", () => {
    const { rerender } = render(
      <Tile href="#a" title="Devices" value={1234} locale="de" sub="in 4 rooms" />,
    );
    expect(screen.getByRole("link").textContent).toBe("Devices1.234in 4 rooms");
    rerender(
      <Tile href="#a" title="Tasks" value={0} empty="Nothing to do" emptyIsGood sub="hidden" />,
    );
    expect(screen.getByRole("link").textContent).toBe("TasksNothing to do");
    rerender(<Tile href="#a" title="Tasks" value={null} pendingText="Counting" />);
    expect(screen.getByText("Counting")).toBeTruthy();
  });
});

describe("AppBar", () => {
  it("shows where it searches, and Backspace in the empty field goes back to everywhere", () => {
    function Bar() {
      const [scope, setScope] = useState("rooms");
      const [value, setValue] = useState("x");
      const choices = [
        { id: "all", label: "Everywhere" },
        { id: "rooms", label: "Rooms" },
      ];
      return (
        <AppBar
          brand="App"
          home="/"
          appName="App"

          areas={[]}
          texts={APP_BAR_TEXTS_EN}
          search={{
            value,
            onChange: setValue,
            label: "Search",
            placeholder: "Search …",
            scope: { label: "Search in", value: scope, onChange: setScope, choices },
          }}
        />
      );
    }
    render(<Bar />);
    const bar = within(screen.getByRole("search", { name: "Search" }));
    const where = bar.getByRole<HTMLSelectElement>("combobox", { name: "Search in" });
    const field = bar.getByRole("searchbox");
    fireEvent.keyDown(field, { key: "Backspace" });
    expect(where.value).toBe("rooms");
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.keyDown(field, { key: "Backspace" });
    expect(where.value).toBe("all");
    fireEvent.change(where, { target: { value: "rooms" } });
    expect(where.value).toBe("rooms");
    expect(document.activeElement).toBe(field);
  });
});

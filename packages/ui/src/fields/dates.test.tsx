// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addMonths,
  dayForKey,
  isDay,
  readShort,
  shortDate,
  weekNumber,
  weekOfRow,
  weeksOf,
} from "./calendar.js";
import { DATE_TEXTS_DE, DateInput, type DateInputProps } from "./DateInput.js";
import { Field } from "./Field.js";
import { besidePlaceholders, Placeholders, usePlaceholders } from "./Placeholders.js";
import { PercentInput, PeriodInput, readCount, readPercent, type Period } from "./Units.js";

afterEach(cleanup);

describe("calendar", () => {
  it("counts days, months and weeks", () => {
    expect(isDay("2027-02-29")).toBe(false);
    expect(isDay("2028-02-29")).toBe(true);
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2027-01-15", -1)).toBe("2026-12-15");
    expect(["2025-12-29", "2027-01-01", "2027-01-04"].map(weekNumber)).toEqual([1, 53, 1]);
    const march = weeksOf("2027-03", 1);
    expect([march.length, march[0]?.[0], march.at(-1)?.[6]]).toEqual([
      5,
      "2027-03-01",
      "2027-04-04",
    ]);
    expect(weeksOf("2027-03", 7)[0]?.[0]).toBe("2027-02-28");
    expect(weekOfRow(weeksOf("2027-03", 7)[0]!)).toBe(9);
  });
  it("knows where a key leads", () => {
    const from = "2027-03-10";
    expect(
      ["ArrowRight", "ArrowUp", "Home", "End", "PageDown", "a"].map((key) =>
        dayForKey(key, from, 1),
      ),
    ).toEqual(["2027-03-11", "2027-03-03", "2027-03-08", "2027-03-14", "2027-04-10", null]);
    expect(dayForKey("PageUp", from, 1, true)).toBe("2026-03-10");
  });
  it("reads a month and a year", () => {
    for (const typed of ["4/2028", "04.2028", "042028", "2028-04"])
      expect(readShort(typed, "month", "last")).toBe("2028-04-30");
    expect(readShort("13/2028", "month", "last")).toBeNull();
    expect(readShort("2031", "year", "first")).toBe("2031-01-01");
    expect(readShort("31", "year", "last")).toBeNull();
    expect(shortDate("2028-04-30", "month")).toBe("04/2028");
    expect(shortDate("soon", "month")).toBe("soon");
  });
});

function Day({
  start = "2027-03-10",
  seen = vi.fn(),
  ...props
}: Partial<DateInputProps> & { start?: string; seen?: (value: string) => void }) {
  const [value, setValue] = useState(start);
  return (
    <Field label="Tag">
      <DateInput
        {...props}
        value={value}
        onChange={(next) => {
          seen(next);
          setValue(next);
        }}
        locale="de"
        texts={DATE_TEXTS_DE}
      />
    </Field>
  );
}

describe("DateInput", () => {
  it("opens with the focus on the day, moves by keys and gives the focus back", () => {
    const seen = vi.fn();
    render(<Day seen={seen} />);
    const input = screen.getByLabelText<HTMLInputElement>("Tag");
    fireEvent.click(screen.getByRole("button", { name: "Kalender öffnen" }));
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Mittwoch, 10. März 2027");
    fireEvent.keyDown(document.activeElement!, { key: "PageDown" });
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(screen.getByRole("grid", { name: "April 2027" })).toBeTruthy();
    expect(screen.getByRole("rowheader", { name: "Kalenderwoche 15" })).toBeTruthy();
    fireEvent.click(document.activeElement!);
    expect(seen).toHaveBeenCalledWith("2027-04-11");
    expect(document.activeElement).toBe(input);
    fireEvent.keyDown(input, { key: "ArrowDown", altKey: true });
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps to its limits", () => {
    const seen = vi.fn();
    render(<Day seen={seen} min="2027-03-05" />);
    fireEvent.click(screen.getByRole("button", { name: "Kalender öffnen" }));
    fireEvent.click(screen.getByRole("button", { name: /, 4\. März/u }));
    expect(seen).not.toHaveBeenCalled();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("takes a month and stands for its last day", () => {
    const seen = vi.fn();
    render(<Day seen={seen} start="" precision="month" />);
    const input = screen.getByLabelText<HTMLInputElement>("Tag");
    expect(input.placeholder).toBe("MM/JJJJ");
    fireEvent.change(input, { target: { value: "4.20" } });
    fireEvent.change(input, { target: { value: "4.2028" } });
    expect(seen.mock.calls).toEqual([["4.20"], ["2028-04-30"]]);
    expect(input.value).toBe("4.2028");
    fireEvent.blur(input);
    expect(input.value).toBe("04/2028");
  });
});

describe("units", () => {
  it("reads numbers as people type them", () => {
    expect(["19", "19 %", "7,5", "7.5%", "", "x"].map(readPercent)).toEqual([
      19,
      19,
      7.5,
      7.5,
      null,
      null,
    ]);
    expect(["3", " 12 ", "1,5", ""].map(readCount)).toEqual([3, 12, null, null]);
  });
  it("says the unit for one or several", () => {
    function Every() {
      const [value, setValue] = useState<Period>({ count: "3", unit: "month" });
      return (
        <Field label="Every">
          <PeriodInput value={value} onChange={setValue} units={["month", "year"]} />
        </Field>
      );
    }
    render(<Every />);
    const units = () => screen.getAllByRole("option").map((one) => one.textContent);
    expect(units()).toEqual(["months", "years"]);
    fireEvent.change(screen.getByLabelText("Every"), { target: { value: "1" } });
    expect(units()).toEqual(["month", "year"]);
    fireEvent.change(screen.getByRole("combobox", { name: "Unit" }), { target: { value: "year" } });
    expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Unit" }).value).toBe("year");
  });
  it("gives a percentage away as typed", () => {
    const change = vi.fn();
    render(<PercentInput aria-label="Humidity" value="" onChange={change} />);
    fireEvent.change(screen.getByLabelText("Humidity"), { target: { value: "7,5" } });
    expect(change).toHaveBeenCalledWith("7,5");
  });
});

describe("Placeholders", () => {
  function Template() {
    const [title, setTitle] = useState("Light");
    const [text, setText] = useState("Now  degrees");
    const { field, insert, dropAt } = usePlaceholders();
    return (
      <>
        <input
          aria-label="Title"
          {...field("title", title, setTitle)}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <textarea
          aria-label="Text"
          {...field("text", text, setText)}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Placeholders
          label="Insert"
          onInsert={insert}
          dropAt={dropAt}
          groups={[
            { title: "Room", items: [{ key: "room", label: "Name" }] },
            { title: "None", items: [] },
          ]}
        />
      </>
    );
  }
  it("writes at the end first, then where the cursor stands", async () => {
    render(<Template />);
    const press = () => fireEvent.click(screen.getByRole("button", { name: "Name" }));
    const text = screen.getByLabelText<HTMLTextAreaElement>("Text");
    const title = screen.getByLabelText<HTMLInputElement>("Title");
    expect(screen.queryByRole("group", { name: "None" })).toBeNull();
    press();
    expect(text.value).toBe("Now  degrees{room}");
    await waitFor(() => expect(document.activeElement).toBe(text));
    title.focus();
    title.setSelectionRange(0, 5);
    press();
    expect(title.value).toBe("{room}");
    await waitFor(() => expect(title.selectionStart).toBe(6));
  });

  it("never lands inside another placeholder", () => {
    const text = "In {room}: {time}";
    expect([0, 3, 4, 7, 9, 12, 17].map((at) => besidePlaceholders(text, at))).toEqual([
      0, 3, 3, 9, 9, 11, 17,
    ]);
  });

  it("drags one to its place, and puts the cursor back when it is dropped elsewhere", async () => {
    render(<Template />);
    const text = screen.getByLabelText<HTMLTextAreaElement>("Text");
    const title = screen.getByLabelText<HTMLInputElement>("Title");
    const button = screen.getByRole("button", { name: "Name" });
    title.focus();
    title.setSelectionRange(1, 3);
    // jsdom has no layout: below 100 px stands the text, x is the place in it.
    document.elementFromPoint = (_x, y) => (y > 100 ? text : document.body);
    document.caretPositionFromPoint = (x) =>
      ({ offsetNode: text, offset: x }) as unknown as CaretPosition;
    const at = (type: string, x: number, y: number, pointerType = "mouse") => {
      const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
      Object.assign(event, { pointerId: 1, pointerType });
      fireEvent(button, event);
    };
    at("pointerdown", 0, 0);
    at("pointermove", 4, 200);
    expect([document.activeElement, text.selectionStart]).toEqual([text, 4]);
    at("pointermove", 4, 50);
    at("pointerup", 4, 50);
    expect(text.value).toBe("Now  degrees");
    expect([document.activeElement, title.selectionStart, title.selectionEnd]).toEqual([
      title,
      1,
      3,
    ]);
    at("pointerdown", 0, 0);
    at("pointermove", 4, 200);
    at("pointerup", 4, 200);
    expect(text.value).toBe("Now {room} degrees");
    await waitFor(() => expect(text.selectionStart).toBe(10));
    // Fingers scroll the page.
    at("pointerdown", 0, 0, "touch");
    at("pointermove", 4, 200, "touch");
    at("pointerup", 4, 200, "touch");
    expect(text.value).toBe("Now {room} degrees");
  });
});

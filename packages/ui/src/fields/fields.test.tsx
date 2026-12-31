// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CheckField, Field, FieldGroup, ReadOnlyField } from "./Field.js";
import { SWITCH_TEXTS_DE, Switch } from "./Switch.js";

afterEach(cleanup);
const described = (element: HTMLElement) =>
  (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent);

describe("Field", () => {
  it("names the input and reads the error before the hint", () => {
    const { rerender } = render(
      <Field label="Name" hint="As on the door.">
        <input />
      </Field>,
    );
    const input = screen.getByLabelText("Name");
    expect(described(input)).toEqual(["As on the door."]);
    expect(input.getAttribute("aria-invalid")).toBeNull();
    rerender(
      <Field label="Name" hint="As on the door." error="Please give a name.">
        <input />
      </Field>,
    );
    expect(described(input)).toEqual(["Please give a name.", "As on the door."]);
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });

  it("keeps the id and the description of the input, and takes a function", () => {
    render(
      <>
        <p id="more">More</p>
        <Field label="Port" optional help={<button type="button">?</button>}>
          <input id="port" aria-describedby="more" />
        </Field>
        <Field label="Colour" hideLabel error="Wrong">
          {(link) => (
            <span>
              <input {...link} />
            </span>
          )}
        </Field>
      </>,
    );
    const port = screen.getByLabelText("Port (optional)");
    expect(port.id).toBe("port");
    expect(described(port)).toEqual(["More"]);
    expect(described(screen.getByLabelText("Colour"))).toEqual(["Wrong"]);
  });

  it("frames a check mark, a group and a value to read", () => {
    render(
      <>
        <CheckField label="Also at night" hint="From 10 pm">
          <input type="checkbox" />
        </CheckField>
        <FieldGroup label="Days" error="Choose one.">
          <label>
            <input type="checkbox" /> Mon
          </label>
        </FieldGroup>
        <ReadOnlyField label="Area" why="Worked out from the plan" />
      </>,
    );
    expect(described(screen.getByRole("checkbox", { name: "Also at night" }))).toEqual([
      "From 10 pm",
    ]);
    expect(described(screen.getByRole("group", { name: "Days" }))).toEqual(["Choose one."]);
    const area = screen.getByRole("group", { name: "Area" });
    expect(area.textContent).toContain("–");
    expect(described(area)).toEqual(["Worked out from the plan"]);
  });
});

describe("Switch", () => {
  it("says its state as a word and asks for the other one", () => {
    const change = vi.fn();
    render(<Switch label="Netzlaufwerk" checked onChange={change} texts={SWITCH_TEXTS_DE} />);
    const it = screen.getByRole("switch", { name: "Netzlaufwerk" });
    expect(it.getAttribute("aria-checked")).toBe("true");
    expect(it.textContent).toContain("An");
    fireEvent.click(it);
    expect(change).toHaveBeenCalledWith(false);
  });

  it("takes no second click while it runs, and shows what went wrong", async () => {
    let fail: (error: Error) => void = () => {};
    const change = vi.fn(() => new Promise((_, no) => (fail = no)));
    render(<Switch label="Backup" checked={false} onChange={change} hint="Every night" />);
    const it = screen.getByRole("switch");
    fireEvent.click(it);
    fireEvent.click(it);
    expect(change).toHaveBeenCalledTimes(1);
    expect(it.getAttribute("aria-busy")).toBe("true");
    await act(async () => fail(new Error("No disk.")));
    expect(described(it)).toEqual(["Every night", "No disk."]);
    expect(it.getAttribute("aria-busy")).toBeNull();
  });
});

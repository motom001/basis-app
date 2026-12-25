// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SearchField } from "./SearchField.js";

afterEach(cleanup);

type Props = Partial<Parameters<typeof SearchField>[0]>;
function Field({ start = "", ...props }: Props & { start?: string }) {
  const [value, setValue] = useState(start);
  return <SearchField label="Search users" {...props} value={value} onChange={setValue} />;
}
const input = () => screen.getByRole<HTMLInputElement>("searchbox", { name: "Search users" });

describe("SearchField", () => {
  it("has its name, a placeholder of its own, an anchor and gives the input away", () => {
    const ref = createRef<HTMLInputElement>();
    const { container } = render(
      <Field
        placeholder="Search in name …"
        anchor="users.search"
        className="mine"
        inputRef={ref}
      />,
    );
    expect(input().placeholder).toBe("Search in name …");
    expect(ref.current).toBe(input());
    expect(container.firstElementChild?.getAttribute("data-anchor")).toBe("users.search");
    expect(container.firstElementChild?.className).toBe("ba-search mine");
    cleanup();
    render(<Field />);
    expect(input().placeholder).toBe("Search users");
  });

  it("the × is there only with something to clear, and leaves the focus in the field", () => {
    render(<Field clearText="Clear search" />);
    expect(screen.queryByRole("button")).toBeNull();
    fireEvent.change(input(), { target: { value: "ada" } });
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(input().value).toBe("");
    expect(document.activeElement).toBe(input());
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("Esc clears first; only from the empty field it reaches what is around", () => {
    const outside = vi.fn();
    render(
      <div onKeyDown={outside}>
        <Field start="ada" />
      </div>,
    );
    fireEvent.keyDown(input(), { key: "Escape" });
    expect(input().value).toBe("");
    expect(outside).not.toHaveBeenCalled();
    fireEvent.keyDown(input(), { key: "Escape" });
    expect(outside).toHaveBeenCalledOnce();
  });

  it("Esc on the × clears too and goes back to the field", () => {
    const outside = vi.fn();
    render(
      <div onKeyDown={outside}>
        <Field start="ada" clearText="Clear search" />
      </div>,
    );
    fireEvent.keyDown(screen.getByRole("button"), { key: "Escape" });
    expect(input().value).toBe("");
    expect(document.activeElement).toBe(input());
    expect(outside).not.toHaveBeenCalled();
  });

  it("Enter hands the value on; Tab stays only when it was used, never with Shift", () => {
    const enter = vi.fn();
    const tab = vi.fn(() => true);
    render(<Field start="A-1" onEnter={enter} onTab={tab} />);
    fireEvent.keyDown(input(), { key: "Enter", isComposing: true });
    expect(enter).not.toHaveBeenCalled();
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(enter).toHaveBeenCalledWith("A-1");
    // fireEvent returns false when the default was prevented.
    expect(fireEvent.keyDown(input(), { key: "Tab" })).toBe(false);
    expect(fireEvent.keyDown(input(), { key: "Tab", shiftKey: true })).toBe(true);
    tab.mockReturnValue(false);
    expect(fireEvent.keyDown(input(), { key: "Tab" })).toBe(true);
  });
});

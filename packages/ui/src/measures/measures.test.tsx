// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Table } from "../lists/Table.js";
import { FillLevel } from "./FillLevel.js";
import { Trend, type TrendPoint } from "./Trend.js";

afterEach(cleanup);

const degrees = (value: number) => `${String(value)} °C`;
const points: TrendPoint[] = [
  { at: "10:00", value: 20 },
  { at: "10:10", value: 21 },
  { at: "10:20", value: null },
  { at: "10:30", value: 23 },
];

describe("Trend", () => {
  it("shows the newest value, or the one the app measured since", () => {
    const { rerender } = render(<Trend title="Kitchen" points={points} format={degrees} />);
    expect(screen.getByText("now 23 °C")).toBeTruthy();
    rerender(<Trend title="Kitchen" points={points} format={degrees} now={24} />);
    expect(screen.getByText("now 24 °C")).toBeTruthy();
    rerender(<Trend title="Kitchen" points={points} format={degrees} now={null} />);
    expect(screen.getByText("not available")).toBeTruthy();
  });

  it("leaves a gap where nothing was measured", () => {
    const { container } = render(<Trend title="Kitchen" points={points} format={degrees} />);
    expect(container.querySelectorAll("polyline")).toHaveLength(2);
  });

  it("reads single points with the arrow keys and goes back to the value now", () => {
    render(<Trend title="Kitchen" points={points} format={degrees} />);
    const curve = screen.getByRole("slider", { name: "Kitchen: 3 values, from 20 °C to 23 °C" });
    fireEvent.keyDown(curve, { key: "ArrowLeft" });
    expect(screen.getByText("10:20: not available")).toBeTruthy();
    fireEvent.keyDown(curve, { key: "Home" });
    expect(curve.getAttribute("aria-valuetext")).toBe("10:00: 20 °C");
    fireEvent.blur(curve);
    expect(screen.getByText("now 23 °C")).toBeTruthy();
  });

  it("keeps to its range, also below zero and when every value is the same", () => {
    const heights = (values: number[], range: { from?: number; to?: number } = {}) => {
      const { container, unmount } = render(
        <Trend
          title="Outside"
          points={values.map((value, i) => ({ at: String(i), value }))}
          format={degrees}
          {...range}
        />,
      );
      const line = container.querySelector("polyline")?.getAttribute("points") ?? "";
      unmount();
      return line.split(" ").map((pair) => Number(pair.split(",")[1]));
    };
    expect(heights([0, 100], { to: 100 })).toEqual([38, 2]);
    expect(heights([-10, 0])[0]).toBe(38);
    expect(heights([0, 0])).toEqual([38, 38]);
    expect(heights([-5, -5]).every(Number.isFinite)).toBe(true);
    expect(heights([50, 200], { to: 100 })[1]).toBe(2);
  });

  it("says when there is no curve yet", () => {
    render(<Trend title="Kitchen" points={points.slice(0, 1)} format={degrees} />);
    expect(screen.queryByRole("slider")).toBeNull();
    expect(screen.getByText("The curve appears after the second value.")).toBeTruthy();
  });
});

describe("FillLevel", () => {
  it("says how full and what the marks mean", () => {
    render(
      <FillLevel
        name="Rainwater"
        share={0.25}
        shareText="25 % full"
        marks={[{ at: 0.9, tone: "warn", label: "Warning from 90 %" }]}
      />,
    );
    const bar = screen.getByRole("meter", { name: "Rainwater" });
    expect(bar.getAttribute("aria-valuenow")).toBe("25");
    expect(bar.getAttribute("aria-valuetext")).toBe("25 % full, Warning from 90 %");
  });

  it("draws no bar for what cannot be measured", () => {
    render(
      <FillLevel name="Rainwater" share={null} shareText="">
        Not measurable
      </FillLevel>,
    );
    expect(screen.queryByRole("meter")).toBeNull();
    expect(screen.getByText("Not measurable")).toBeTruthy();
  });
});

describe("Table only to read", () => {
  it("has no links, and names each column for a phone", () => {
    render(
      <Table
        label="Processes"
        columns={[
          { key: "name", title: "Name" },
          { key: "memory", title: "Memory", end: true },
        ]}
        rows={[{ key: "1", name: "node", cells: { memory: "96 MB" } }]}
        empty="Nothing runs"
      />,
    );
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("cell", { name: "node" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: /96 MB/u }).dataset["title"]).toBe("Memory");
  });
});

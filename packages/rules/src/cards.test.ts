import { describe, expect, it } from "vitest";
import { duplicateCard, insertCard, moveCard, removeCard, sentenceParts } from "./cards.js";

const lanes = { steps: ["a", "b", "c"], other: ["x"], empty: [] as string[] };

describe("sentenceParts", () => {
  it("splits a sentence at its values", () => {
    expect(sentenceParts("Give {who} the task {text}.")).toEqual([
      { text: "Give " },
      { value: "who" },
      { text: " the task " },
      { value: "text" },
      { text: "." },
    ]);
  });

  it("keeps values side by side, at the edges, and braces that hold no name", () => {
    expect(sentenceParts("{a}{b}")).toEqual([{ value: "a" }, { value: "b" }]);
    expect(sentenceParts("50 { of } it")).toEqual([{ text: "50 { of } it" }]);
    expect(sentenceParts("")).toEqual([]);
  });
});

describe("moving cards", () => {
  it("counts the target position without the moved card", () => {
    expect(moveCard(lanes, { lane: "steps", index: 0 }, { lane: "steps", index: 1 }).steps).toEqual(
      ["b", "a", "c"],
    );
    expect(moveCard(lanes, { lane: "steps", index: 2 }, { lane: "steps", index: 0 }).steps).toEqual(
      ["c", "a", "b"],
    );
  });

  it("moves into another lane, also an empty one, and past the end means the end", () => {
    const moved = moveCard(lanes, { lane: "steps", index: 1 }, { lane: "other", index: 9 });
    expect(moved).toEqual({ steps: ["a", "c"], other: ["x", "b"], empty: [] });
    expect(moveCard(lanes, { lane: "other", index: 0 }, { lane: "empty", index: 0 }).empty).toEqual(
      ["x"],
    );
  });

  it("changes nothing for a place that does not exist", () => {
    expect(moveCard(lanes, { lane: "steps", index: 7 }, { lane: "other", index: 0 })).toBe(lanes);
    expect(moveCard(lanes, { lane: "steps", index: 0 }, { lane: "toString", index: 0 })).toBe(
      lanes,
    );
    expect(removeCard(lanes, { lane: "nope", index: 0 })).toBe(lanes);
    expect(insertCard(lanes, { lane: "nope", index: 0 }, "z")).toBe(lanes);
    expect(duplicateCard(lanes, { lane: "empty", index: 0 }, (c) => c)).toBe(lanes);
  });

  it("never changes what it was given", () => {
    duplicateCard(lanes, { lane: "steps", index: 0 }, (c) => `${c}2`);
    removeCard(lanes, { lane: "steps", index: 0 });
    expect(lanes.steps).toEqual(["a", "b", "c"]);
  });
});

it("puts a copy right below", () => {
  expect(duplicateCard(lanes, { lane: "steps", index: 1 }, (c) => `${c}2`).steps).toEqual([
    "a",
    "b",
    "b2",
    "c",
  ]);
});

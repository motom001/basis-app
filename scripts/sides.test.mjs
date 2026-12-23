import { collect, loadList, sidesIn, tooMany } from "./sides.mjs";

const texts = (css) => sidesIn(css).map((f) => f.text);

describe("start and end instead of left and right", () => {
  it("adds no styles with a fixed side", () => {
    expect(tooMany(loadList(), collect())).toEqual([]);
  });

  it("finds properties and values with a fixed side", () => {
    const css = [
      ".a { margin-left: 4px; padding-right: 0 }",
      ".b { left: 0; border-left-color: red; border-top-right-radius: 2px; }",
      ".c { text-align: right; float: left; }",
    ].join("\n");
    expect(sidesIn(css).map((f) => f.line)).toEqual([1, 1, 2, 2, 2, 3, 3]);
  });

  it("counts shorthands only when right and left differ", () => {
    expect(texts(".a { padding: 0 8px 0 4px; }")).toEqual(["padding: 0 8px 0 4px"]);
    expect(texts(".a { padding: 1px 8px 2px 8px; margin: 0 4px 2px; inset: 0; }")).toEqual([]);
    expect(texts(".a { margin: 0 calc(1px + 2px) 0 calc(1px + 2px); }")).toEqual([]);
  });

  it("leaves start and end, comments, selectors and other words alone", () => {
    const css = [
      ".a { margin-inline-start: 4px; inset-inline-end: 0; text-align: start; }",
      ".left:hover { color: inherit; } /* margin-left: 1px; */",
      ".b { justify-content: left; transition: left .2s; }",
    ].join("\n");
    expect(texts(css)).toEqual([]);
  });

  it("allows an exception with a reason, not without", () => {
    expect(texts(".a { left: 0; /* side-fixed: mark on the page */ }")).toEqual([]);
    expect(texts(".a { left: 0; /* side-fixed: */ }")).toEqual(["left: 0"]);
  });

  it("compares per file", () => {
    const f = { line: 1, text: "left: 0" };
    const messages = tooMany(
      { "a.css": 1, "b.css": 2 },
      { "a.css": [f, f], "b.css": [f], "new.css": [f] },
    );
    expect(messages.map((m) => m.split(":")[0])).toEqual(["a.css", "new.css"]);
  });
});

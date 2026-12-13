import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Markdown } from "./Markdown.js";
import { parseInline, parseMarkdown, safeHref } from "./parse.js";

afterEach(cleanup);

const README = `# Omada

Lets your assistant read your **TP-Link Omada** network. It changes *nothing*.

## Setting up

1. In the controller open **Global View → Settings** and add an application:
mode **Client**, role **Viewer**.
2. Copy the **client secret**.
3. In CustosHome, open the package and set:

| Setting                   | What                                      |
| ------------------------- | ----------------------------------------: |
| Address of the controller | e.g. \`https://192.168.1.10:8043\`          |
| Client ID                 | from step 2 \\| or the page               |

4. Trust the certificate.

- [x] read only
- see [the guide](https://example.org/guide)
  - nested
`;

describe("parseMarkdown", () => {
  it("reads headings, paragraphs, ordered lists with a lazy line, tables and bullets", () => {
    const tree = parseMarkdown(README);
    expect(tree.map((b) => b.kind)).toEqual([
      "heading",
      "paragraph",
      "heading",
      "list",
      "table",
      "list",
      "list",
    ]);
    const steps = tree[3];
    expect(steps?.kind === "list" && steps.ordered && steps.items.length).toBe(3);
    const table = tree[4];
    expect(table?.kind === "table" && table.align).toEqual([null, "right"]);
    expect(table?.kind === "table" && table.rows[1]?.[1]).toEqual([
      { kind: "text", text: "from step 2 | or the page" },
    ]);
    const last = tree[5];
    expect(last?.kind === "list" && last.start).toBe(4);
  });

  it("keeps fenced code as it is and tells tight lists from loose ones", () => {
    const tree = parseMarkdown("```ts\nconst a = **1**;\n  <b>\n```\n\n- a\n\n- b\n");
    expect(tree[0]).toEqual({ kind: "code", text: "const a = **1**;\n  <b>", lang: "ts" });
    expect(tree[1]?.kind === "list" && tree[1].tight).toBe(false);
  });

  it("reads quotes, rules and setext headings, and stops at a depth", () => {
    expect(parseMarkdown("> quoted\n> more\n\n---\n\nTitle\n===").map((b) => b.kind)).toEqual([
      "quote",
      "rule",
      "heading",
    ]);
    const deep = parseMarkdown(">".repeat(50) + " deep");
    expect(JSON.stringify(deep).length).toBeLessThan(2000);
  });
});

describe("parseInline", () => {
  it("reads bold, italic, strikethrough, code and escapes", () => {
    expect(parseInline("**a** *b* _c_ ~~d~~ `e*f` \\*g\\*")).toEqual([
      { kind: "strong", children: [{ kind: "text", text: "a" }] },
      { kind: "text", text: " " },
      { kind: "em", children: [{ kind: "text", text: "b" }] },
      { kind: "text", text: " " },
      { kind: "em", children: [{ kind: "text", text: "c" }] },
      { kind: "text", text: " " },
      { kind: "del", children: [{ kind: "text", text: "d" }] },
      { kind: "text", text: " " },
      { kind: "code", text: "e*f" },
      { kind: "text", text: " *g*" },
    ]);
  });

  it("leaves snake_case words and lone stars alone", () => {
    expect(parseInline("omada_network a * b 2*3")).toEqual([
      { kind: "text", text: "omada_network a * b 2*3" },
    ]);
  });

  it("links only to http, https and mailto", () => {
    expect(
      parseInline("[x](javascript:alert(1)) [y](https://a.example/p) <mailto:a@b.example>"),
    ).toEqual([
      { kind: "text", text: "x " },
      {
        kind: "link",
        href: "https://a.example/p",
        children: [{ kind: "text", text: "y" }],
      },
      { kind: "text", text: " " },
      {
        kind: "link",
        href: "mailto:a@b.example",
        children: [{ kind: "text", text: "mailto:a@b.example" }],
      },
    ]);
    expect(safeHref("data:text/html,x")).toBeNull();
    expect(safeHref("//evil.example")).toBeNull();
    expect(safeHref("HTTPS://ok.example")).toBe("HTTPS://ok.example");
  });

  it("links bare addresses without the dot at the end of a sentence", () => {
    const parts = parseInline("See https://example.org/a.");
    expect(parts[1]).toEqual({
      kind: "link",
      href: "https://example.org/a",
      children: [{ kind: "text", text: "https://example.org/a" }],
    });
    expect(parts[2]).toEqual({ kind: "text", text: "." });
  });
});

describe("Markdown", () => {
  it("shows the README of a package as headings, list, table and code", () => {
    const { container } = render(<Markdown source={README} headingLevel={4} withoutTitle />);
    expect(screen.queryByText("Omada")).toBeNull();
    expect(screen.getByRole("heading", { level: 5, name: "Setting up" })).toBeTruthy();
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.getAllByRole("columnheader").map((c) => c.textContent)).toEqual([
      "Setting",
      "What",
    ]);
    expect(container.querySelector("ol")?.children.length).toBe(3);
    expect(container.querySelector('ol[start="4"]')).toBeTruthy();
    expect(container.querySelector("strong")?.textContent).toBe("TP-Link Omada");
    expect(container.querySelector("td code")?.textContent).toBe("https://192.168.1.10:8043");
    expect(container.textContent).not.toContain("**");
    const link = screen.getByRole("link", { name: "the guide" });
    expect(link.getAttribute("rel")).toBe("noopener noreferrer nofollow");
    expect(link.getAttribute("target")).toBe("_blank");
  });

  it("shows raw HTML as text and runs nothing", () => {
    const { container } = render(
      <Markdown
        source={
          '<script>alert(1)</script>\n\n<img src=x onerror="alert(1)">\n\n[a](javascript:alert(1)) ![p](https://img.example/p.png)'
        }
      />,
    );
    expect(container.querySelector("script, img, iframe")).toBeNull();
    expect(container.textContent).toContain("<script>alert(1)</script>");
    expect(container.querySelectorAll("a")).toHaveLength(1);
    expect(container.querySelector("a")?.getAttribute("href")).toBe("https://img.example/p.png");
  });
});

describe("Markdown on hostile input", () => {
  it("stays fast on long runs that could make a pattern backtrack", () => {
    const started = performance.now();
    safeHref("mailto:" + "!@".repeat(20_000));
    parseInline("<" + "!@!.".repeat(5_000));
    parseInline("*".repeat(5_000) + "a" + "_".repeat(5_000));
    parseMarkdown("- ".repeat(2_000) + "\n" + "[".repeat(2_000));
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  it("still links an e-mail address in angle brackets", () => {
    expect(parseInline("<a.b@c.example.org>")[0]).toEqual({
      kind: "link",
      href: "mailto:a.b@c.example.org",
      children: [{ kind: "text", text: "a.b@c.example.org" }],
    });
  });
});

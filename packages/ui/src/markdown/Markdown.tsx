import { createElement, type ReactNode } from "react";
import { parseMarkdown, type Block, type Inline } from "./parse.js";

/**
 * Markdown: shows a text that a package or an app brings along (README, CHANGELOG, help) as
 * readable text with headings, lists, tables, bold, code and links.
 *
 * Safe by construction: the text is parsed into a tree and every part becomes a React element,
 * never HTML. Raw HTML in the text stays visible as text, links work only for http, https and
 * mailto and open in a new tab without access to the page, images are not loaded.
 *
 * `headingLevel` is the level that `#` becomes on the page (default 3), deeper headings follow
 * up to h6. `withoutTitle` leaves out a first `#` heading when the page already names the text.
 */
export function Markdown({
  source,
  headingLevel = 3,
  withoutTitle = false,
  className,
}: {
  readonly source: string;
  readonly headingLevel?: 1 | 2 | 3 | 4 | 5 | 6;
  readonly withoutTitle?: boolean;
  readonly className?: string;
}) {
  let tree = parseMarkdown(source);
  const top = tree[0];
  if (withoutTitle && top?.kind === "heading" && top.level === 1) tree = tree.slice(1);
  return (
    <div className={className ? `ba-markdown ${className}` : "ba-markdown"}>
      {renderBlocks(tree, headingLevel - 1, false)}
    </div>
  );
}

function renderBlocks(blocks: readonly Block[], shift: number, tight: boolean): ReactNode[] {
  return blocks.map((block, n) => renderBlock(block, n, shift, tight));
}

function renderBlock(block: Block, key: number, shift: number, tight: boolean): ReactNode {
  switch (block.kind) {
    case "heading":
      return createElement(
        `h${Math.min(6, block.level + shift)}`,
        { key },
        renderInline(block.children),
      );
    case "paragraph":
      return tight ? (
        <span className="ba-markdown__line" key={key}>
          {renderInline(block.children)}
        </span>
      ) : (
        <p key={key}>{renderInline(block.children)}</p>
      );
    case "code":
      return (
        <pre key={key}>
          <code>{block.text}</code>
        </pre>
      );
    case "rule":
      return <hr key={key} />;
    case "quote":
      return <blockquote key={key}>{renderBlocks(block.children, shift, false)}</blockquote>;
    case "list": {
      const items = block.items.map((item, n) => (
        <li key={n}>{renderBlocks(item, shift, block.tight)}</li>
      ));
      return block.ordered ? (
        <ol key={key} start={block.start === 1 ? undefined : block.start}>
          {items}
        </ol>
      ) : (
        <ul key={key}>{items}</ul>
      );
    }
    case "table":
      return (
        <div className="ba-markdown__table" key={key}>
          <table>
            <thead>
              <tr>
                {block.head.map((cell, n) => (
                  <th key={n} style={align(block.align[n])}>
                    {renderInline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, n) => (
                    <td key={n} style={align(block.align[n])}>
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

function align(value: string | null | undefined) {
  return value ? { textAlign: value as "left" | "center" | "right" } : undefined;
}

function renderInline(parts: readonly Inline[]): ReactNode[] {
  return parts.map((part, key) => {
    switch (part.kind) {
      case "text":
        return part.text;
      case "code":
        return <code key={key}>{part.text}</code>;
      case "strong":
        return <strong key={key}>{renderInline(part.children)}</strong>;
      case "em":
        return <em key={key}>{renderInline(part.children)}</em>;
      case "del":
        return <del key={key}>{renderInline(part.children)}</del>;
      case "break":
        return <br key={key} />;
      case "link":
        return (
          <a key={key} href={part.href} target="_blank" rel="noopener noreferrer nofollow">
            {renderInline(part.children)}
          </a>
        );
    }
  });
}

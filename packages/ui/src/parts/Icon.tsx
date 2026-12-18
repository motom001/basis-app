import { createElement, type ReactNode } from "react";
import { ICON_SHAPES, type IconName } from "./icons.js";

/**
 * Icon (#415): one of the family's icons (Lucide shapes, `icons.ts`), drawn in the colour of the
 * text and as tall as the text. Always hidden from screen readers: the label beside it carries the
 * meaning. An unknown name draws nothing, so an app may pass names from its own data.
 */
export function Icon({ name, className }: { readonly name: string; readonly className?: string }) {
  const shape = isIconName(name) ? ICON_SHAPES[name] : undefined;
  if (!shape) return null;
  return (
    <svg
      className={["ba-icon", className].filter(Boolean).join(" ")}
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {shape.map(([tag, props], index): ReactNode => createElement(tag, { key: index, ...props }))}
    </svg>
  );
}

export const isIconName = (name: string): name is IconName => Object.hasOwn(ICON_SHAPES, name);

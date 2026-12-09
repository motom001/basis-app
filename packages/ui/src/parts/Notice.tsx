import type { ReactNode } from "react";
import type { Tone } from "./Tag.js";

/**
 * Notice: one calm line under an action that says what came of it ("Looked up at 20:32 · 5 new
 * versions"). Soft fill in the tone, an icon, no border. Announced politely to screen readers.
 */
export function Notice({
  tone = "info",
  children,
}: {
  readonly tone?: Exclude<Tone, "muted">;
  readonly children: ReactNode;
}) {
  return (
    <p className={`ba-notice ba-notice--${tone}`} role={tone === "bad" ? "alert" : "status"}>
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
        <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        {tone === "good" ? (
          <path d="M5 8.2 7 10.2 11 6" fill="none" stroke="currentColor" strokeWidth="1.5" />
        ) : (
          <path
            d="M8 7v4.5M8 4.6v.1"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        )}
      </svg>
      <span>{children}</span>
    </p>
  );
}

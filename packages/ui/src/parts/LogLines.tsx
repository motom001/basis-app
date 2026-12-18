import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * The log view of the family (#406), after Ablago's log (motom001/dms, web/src/werkbank/Protokoll.tsx):
 * every log of an app (the app's log, the calls of tools, the log of a package) shows its lines the same way.
 *
 * - `LogLines` and `LogLine`: first line the time (monospace, so the column stays straight), the tag (level or
 *   outcome) and the source, quiet and small; second line the message; third line who. Warnings and errors carry
 *   a bar on the left, so they stand out while scrolling.
 * - `LogFilter`, `LogSelect` and `LiveSwitch`: one compact row of choices, search and "Live".
 * - `useLive`: calls `run` every few seconds while live is on, the log is open and the tab is visible.
 */

/** Warnings and errors get a bar on the left; everything else none. */
export type LogTone = "warn" | "bad";

export interface LogLineProps {
  /** When it happened (ISO); shown as `logTime`. */
  readonly at: string;
  readonly language: string;
  /** Level or outcome, usually a small `Tag`. */
  readonly tag?: ReactNode;
  /** Where it came from: module, package, process … joined with " · ". */
  readonly source?: ReactNode;
  /** The message. */
  readonly title: ReactNode;
  /** Who, or a short addition, in a third line. */
  readonly sub?: ReactNode;
  readonly tone?: LogTone | undefined;
  readonly current?: boolean;
  /** A link (keeps the address); otherwise a button calling `onSelect`. */
  readonly href?: string;
  readonly onSelect?: () => void;
  /** Compared with `at` for the date; for tests. */
  readonly now?: Date;
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

/** The time of a line: "10:25:23" today, with the date before it on other days ("17.12., 10:25:23"). */
export function logTime(at: string, language: string, now = new Date()): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return at;
  const clock = d.toLocaleTimeString(language, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  if (sameDay(d, now)) return clock;
  const day = d.toLocaleDateString(language, {
    day: "2-digit",
    month: "2-digit",
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: "2-digit" }),
  });
  return `${day}, ${clock}`;
}

export function LogLine({
  at,
  language,
  tag,
  source,
  title,
  sub,
  tone,
  current,
  href,
  onSelect,
  now,
}: LogLineProps) {
  const className = [
    "ba-entry",
    "ba-logline",
    tone ? `ba-logline--${tone}` : "",
    current ? "ba-entry--current" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const content = (
    <>
      <span className="ba-logline__head">
        <time className="ba-logline__time" dateTime={at}>
          {logTime(at, language, now)}
        </time>
        {tag}
        {source !== undefined && <span className="ba-logline__source">{source}</span>}
      </span>
      <span className="ba-logline__title">{title}</span>
      {sub !== undefined && <span className="ba-entry__sub">{sub}</span>}
    </>
  );
  return (
    <li>
      {href ? (
        <a
          className={className}
          href={href}
          aria-current={current ? "page" : undefined}
          onClick={onSelect}
        >
          {content}
        </a>
      ) : (
        <button
          type="button"
          className={className}
          aria-current={current ? "true" : undefined}
          onClick={onSelect}
        >
          {content}
        </button>
      )}
    </li>
  );
}

/** The list around log lines: newest on top, reaching to the column's edges. */
export function LogLines({
  label,
  children,
}: {
  readonly label?: string;
  readonly children: ReactNode;
}) {
  return (
    <ul className="ba-entries ba-loglines" aria-label={label}>
      {children}
    </ul>
  );
}

/** One row of filters above a log: choices side by side, the search and "Live"; wraps when narrow. */
export function LogFilter({
  label,
  children,
}: {
  readonly label?: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="ba-logfilter" role="group" aria-label={label}>
      {children}
    </div>
  );
}

/** A choice in the filter row; the label is read out, the first option says what is chosen. */
export function LogSelect({
  label,
  value,
  onChange,
  children,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly children: ReactNode;
}) {
  const id = useId();
  return (
    <>
      <label htmlFor={id} className="ba-sr">
        {label}
      </label>
      <select
        id={id}
        className="ba-logfilter__select"
        value={value}
        onChange={(event) => {
          onChange(event.currentTarget.value);
        }}
      >
        {children}
      </select>
    </>
  );
}

/** "Live": new lines arrive on their own while it is on; a dot pulses beside it. */
export function LiveSwitch({
  label,
  on,
  onChange,
}: {
  readonly label: string;
  readonly on: boolean;
  readonly onChange: (on: boolean) => void;
}) {
  return (
    <label className={on ? "ba-live ba-live--on" : "ba-live"}>
      <input
        type="checkbox"
        checked={on}
        onChange={(event) => {
          onChange(event.currentTarget.checked);
        }}
      />
      <span className="ba-live__dot" aria-hidden="true" />
      {label}
    </label>
  );
}

/**
 * Calls `run` every `every` ms while `on` and `visible`, and not while the browser tab is hidden. `run` may change
 * from render to render; the timer keeps its pace.
 */
export function useLive(
  run: () => unknown,
  { on, visible = true, every = 2000 }: { on: boolean; visible?: boolean; every?: number },
) {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    if (!on || !visible) return;
    const timer = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState !== "hidden")
        void latest.current();
    }, every);
    return () => {
      clearInterval(timer);
    };
  }, [on, visible, every]);
}

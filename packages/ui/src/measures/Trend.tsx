import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

/**
 * Trend (after Ablago's Kurve in System health, #723): a name, the value now and a small curve of the time
 * before. It knows nothing about what it shows: the app gives points, unit and range.
 *
 * A single line, so no legend: the name says what it is. Where nothing was measured the line has a gap.
 * Mouse, finger and arrow keys read a single point; its time and value stand in the place of the value now.
 */
export interface TrendPoint {
  /** When, as people read it: "10:42", "Monday". */
  readonly at: string;
  /** `null` where nothing was measured: the line has a gap there. */
  readonly value: number | null;
}

export interface TrendTexts {
  /** Before the newest value, with "{value}". */
  readonly now: string;
  /** One point, with "{at}" and "{value}". */
  readonly point: string;
  /** Instead of a value that was not measured. */
  readonly missing: string;
  /** Instead of the curve while there are fewer than two values. */
  readonly tooFew: string;
  /** What the curve shows, for screen readers, with "{title}", "{count}", "{min}" and "{max}". */
  readonly summary: string;
}
export const TREND_TEXTS_EN: TrendTexts = {
  now: "now {value}",
  point: "{at}: {value}",
  missing: "not available",
  tooFew: "The curve appears after the second value.",
  summary: "{title}: {count} values, from {min} to {max}",
};
export const TREND_TEXTS_DE: TrendTexts = {
  now: "jetzt {value}",
  point: "{at}: {value}",
  missing: "nicht verfügbar",
  tooFew: "Die Kurve erscheint nach dem zweiten Wert.",
  summary: "{title}: {count} Werte, von {min} bis {max}",
};

export interface TrendProps {
  readonly title: string;
  /** Oldest first. */
  readonly points: readonly TrendPoint[];
  /** A value with its unit, as people read it: "21.5 °C". */
  readonly format: (value: number) => string;
  /** The value now, when it is newer than the last point; `null` when it cannot be measured. */
  readonly now?: number | null | undefined;
  /** Bottom of the curve; default 0, or the lowest value when one is below 0. */
  readonly from?: number | undefined;
  /** Top of the curve, such as 100 for percent; default a little above the highest value. */
  readonly to?: number | undefined;
  /** Below the curve, such as what the value is a share of. */
  readonly children?: ReactNode;
  readonly texts?: TrendTexts | undefined;
  readonly className?: string | undefined;
}

const WIDTH = 240;
const HEIGHT = 40;
/** Room for half the line at top and bottom. */
const EDGE = 2;

const fill = (text: string, values: Readonly<Record<string, string>>) =>
  text.replace(/\{(\w+)\}/gu, (whole, key: string) => values[key] ?? whole);

/** The pieces of the line between the gaps, as `points` of an SVG polyline. */
function piecesOf(
  values: readonly (number | null)[],
  x: (index: number) => number,
  y: (value: number) => number,
): string[] {
  const pieces: string[][] = [[]];
  values.forEach((value, index) => {
    if (value === null) pieces.push([]);
    else pieces.at(-1)?.push(`${x(index).toFixed(1)},${y(value).toFixed(1)}`);
  });
  return (
    pieces
      .filter((piece) => piece.length > 0)
      // A value alone between two gaps is a dot: a line of no length with round ends.
      .map((piece) => (piece.length === 1 ? [...piece, ...piece] : piece).join(" "))
  );
}

export function Trend({
  title,
  points,
  format,
  now,
  from,
  to,
  children,
  texts = TREND_TEXTS_EN,
  className,
}: TrendProps) {
  const [read, setRead] = useState<number | null>(null);
  const values = points.map((point) => point.value);
  const known = values.filter((value): value is number => value !== null);
  const last = points.length - 1;
  const chosen = read === null ? undefined : points[Math.min(read, last)];
  const say = (value: number | null | undefined) =>
    value === null || value === undefined ? texts.missing : format(value);
  const pointText = (point: TrendPoint) =>
    fill(texts.point, { at: point.at, value: say(point.value) });
  const newest = now === undefined ? points[last]?.value : now;

  const lowest = Math.min(...known);
  const highest = Math.max(...known);
  const bottom = from ?? Math.min(0, lowest);
  const top = to ?? (highest + (highest - bottom) * 0.15 || bottom + 1);
  const x = (index: number) => (index / Math.max(1, last)) * WIDTH;
  const y = (value: number) => {
    const share = Math.min(1, Math.max(0, (value - bottom) / (top - bottom || 1)));
    return HEIGHT - EDGE - share * (HEIGHT - 2 * EDGE);
  };

  const follow = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width === 0) return;
    const share = (event.clientX - box.left) / box.width;
    setRead(Math.min(last, Math.max(0, Math.round(share * last))));
  };
  const keys = (event: KeyboardEvent<HTMLElement>) => {
    const at = Math.min(read ?? last, last);
    const next = {
      ArrowLeft: Math.max(0, at - 1),
      ArrowDown: Math.max(0, at - 1),
      ArrowRight: Math.min(last, at + 1),
      ArrowUp: Math.min(last, at + 1),
      Home: 0,
      End: last,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setRead(next);
  };
  const away = () => setRead(null);

  return (
    <div className={["ba-trend", className].filter(Boolean).join(" ")}>
      <div className="ba-trend__head">
        <h3>{title}</h3>
        <span className="ba-trend__now" data-missing={!chosen && newest == null ? "" : undefined}>
          {chosen
            ? pointText(chosen)
            : newest == null
              ? texts.missing
              : fill(texts.now, { value: format(newest) })}
        </span>
      </div>
      {known.length < 2 ? (
        <p className="ba-trend__few">{texts.tooFew}</p>
      ) : (
        <div
          className="ba-trend__plot"
          // A slider over the points: arrow keys go through them, and a screen reader says each one.
          role="slider"
          tabIndex={0}
          aria-label={fill(texts.summary, {
            title,
            count: String(known.length),
            min: format(lowest),
            max: format(highest),
          })}
          aria-valuemin={0}
          aria-valuemax={last}
          aria-valuenow={Math.min(read ?? last, last)}
          aria-valuetext={pointText(chosen ?? (points[last] as TrendPoint))}
          onPointerDown={follow}
          onPointerMove={follow}
          onPointerLeave={away}
          onPointerCancel={away}
          onKeyDown={keys}
          onBlur={away}
        >
          <svg
            viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <line
              className="ba-trend__ground"
              x1={0}
              x2={WIDTH}
              y1={HEIGHT - 0.5}
              y2={HEIGHT - 0.5}
            />
            {chosen && (
              <line
                className="ba-trend__here"
                x1={x(Math.min(read ?? last, last))}
                x2={x(Math.min(read ?? last, last))}
                y1={0}
                y2={HEIGHT}
              />
            )}
            {piecesOf(values, x, y).map((piece) => (
              <polyline key={piece} points={piece} />
            ))}
          </svg>
        </div>
      )}
      {children && <div className="ba-trend__more">{children}</div>}
    </div>
  );
}

/** Several trends side by side as a quick overview; below each other where there is little room. */
export function Trends({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string | undefined;
}) {
  return <div className={["ba-trends", className].filter(Boolean).join(" ")}>{children}</div>;
}

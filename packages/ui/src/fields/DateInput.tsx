import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Button } from "../parts/Button.js";
import { Icon } from "../parts/Icon.js";
import { useFloating, useOutsidePress } from "../menu/useFloating.js";
import {
  addMonths,
  dayFor,
  dayForKey,
  isDay,
  monthOf,
  readShort,
  shortDate,
  today,
  weekOfRow,
  weeksOf,
  type DatePrecision,
} from "./calendar.js";
import type { FieldLink } from "./Field.js";

/**
 * Date field with a calendar that shows the week numbers (after Ablago's Datum, #621).
 *
 * - Typing stays as it is: day, month and year in the browser's own date field, Tab goes on.
 * - A click into the field shows the calendar without taking the focus. The button, or Alt and the arrow
 *   down, opens it with the focus inside: arrows, Home, End, Page Up and Down move, Enter picks, Esc closes.
 * - `precision="month"` or `"year"`: people type "04/2028" or "2028", and the value is the last day of it
 *   (`stands="first"`: the first). What cannot be read goes out as typed, so your check can say so.
 */
export interface DateTexts {
  readonly open: string;
  readonly calendar: string;
  readonly back: string;
  readonly on: string;
  readonly today: string;
  /** Head of the column with the week numbers, short. */
  readonly week: string;
  /** For screen readers, with "{week}". */
  readonly weekNumber: string;
  readonly monthHint: string;
  readonly yearHint: string;
}

export const DATE_TEXTS_EN: DateTexts = {
  open: "Open calendar",
  calendar: "Calendar",
  back: "Previous month",
  on: "Next month",
  today: "Today",
  week: "Wk",
  weekNumber: "Week {week}",
  monthHint: "MM/YYYY",
  yearHint: "YYYY",
};
export const DATE_TEXTS_DE: DateTexts = {
  open: "Kalender öffnen",
  calendar: "Kalender",
  back: "Voriger Monat",
  on: "Nächster Monat",
  today: "Heute",
  week: "KW",
  weekNumber: "Kalenderwoche {week}",
  monthHint: "MM/JJJJ",
  yearHint: "JJJJ",
};

export interface DateInputProps extends Partial<FieldLink> {
  /** A day such as "2027-03-14", or empty. */
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** Language of the calendar, such as "de". */
  readonly locale: string;
  readonly precision?: DatePrecision | undefined;
  /** The day a whole month or year stands for. Default: its last. */
  readonly stands?: "first" | "last" | undefined;
  readonly min?: string | undefined;
  readonly max?: string | undefined;
  /** 1 = Monday … 7 = Sunday. */
  readonly weekStart?: number | undefined;
  readonly disabled?: boolean | undefined;
  /** Name of the field where no label belongs to it. */
  readonly "aria-label"?: string | undefined;
  readonly texts?: DateTexts | undefined;
  readonly className?: string | undefined;
}

export function DateInput({
  value,
  onChange,
  locale,
  precision = "day",
  stands = "last",
  min,
  max,
  weekStart = 1,
  disabled,
  texts = DATE_TEXTS_EN,
  className,
  ...link
}: DateInputProps) {
  const box = useRef<HTMLSpanElement>(null);
  const input = useRef<HTMLInputElement>(null);
  // "look": shown beside the typing. "inside": the focus is in it.
  const [open, setOpen] = useState<"" | "look" | "inside">("");
  const short = useShort(value, onChange, precision, stands, texts);

  const close = () => {
    setOpen("");
    input.current?.focus();
  };
  const keys = (event: KeyboardEvent) => {
    if (event.altKey && event.key === "ArrowDown") {
      event.preventDefault();
      setOpen("inside");
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen("");
    } else if (event.key === "Tab") setOpen("");
  };
  const { "aria-labelledby": _label, ...rest } = link;
  return (
    <span ref={box} className={["ba-date", className].filter(Boolean).join(" ")}>
      <input
        {...rest}
        {...(short ?? {
          type: "date",
          value,
          min,
          max,
          onChange: (event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value),
        })}
        ref={input}
        className="ba-input"
        disabled={disabled}
        onPointerDown={(event) => {
          if (event.pointerType === "mouse" && !disabled && !open) setOpen("look");
        }}
        onKeyDown={keys}
      />
      <button
        type="button"
        className="ba-date__open"
        aria-label={texts.open}
        title={texts.open}
        aria-haspopup="dialog"
        aria-expanded={open !== ""}
        disabled={disabled}
        onClick={() => setOpen(open === "inside" ? "" : "inside")}
      >
        <Icon name="calendar" />
      </button>
      {open && (
        <Calendar
          value={value}
          locale={locale}
          min={min}
          max={max}
          weekStart={weekStart}
          inside={open === "inside"}
          anchor={() => box.current}
          texts={texts}
          onPick={(day) => {
            onChange(dayFor(day, precision, stands));
            close();
          }}
          onClose={close}
          onLeave={() => setOpen("")}
        />
      )}
    </span>
  );
}

/** Typing a month or a year: the text stays as typed while it means the same value. Null for whole days. */
function useShort(
  value: string,
  onChange: (value: string) => void,
  precision: DatePrecision,
  stands: "first" | "last",
  texts: DateTexts,
) {
  const [typed, setTyped] = useState(() => shortDate(value, precision));
  const latest = useRef(typed);
  latest.current = typed;
  // Only a value from outside replaces what stands in the field.
  useEffect(() => {
    const now = latest.current;
    if ((readShort(now, precision, stands) ?? now.trim()) !== value)
      setTyped(shortDate(value, precision));
  }, [value, precision, stands]);
  if (precision === "day") return null;
  return {
    type: "text",
    inputMode: "numeric" as const,
    autoComplete: "off",
    placeholder: precision === "year" ? texts.yearHint : texts.monthHint,
    value: typed,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      const next = event.target.value;
      setTyped(next);
      onChange(readShort(next, precision, stands) ?? next.trim());
    },
    onBlur: () => {
      const day = readShort(typed, precision, stands);
      if (day) setTyped(shortDate(day, precision));
    },
  };
}

function Calendar({
  value,
  locale,
  min,
  max,
  weekStart,
  inside,
  anchor,
  texts,
  onPick,
  onClose,
  onLeave,
}: {
  readonly value: string;
  readonly locale: string;
  readonly min: string | undefined;
  readonly max: string | undefined;
  readonly weekStart: number;
  readonly inside: boolean;
  readonly anchor: () => HTMLElement | null;
  readonly texts: DateTexts;
  readonly onPick: (day: string) => void;
  readonly onClose: () => void;
  readonly onLeave: () => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const now = today();
  const [active, setActive] = useState(isDay(value) ? value : now);
  const [month, setMonth] = useState(monthOf(active));
  const weeks = weeksOf(month, weekStart);
  useFloating(layer, anchor, "start", undefined, weeks.length);
  useOutsidePress(layer, anchor, onLeave);

  // It follows what is typed.
  useEffect(() => {
    if (!isDay(value)) return;
    setActive(value);
    setMonth(monthOf(value));
  }, [value]);
  useEffect(() => {
    if (inside) layer.current?.querySelector<HTMLElement>(`[data-day="${active}"]`)?.focus();
  }, [inside, active]);

  const allowed = (day: string) => (!min || day >= min) && (!max || day <= max);
  const show = (options: Intl.DateTimeFormatOptions, day: string) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(
      new Date(`${day}T12:00:00Z`),
    );
  const title = show({ month: "long", year: "numeric" }, `${month}-01`);
  const keys = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    const day = (event.target as HTMLElement).dataset.day;
    const to = day && dayForKey(event.key, day, weekStart, event.shiftKey);
    if (!to) return;
    event.preventDefault();
    setActive(to);
    setMonth(monthOf(to));
  };
  const turn = (count: number) => setMonth(monthOf(addMonths(`${month}-01`, count)));
  // One day is reachable with Tab: the active one, or the first of the month someone turned to.
  const stop = monthOf(active) === month ? active : `${month}-01`;

  return (
    <div ref={layer} className="ba-floating">
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the keys move between the days inside */}
      <div
        role="dialog"
        aria-label={texts.calendar}
        className="ba-floating__box ba-calendar"
        onKeyDown={keys}
        // The focus stays in the field while somebody only looks.
        onMouseDown={(event) => event.preventDefault()}
      >
        <div className="ba-calendar__head">
          <Turn label={texts.back} onClick={() => turn(-1)}>
            <Icon name="chevron-left" />
          </Turn>
          <span aria-live="polite">{title}</span>
          <Turn label={texts.on} onClick={() => turn(1)}>
            <Icon name="chevron-right" />
          </Turn>
        </div>
        <table role="grid" aria-label={title}>
          <thead>
            <tr>
              <th scope="col">
                <abbr title={texts.weekNumber.replace("{week}", "").trim()}>{texts.week}</abbr>
              </th>
              {weeks[0]?.map((day) => (
                <th key={day} scope="col">
                  <abbr title={show({ weekday: "long" }, day)}>
                    {show({ weekday: "short" }, day).replace(".", "")}
                  </abbr>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week[0]}>
                <th scope="row">
                  <span aria-hidden="true">{weekOfRow(week)}</span>
                  <span className="ba-sr">
                    {texts.weekNumber.replace("{week}", String(weekOfRow(week)))}
                  </span>
                </th>
                {week.map((day) => (
                  <td key={day} role="gridcell" aria-selected={day === value}>
                    <button
                      type="button"
                      className="ba-calendar__day"
                      data-day={day}
                      data-other={monthOf(day) === month ? undefined : ""}
                      tabIndex={day === stop ? 0 : -1}
                      aria-label={show(
                        { weekday: "long", day: "numeric", month: "long", year: "numeric" },
                        day,
                      )}
                      aria-current={day === now ? "date" : undefined}
                      aria-disabled={allowed(day) ? undefined : true}
                      onClick={() => {
                        if (allowed(day)) onPick(day);
                      }}
                    >
                      {Number(day.slice(8))}
                    </button>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="ba-calendar__foot">
          <Button small disabled={!allowed(now)} onClick={() => onPick(now)}>
            {texts.today}
          </Button>
        </div>
      </div>
    </div>
  );
}

const Turn = ({
  label,
  onClick,
  children,
}: {
  readonly label: string;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) => (
  <button
    type="button"
    className="ba-calendar__turn"
    aria-label={label}
    title={label}
    onClick={onClick}
  >
    {children}
  </button>
);

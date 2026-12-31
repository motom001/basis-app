import type { FieldLink } from "./Field.js";

/**
 * A number with its unit (after Ablago's Einheit, #621): a period ("3 months") and a percentage ("19 %").
 * The number stays the text people type; `readPercent` and `readCount` turn it into a number when you check
 * or save. Inside a `Field` the label belongs to the number.
 */
export type PeriodUnit = "day" | "week" | "month" | "year";

export interface Period {
  /** As typed. */
  readonly count: string;
  readonly unit: PeriodUnit;
}

export interface PeriodTexts {
  /** Name of the choice of a unit. */
  readonly unit: string;
  /** Each unit for one and for several. */
  readonly units: Readonly<Record<PeriodUnit, readonly [one: string, several: string]>>;
}

export const PERIOD_TEXTS_EN: PeriodTexts = {
  unit: "Unit",
  units: {
    day: ["day", "days"],
    week: ["week", "weeks"],
    month: ["month", "months"],
    year: ["year", "years"],
  },
};
export const PERIOD_TEXTS_DE: PeriodTexts = {
  unit: "Einheit",
  units: {
    day: ["Tag", "Tage"],
    week: ["Woche", "Wochen"],
    month: ["Monat", "Monate"],
    year: ["Jahr", "Jahre"],
  },
};

interface Shared extends Partial<FieldLink> {
  readonly disabled?: boolean | undefined;
  /** Name of the number where no label belongs to it. */
  readonly "aria-label"?: string | undefined;
  readonly className?: string | undefined;
}

const names = (...all: (string | undefined)[]) => all.filter(Boolean).join(" ");

/** A whole number, or null: not one. */
export const readCount = (typed: string): number | null =>
  /^\d+$/u.test(typed.trim()) ? Number(typed.trim()) : null;

/** "19", "19 %", "7,5" or "7.5%"; null: not a number. */
export function readPercent(typed: string): number | null {
  const plain = typed.replaceAll(/\s/gu, "").replace(/%$/u, "").replace(",", ".");
  return /^-?\d+(?:\.\d+)?$/u.test(plain) ? Number(plain) : null;
}

export function PeriodInput({
  value,
  onChange,
  units = ["day", "week", "month", "year"],
  disabled,
  texts = PERIOD_TEXTS_EN,
  className,
  "aria-labelledby": _label,
  ...link
}: Shared & {
  readonly value: Period;
  readonly onChange: (value: Period) => void;
  /** Which units to offer. */
  readonly units?: readonly PeriodUnit[] | undefined;
  readonly texts?: PeriodTexts | undefined;
}) {
  const form = readCount(value.count) === 1 ? 0 : 1;
  return (
    <span className={names("ba-unit", className)}>
      <input
        {...link}
        className="ba-input"
        inputMode="numeric"
        autoComplete="off"
        value={value.count}
        disabled={disabled}
        onChange={(event) => onChange({ ...value, count: event.target.value })}
      />
      <select
        className="ba-input"
        aria-label={texts.unit}
        value={value.unit}
        disabled={disabled}
        onChange={(event) => onChange({ ...value, unit: event.target.value as PeriodUnit })}
      >
        {units.map((unit) => (
          <option key={unit} value={unit}>
            {texts.units[unit][form]}
          </option>
        ))}
      </select>
    </span>
  );
}

export function PercentInput({
  value,
  onChange,
  disabled,
  className,
  "aria-labelledby": _label,
  ...link
}: Shared & {
  /** As typed. */
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  return (
    <span className={names("ba-unit", className)}>
      <input
        {...link}
        className="ba-input"
        inputMode="decimal"
        autoComplete="off"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
      <span aria-hidden="true">%</span>
    </span>
  );
}

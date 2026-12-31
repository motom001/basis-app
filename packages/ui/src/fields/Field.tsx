import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";
import { Icon } from "../parts/Icon.js";

/**
 * Field frame (after Ablago's Feld, #619): puts around one input what every field needs. The label is
 * tied to the input, the error stands right below it, where the eye is, and the hint after that.
 *
 * - `Field`: the label above the input (text, number, list, several lines).
 * - `CheckField`: one check mark with its label beside it.
 * - `FieldGroup`: several inputs under one label.
 * - `ReadOnlyField`: a value that cannot be changed here, and why.
 */
export interface FieldTexts {
  /** After the label of a field people may leave empty. */
  readonly optional: string;
}

export const FIELD_TEXTS_EN: FieldTexts = { optional: "(optional)" };
export const FIELD_TEXTS_DE: FieldTexts = { optional: "(optional)" };

/** What the input gets from the frame. */
export interface FieldLink {
  readonly id: string;
  /** The label, for a control that is no plain input and names itself, such as `Picker`. */
  readonly "aria-labelledby": string;
  readonly "aria-describedby"?: string | undefined;
  readonly "aria-invalid"?: true | undefined;
}

type InputElement = ReactElement<{
  readonly id?: string | undefined;
  readonly "aria-labelledby"?: string | undefined;
  readonly "aria-describedby"?: string | undefined;
  readonly "aria-invalid"?: unknown;
}>;

/** One element that gets the link as props, or a function that passes it on itself. */
export type FieldInput = InputElement | ((link: FieldLink) => ReactNode);

interface Shared {
  /** Visible name of the field: short, without a colon. */
  readonly label: ReactNode;
  /** A lasting explanation below the input. */
  readonly hint?: ReactNode | undefined;
  /** What is wrong and how to put it right; empty means no error. */
  readonly error?: ReactNode | undefined;
  /** Right behind the label but not part of its name, such as a "?" to the manual. */
  readonly help?: ReactNode | undefined;
  /** Marks a field people may leave empty. Needed is the normal case and gets no mark. */
  readonly optional?: boolean | undefined;
  /** The label is for screen readers only: the surroundings already show what the input is for. */
  readonly hideLabel?: boolean | undefined;
  /** At the right end of the label's line, not part of its name. */
  readonly extra?: ReactNode | undefined;
  readonly texts?: FieldTexts | undefined;
  readonly className?: string | undefined;
}

export interface FieldProps extends Shared {
  /** Id of the input; without it the one of the element, else a new one. */
  readonly id?: string | undefined;
  readonly children: FieldInput;
}

const classes = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");
const there = (node: ReactNode) =>
  node !== undefined && node !== null && node !== false && node !== "";

function useLink({ hint, error }: Pick<Shared, "hint" | "error">, own?: string, about?: string) {
  const base = useId();
  const id = own ?? `${base}i`;
  const ids = { label: `${id}-label`, hint: `${id}-hint`, error: `${id}-error` };
  const describedBy = classes(about, there(error) && ids.error, there(hint) && ids.hint);
  const link: FieldLink = {
    id,
    "aria-labelledby": ids.label,
    ...(describedBy && { "aria-describedby": describedBy }),
    ...(there(error) && { "aria-invalid": true as const }),
  };
  return { link, ids };
}

/** The frame around an input element: its own id and description stay. */
function useInput(input: FieldInput, id: string | undefined, shared: Shared) {
  const own = typeof input !== "function" && isValidElement(input) ? input.props : undefined;
  const { link, ids } = useLink(shared, id ?? own?.id, own?.["aria-describedby"]);
  const { "aria-labelledby": labelledBy, ...plain } = link;
  const drawn =
    typeof input === "function"
      ? input(link)
      : cloneElement(input, {
          ...plain,
          // A plain input has its <label>.
          ...(typeof input.type !== "string" && { "aria-labelledby": labelledBy }),
          "aria-invalid": link["aria-invalid"] ?? own?.["aria-invalid"],
        });
  return { link, ids, drawn };
}

function Head({
  label,
  help,
  optional,
  hideLabel,
  extra,
  texts = FIELD_TEXTS_EN,
  htmlFor,
  textId,
}: Shared & { readonly htmlFor?: string; readonly textId: string }) {
  const name = (
    <>
      {label}
      {optional && <span className="ba-field__optional"> {texts.optional}</span>}
    </>
  );
  const look = hideLabel ? "ba-sr" : "ba-field__label";
  const text = htmlFor ? (
    <label id={textId} htmlFor={htmlFor} className={look}>
      {name}
    </label>
  ) : (
    <span id={textId} className={look}>
      {name}
    </span>
  );
  if (hideLabel) return text;
  return (
    <div className="ba-field__head">
      {text}
      {help}
      {extra && <span className="ba-field__extra">{extra}</span>}
    </div>
  );
}

/** Error first, then the hint, the way they are read out. The error's place is always there, so a new one is announced. */
function Below({
  hint,
  error,
  ids,
}: Pick<Shared, "hint" | "error"> & {
  readonly ids: { readonly hint: string; readonly error: string };
}) {
  return (
    <>
      <p id={ids.error} className="ba-field__error" aria-live="polite">
        {there(error) && (
          <>
            <Icon name="triangle-alert" />
            <span>{error}</span>
          </>
        )}
      </p>
      {there(hint) && (
        <div id={ids.hint} className="ba-field__hint">
          {hint}
        </div>
      )}
    </>
  );
}

export function Field({ id, children, ...shared }: FieldProps) {
  const { link, ids, drawn } = useInput(children, id, shared);
  return (
    <div className={classes("ba-field", shared.className)} data-invalid={link["aria-invalid"]}>
      <Head {...shared} htmlFor={link.id} textId={ids.label} />
      {drawn}
      <Below hint={shared.hint} error={shared.error} ids={ids} />
    </div>
  );
}

/** One check mark: a choice or an option. For something that is on or off take `Switch`. */
export function CheckField({ id, children, ...shared }: FieldProps) {
  const { link, ids, drawn } = useInput(children, id, shared);
  return (
    <div
      className={classes("ba-field ba-field--check", shared.className)}
      data-invalid={link["aria-invalid"]}
    >
      <div className="ba-field__line">
        {drawn}
        <Head {...shared} htmlFor={link.id} textId={ids.label} />
      </div>
      <Below hint={shared.hint} error={shared.error} ids={ids} />
    </div>
  );
}

/** Several inputs under one label, each with a label of its own. */
export function FieldGroup({ children, ...shared }: Shared & { readonly children: ReactNode }) {
  const { link, ids } = useLink(shared);
  return (
    <div
      role="group"
      aria-labelledby={ids.label}
      aria-describedby={link["aria-describedby"]}
      className={classes("ba-field", shared.className)}
      data-invalid={link["aria-invalid"]}
    >
      <Head {...shared} textId={ids.label} />
      <div className="ba-field__group">{children}</div>
      <Below hint={shared.hint} error={shared.error} ids={ids} />
    </div>
  );
}

/** A value that cannot be changed here: worked out, protected, or without the right to edit it. */
export function ReadOnlyField({
  label,
  help,
  why,
  icon = "lock",
  className,
  children,
}: Pick<Shared, "label" | "help" | "className"> & {
  /** Where the value comes from, or why it cannot be changed here. */
  readonly why?: ReactNode | undefined;
  /** Name of the icon before `why`. */
  readonly icon?: string | undefined;
  /** The value as it is shown; empty shows "–". */
  readonly children?: ReactNode;
}) {
  const id = useId();
  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={there(why) ? `${id}-why` : undefined}
      className={classes("ba-field", className)}
    >
      <Head label={label} help={help} textId={`${id}-label`} />
      <div className="ba-field__value">{there(children) ? children : "–"}</div>
      {there(why) && (
        <p id={`${id}-why`} className="ba-field__hint ba-field__why">
          <Icon name={icon} />
          <span>{why}</span>
        </p>
      )}
    </div>
  );
}

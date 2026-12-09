import type { ButtonHTMLAttributes, ReactNode } from "react";

/**
 * Button (after Ablago's Knopf, #968, #1210): blue is the main action, green only "+ …", everything
 * else has a border; danger looks like a secondary button with an icon on the page and turns red
 * on hover and focus. `busy` keeps the width and shows a spinner; `link` has no frame.
 */
export type ButtonKind = "primary" | "create" | "secondary" | "danger" | "link";

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> {
  readonly kind?: ButtonKind;
  readonly small?: boolean;
  /** Something runs: the label stays (invisible) for the width, a spinner shows instead. */
  readonly busy?: boolean;
  /** Text for screen readers while busy, e.g. "Running …". */
  readonly busyText?: string;
  /** An icon before the label (danger buttons always have one). */
  readonly icon?: ReactNode;
  readonly className?: string | undefined;
  readonly children?: ReactNode;
}

export function Button({
  kind = "secondary",
  small,
  busy,
  busyText,
  icon,
  className,
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  const classes = ["ba-button", `ba-button--${kind}`, small ? "ba-button--small" : "", className]
    .filter(Boolean)
    .join(" ");
  return (
    <button
      {...rest}
      type={type}
      className={classes}
      data-button={kind}
      aria-busy={busy || undefined}
      disabled={rest.disabled === true || busy === true}
    >
      <span className="ba-button__label">
        {icon}
        {children}
      </span>
      {busy && (
        <span className="ba-button__busy">
          <span className="ba-spinner" aria-hidden="true" />
          {busyText && <span className="ba-sr">{busyText}</span>}
        </span>
      )}
    </button>
  );
}

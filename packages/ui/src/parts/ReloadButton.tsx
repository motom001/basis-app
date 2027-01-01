import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { buttonLook } from "./ActionButton.js";
import { Icon } from "./Icon.js";

/**
 * ReloadButton (after Ablago's "Neu laden"): fetches again what the person is looking at, such as a
 * folder, a view or a whole dashboard. Where there is little room only the arrow is left. While it
 * loads the arrow turns, and it always ends its round, so it comes to rest the way it started.
 */
export interface ReloadButtonTexts {
  readonly reload: string;
  /** For screen readers while it loads. */
  readonly busy: string;
  /** For an error without a text of its own. */
  readonly error: string;
}

export const RELOAD_BUTTON_TEXTS_EN: ReloadButtonTexts = {
  reload: "Reload",
  busy: "Loading …",
  error: "That could not be loaded. Please try again.",
};

export const RELOAD_BUTTON_TEXTS_DE: ReloadButtonTexts = {
  reload: "Neu laden",
  busy: "Lädt …",
  error: "Das ließ sich nicht laden. Bitte noch einmal versuchen.",
};

export interface ReloadButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "onClick" | "children" | "className" | "type" | "aria-label"
> {
  /** Fetches again. While its promise runs the arrow turns; an error it throws stands below. */
  readonly onReload: () => unknown;
  /** Something loads that the button did not start itself. */
  readonly busy?: boolean | undefined;
  /**
   * `true`: only the arrow. `"auto"` (default): only the arrow where the room is narrow, which is the
   * head of a list (`ListHead`) or the nearest `.ba-reload-room` around it. `false`: always with the word.
   */
  readonly short?: boolean | "auto" | undefined;
  /** What exactly is fetched again ("Check every card again"): tooltip, and the name of the short form. */
  readonly hint?: string | undefined;
  readonly texts?: ReloadButtonTexts | undefined;
}

/** The click with its state and error; the tile shows the error elsewhere than the button. */
export function useReload(onReload: (() => unknown) | undefined, errorText: string) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const taken = useRef(false);
  const reload = async () => {
    if (taken.current || !onReload) return;
    taken.current = true;
    setError(null);
    setRunning(true);
    try {
      await onReload();
    } catch (cause) {
      setError((cause instanceof Error && cause.message) || errorText);
    } finally {
      taken.current = false;
      setRunning(false);
    }
  };
  return { running, error, reload };
}

/** What went wrong, below the button or in the tile; read out when it appears. */
export const ReloadError = ({ id, text }: { readonly id: string; readonly text: string | null }) =>
  text && (
    <span id={id} role="alert" className="ba-result ba-result--bad">
      <Icon name="triangle-alert" className="ba-result__icon" />
      <span>{text}</span>
    </span>
  );

/** The bare button, without the line for an error. */
export function ReloadControl({
  onReload,
  busy = false,
  short = "auto",
  hint,
  texts = RELOAD_BUTTON_TEXTS_EN,
  title,
  ...rest
}: ReloadButtonProps) {
  // Goes on after the loading until the round is complete; also shows that something very quick happened.
  const [turning, setTurning] = useState(busy);
  useEffect(() => {
    if (busy) setTurning(true);
  }, [busy]);
  const look = buttonLook({
    small: true,
    className: `ba-reload${short === true ? " ba-action--icon ba-reload--short" : short === "auto" ? " ba-reload--auto" : ""}`,
  });
  return (
    <button
      {...rest}
      {...look}
      type="button"
      title={title ?? hint ?? (short === false ? undefined : texts.reload)}
      aria-label={short === true ? (hint ?? texts.reload) : undefined}
      // Stays reachable while it loads, or it would lose the keyboard focus.
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      onClick={() => {
        if (!busy) void onReload();
      }}
    >
      <span
        className="ba-reload__arrow"
        data-turning={turning || busy || undefined}
        onAnimationIteration={() => {
          if (!busy) setTurning(false);
        }}
      >
        <Icon name="rotate-cw" />
      </span>
      {short !== true && <span className="ba-reload__word">{texts.reload}</span>}
      {busy && <span className="ba-sr">{texts.busy}</span>}
    </button>
  );
}

export function ReloadButton({
  onReload,
  busy,
  texts = RELOAD_BUTTON_TEXTS_EN,
  ...rest
}: ReloadButtonProps): ReactNode {
  const id = useId();
  const { running, error, reload } = useReload(onReload, texts.error);
  return (
    <>
      <ReloadControl
        {...rest}
        texts={texts}
        busy={running || busy === true}
        onReload={reload}
        aria-describedby={error ? id : rest["aria-describedby"]}
      />
      <ReloadError id={id} text={error} />
    </>
  );
}

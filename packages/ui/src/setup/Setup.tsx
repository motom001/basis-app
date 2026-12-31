import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
  cloneElement,
} from "react";
import { Button } from "../parts/Button.js";
import { Icon } from "../parts/Icon.js";
import { StepActions, StepFoot } from "../parts/StepActions.js";
import { StepBar, type StepBarStep } from "../parts/StepBar.js";
import type { RunStatus, SetupFlow, SetupState } from "./flow.js";
import { SETUP_TEXTS_EN, type SetupTexts } from "./texts.js";

/**
 * The look of an app's setup (#524, from Ablago): one card at the top of the page with the step bar, the title, what
 * the step asks for, and "Back" and "Continue" always in the same place. The app brings its own steps; the general ones
 * are in `steps.tsx`. Needs `parts.css` and `setup.css`, no Workbench and no account.
 *
 * There are no save buttons inside a step: "Continue" takes over everything that is visible, also suggestions nobody
 * changed. What stays empty stays empty; there are no hidden defaults.
 */

interface WithTexts {
  readonly texts?: SetupTexts | undefined;
}

/** The state of a flow, drawn anew on every change. */
export function useSetup<A, Step extends string, Stage extends string, Secrets>(
  flow: SetupFlow<A, Step, Stage, Secrets>,
): SetupState<A, Step, Stage> {
  return useSyncExternalStore(flow.subscribe, flow.get, flow.get);
}

export interface SetupFrameProps extends WithTexts {
  /** The app's mark or name above everything. */
  readonly brand: ReactNode;
  /** The steps this setup has, in order; leave out those it does not show. */
  readonly steps: readonly StepBarStep[];
  readonly current: string;
  readonly title: ReactNode;
  readonly lead?: ReactNode | undefined;
  /** The page of the manual for this step. */
  readonly helpHref?: string | undefined;
  /** Next to the help link, such as "Load a setup file". */
  readonly aside?: ReactNode | undefined;
  /** Above the title, such as the errors of a file. */
  readonly notice?: ReactNode | undefined;
  readonly children: ReactNode;
}

export function SetupFrame({
  brand,
  steps,
  current,
  title,
  lead,
  helpHref,
  aside,
  notice,
  children,
  texts = SETUP_TEXTS_EN,
}: SetupFrameProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const page = useRef<HTMLElement>(null);
  const [foot, setFoot] = useState<HTMLElement | null>(null);
  const shown = useRef(current);
  // Every step begins at the top of the page (#540), also when the app draws a new frame for it; a field that already
  // took the focus stays in sight.
  useLayoutEffect(() => {
    page.current?.scrollIntoView?.({ block: "start" });
    const active = document.activeElement;
    if (active?.matches("input, select, textarea") && page.current?.contains(active))
      active.scrollIntoView?.({ block: "nearest" });
  }, [current]);
  // A new step: the keyboard and the screen reader begin at its title, unless a field took the focus.
  useEffect(() => {
    if (shown.current === current) return;
    shown.current = current;
    const active = document.activeElement;
    if (active && active !== document.body && active.matches("input, select, textarea")) return;
    heading.current?.focus({ preventScroll: true });
  }, [current]);
  return (
    <main ref={page} className="ba-setup">
      <div className="ba-setup__card">
        <div className="ba-setup__brand">{brand}</div>
        <div className="ba-setup__top">
          <p className="ba-setup__progress">
            {texts.progress(steps.findIndex((s) => s.id === current) + 1, steps.length)}
          </p>
          <div className="ba-setup__aside">
            {aside}
            {helpHref && (
              <a href={helpHref} target="_blank" rel="noreferrer" aria-label={texts.helpNewTab}>
                {texts.help}
              </a>
            )}
          </div>
        </div>
        <StepBar steps={steps} current={current} texts={texts} />
        {notice}
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        {lead && <p className="ba-setup__lead">{lead}</p>}
        <StepFoot value={foot}>{children}</StepFoot>
        <div ref={setFoot} className="ba-setup__foot ba-step-foot" />
      </div>
    </main>
  );
}

export interface SetupFormProps extends WithTexts {
  /** "Continue". What it throws stands above the buttons. */
  readonly onNext: () => void | Promise<void>;
  readonly onBack?: (() => void) | undefined;
  /** Another word than "Continue", such as "Set up now". */
  readonly nextLabel?: string | undefined;
  readonly disabled?: boolean | undefined;
  /** The step is changed while the run waits after an error: the buttons lead back to it. */
  readonly changing?: boolean | undefined;
  readonly children?: ReactNode | undefined;
}

/** The content of a step with its buttons in the foot of the card; Enter is "Continue". */
export function SetupForm({
  onNext,
  onBack,
  nextLabel,
  disabled = false,
  changing = false,
  children,
  texts = SETUP_TEXTS_EN,
}: SetupFormProps) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  const next = async () => {
    if (busy || disabled) return;
    setBusy(true);
    setError(undefined);
    try {
      await onNext();
    } catch (e) {
      if (here.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (here.current) setBusy(false);
    }
  };
  return (
    <form
      id={id}
      className="ba-setup__form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void next();
      }}
    >
      {children}
      <StepActions
        hint={
          error && (
            <p className="ba-setup__error" role="alert">
              {error}
            </p>
          )
        }
      >
        {onBack && (
          <Button onClick={onBack} disabled={busy}>
            {changing ? texts.backToRun : texts.back}
          </Button>
        )}
        <Button
          kind="primary"
          type="submit"
          form={id}
          busy={busy}
          busyText={texts.checking}
          disabled={disabled}
        >
          {nextLabel ?? (changing ? texts.applyAndRetry : texts.next)}
        </Button>
      </StepActions>
    </form>
  );
}

/** Why a step does not fit, on top of it. */
export function SetupProblems({
  list,
  texts = SETUP_TEXTS_EN,
}: WithTexts & { readonly list?: readonly string[] | undefined }) {
  if (!list?.length) return null;
  return (
    <div className="ba-setup__problems" role="status">
      <p>
        <strong>{texts.problems}</strong>
      </p>
      <ul>
        {list.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </div>
  );
}

/** A labelled field with a hint, a tick when it fits, and what is wrong right below it. */
export function SetupField({
  label,
  hint,
  error,
  fits,
  children,
  texts = SETUP_TEXTS_EN,
}: WithTexts & {
  readonly label: string;
  readonly hint?: ReactNode | undefined;
  readonly error?: string | undefined;
  readonly fits?: boolean | undefined;
  /** One input, select or textarea; it gets its id and what describes it. */
  readonly children: ReactElement<{
    id?: string | undefined;
    "aria-describedby"?: string | undefined;
    "aria-invalid"?: boolean | undefined;
  }>;
}) {
  const id = useId();
  const field = children.props.id ?? `${id}-field`;
  const about = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className="ba-setup__field">
      <div className="ba-setup__label">
        <label htmlFor={field}>{label}</label>
        {fits && !error && (
          <span className="ba-setup__fits">
            <Icon name="check" />
            <span className="ba-sr">{texts.fits}</span>
          </span>
        )}
      </div>
      {cloneElement(children, {
        id: field,
        "aria-describedby": about || undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {hint && (
        <p id={`${id}-hint`} className="ba-setup__hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="ba-setup__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export interface SetupChoiceOption<Value extends string> {
  readonly value: Value;
  readonly label: ReactNode;
  readonly text?: ReactNode | undefined;
  /** Language of the label, when it is not the page's. */
  readonly lang?: string | undefined;
}

/** One question with its answers as cards; nothing is chosen until the person or the app does. */
export function SetupChoice<Value extends string>({
  legend,
  hideLegend = false,
  hint,
  options,
  value,
  onChange,
}: {
  readonly legend: ReactNode;
  /** The title of the step already asks it: only for screen readers. */
  readonly hideLegend?: boolean | undefined;
  readonly hint?: ReactNode | undefined;
  readonly options: ReadonlyArray<SetupChoiceOption<Value>>;
  readonly value: Value | null;
  readonly onChange: (value: Value) => void;
}) {
  const id = useId();
  return (
    <fieldset className="ba-setup__choice" aria-describedby={hint ? `${id}-hint` : undefined}>
      <legend className={hideLegend ? "ba-sr" : undefined}>{legend}</legend>
      <div className="ba-setup__cards">
        {options.map((o) => (
          <label key={o.value} className="ba-setup__option" lang={o.lang}>
            <input
              type="radio"
              name={id}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
            />
            <span>
              <strong>{o.label}</strong>
              {o.text && <span className="ba-setup__option-text">{o.text}</span>}
            </span>
          </label>
        ))}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="ba-setup__hint">
          {hint}
        </p>
      )}
    </fieldset>
  );
}

/** One part of the summary with "Change". */
export function SetupSummaryPart({
  title,
  onChange,
  problems,
  children,
  texts = SETUP_TEXTS_EN,
}: WithTexts & {
  readonly title: string;
  readonly onChange: () => void;
  readonly problems?: readonly string[] | undefined;
  readonly children: ReactNode;
}) {
  const bad = !!problems?.length;
  return (
    <section className={`ba-setup__part${bad ? " ba-setup__part--bad" : ""}`} aria-label={title}>
      <div className="ba-setup__part-head">
        <h2>{title}</h2>
        <Button kind="link" onClick={onChange}>
          {texts.change}
          <span className="ba-sr">: {title}</span>
        </Button>
      </div>
      <div className="ba-setup__part-body">{children}</div>
      {bad && (
        <ul className="ba-setup__error">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** What runs after "Set up now", stage by stage; what was not chosen does not show. */
export function SetupRun<Stage extends string>({
  run,
  label,
  onRetry,
  onChange,
  onlyChange,
  texts = SETUP_TEXTS_EN,
}: WithTexts & {
  readonly run: RunStatus<Stage>;
  readonly label: (stage: Stage) => ReactNode;
  readonly onRetry: () => void;
  /** Opens the step a failed stage depends on; null when no answer can help. */
  readonly onChange: (stage: Stage) => (() => void) | null;
  /**
   * The words of the button when only another answer helps, such as "Look at it and confirm": it then stands alone,
   * without "Try again". Without words both show.
   */
  readonly onlyChange?: ((stage: Stage) => string | undefined) | undefined;
}) {
  const stages = (Object.keys(run.stages) as Stage[]).filter(
    (s) => run.stages[s].state !== "skipped",
  );
  const failed = stages.some((s) => run.stages[s].state === "failed");
  const waiting = stages.some((s) => run.stages[s].state === "waiting");
  return (
    <>
      <ol className="ba-setup__run" aria-live="polite">
        {stages.map((s) => {
          const { state, message, progress } = run.stages[s];
          const change = state === "failed" ? onChange(s) : null;
          const only = change ? onlyChange?.(s) : undefined;
          return (
            <li
              key={s}
              className={`ba-setup__stage ba-setup__stage--${state}`}
              aria-busy={state === "running" || undefined}
            >
              <span className="ba-setup__mark" aria-hidden="true">
                {state === "running" ? (
                  <span className="ba-spinner" />
                ) : state === "done" ? (
                  <Icon name="check" />
                ) : state === "failed" ? (
                  <Icon name="triangle-alert" />
                ) : (
                  "·"
                )}
              </span>
              <div>
                <p>
                  {label(s)}
                  <span className="ba-sr">: {texts.state[state]}</span>
                </p>
                {progress && (
                  // Not read out for every package; the bar tells who asks.
                  <div className="ba-setup__stage-progress" aria-live="off">
                    <p className="ba-setup__hint">{progress.text}</p>
                    <progress
                      aria-label={progress.text}
                      value={progress.value}
                      max={progress.max}
                    />
                  </div>
                )}
                {message && (
                  <p className={state === "failed" ? "ba-setup__error" : "ba-setup__hint"}>
                    {message}
                  </p>
                )}
                {state === "failed" && (
                  <div className="ba-setup__buttons ba-setup__buttons--start">
                    {change && (
                      <Button kind={only ? "primary" : "secondary"} onClick={change}>
                        {only ?? texts.change}
                      </Button>
                    )}
                    {!only && (
                      <Button kind="primary" onClick={onRetry}>
                        {texts.tryAgain}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {failed && waiting && <p className="ba-setup__hint">{texts.restWaits}</p>}
    </>
  );
}

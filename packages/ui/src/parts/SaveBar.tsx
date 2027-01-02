import {
  isValidElement,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { ask as askInWindow } from "../question/ask.js";
import { guardLeaving, isLeaving } from "./leave.js";
import { ActionButton, type ActionButtonProps, type ActionButtonTexts } from "./ActionButton.js";

/**
 * SaveBar (after Ablago's Speicherleiste, #370, #1210): one pattern for every form that creates or
 * edits something. It sticks to the bottom of the form while scrolling. On the left a fixed place
 * for "… delete", in the middle the state ("Unsaved changes"), on the right "Discard" and the main
 * button that names the item ("Save area", "Create user").
 *
 *   const draft = useDraft(saved, current, { reset: () => setCurrent(saved), close: toList });
 *   <form onSubmit={save} onKeyDown={draft.onKeyDown}>
 *     …
 *     <SaveBar draft={draft} item="Number sequence" texts={SAVE_BAR_TEXTS_EN} />
 *   </form>
 *
 * The button "Discard" acts without asking (its name says what it does); Esc in the form asks as
 * soon as something would be lost. With unsaved changes a link, the back button and closing the page ask too.
 */
export interface SaveBarTexts {
  readonly save: string;
  readonly create: string;
  /** `{item}` stands for the item, e.g. "Save {item}". */
  readonly saveItem: string;
  readonly createItem: string;
  readonly saving: string;
  readonly creating: string;
  readonly discardChanges: string;
  readonly discardDraft: string;
  /** Hint on "Discard changes". */
  readonly resetHint: string;
  /** Hint on "Discard draft". */
  readonly backHint: string;
  readonly nothingChanged: string;
  readonly unsaved: string;
  /** The question Esc asks before something is lost. */
  readonly askDiscardChanges: string;
  readonly askDiscardDraft: string;
  readonly askChangesText: string;
  readonly askDraftText: string;
  /** What leaving the page means; without it `askChangesText` and `askDraftText`. */
  readonly askLeaveText?: string;
  readonly askYes: string;
  readonly askNo: string;
}

export const SAVE_BAR_TEXTS_EN: SaveBarTexts = {
  save: "Save",
  create: "Create",
  saveItem: "Save {item}",
  createItem: "Create {item}",
  saving: "Saving …",
  creating: "Creating …",
  discardChanges: "Discard changes",
  discardDraft: "Discard draft",
  resetHint: "Reset fields to the saved state (Esc)",
  backHint: "Create nothing and go back to the list (Esc)",
  nothingChanged: "Nothing changed",
  unsaved: "Unsaved changes",
  askDiscardChanges: "Discard changes?",
  askDiscardDraft: "Discard draft?",
  askChangesText: "The fields go back to the saved state.",
  askDraftText: "What you entered will not be created.",
  askLeaveText: "You are leaving the page. What you entered is not saved yet.",
  askYes: "Discard",
  askNo: "Keep editing",
};

export const SAVE_BAR_TEXTS_DE: SaveBarTexts = {
  save: "Speichern",
  create: "Anlegen",
  saveItem: "{item} speichern",
  createItem: "{item} anlegen",
  saving: "Speichere …",
  creating: "Lege an …",
  discardChanges: "Änderungen verwerfen",
  discardDraft: "Entwurf verwerfen",
  resetHint: "Felder auf den gespeicherten Stand zurücksetzen (Esc)",
  backHint: "Nichts anlegen und zurück zur Liste (Esc)",
  nothingChanged: "Nichts geändert",
  unsaved: "Ungespeicherte Änderungen",
  askDiscardChanges: "Änderungen verwerfen?",
  askDiscardDraft: "Entwurf verwerfen?",
  askChangesText: "Die Felder gehen auf den gespeicherten Stand zurück.",
  askDraftText: "Was du eingegeben hast, wird nicht angelegt.",
  askLeaveText: "Du verlässt die Seite. Was du eingegeben hast, ist noch nicht gespeichert.",
  askYes: "Verwerfen",
  askNo: "Weiter bearbeiten",
};

/** A question before something is lost; resolves to true when the person agrees. */
export interface DiscardQuestion {
  readonly title: string;
  readonly text: string;
  readonly yes: string;
  readonly no: string;
}
export type Ask = (question: DiscardQuestion) => boolean | Promise<boolean>;

export interface Draft {
  /** The form creates something new instead of editing what exists. */
  readonly isNew: boolean;
  /** The draft differs from the saved state. */
  readonly changed: boolean;
  /** Discard: a new item closes (back to the list), an existing one goes back to the saved state. */
  discard(trigger?: "button" | "esc"): Promise<void>;
  /** For `onKeyDown` of the form: Esc discards. */
  onKeyDown(event: KeyboardEvent): void;
  /** Set by the SaveBar: where the form stands on the page. */
  readonly placeRef?: RefObject<HTMLElement | null>;
}

/** Same state, whatever the order of keys in objects. */
export function sameState(a: unknown, b: unknown): boolean {
  return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
}

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sorted((value as Record<string, unknown>)[key])]),
    );
  return value;
}

export type DiscardStep = "nothing" | "close" | "reset";

/** What "Discard" does, and whether it asks first: only Esc asks, and only when something would be lost. */
export function discardStep(
  state: { readonly isNew: boolean; readonly changed: boolean },
  trigger: "button" | "esc",
): { readonly step: DiscardStep; readonly ask: boolean } {
  if (state.isNew) return { step: "close", ask: trigger === "esc" && state.changed };
  if (!state.changed) return { step: "nothing", ask: false };
  return { step: "reset", ask: trigger === "esc" };
}

export function useDraft<T>(
  saved: T,
  current: T,
  options: {
    readonly isNew?: boolean;
    /** Back to the saved state. */
    readonly reset: () => void;
    /** Leave a new draft, e.g. go back to the list; without it a new draft is reset. */
    readonly close?: () => void;
    /** Asks before something is lost; default the window of `ask()`. */
    readonly ask?: Ask;
    readonly texts?: SaveBarTexts;
    /** Off: the form counts as unchanged (e.g. read only). */
    readonly off?: boolean;
    /** Off: the app has a guard of its own; leaving the page does not ask through this one. */
    readonly leaveGuard?: boolean;
  },
): Draft {
  const isNew = options.isNew === true;
  const changed = options.off !== true && !sameState(saved, current);
  const texts = options.texts ?? SAVE_BAR_TEXTS_EN;
  const placeRef = useRef<HTMLElement>(null);
  const askDiscard = (why?: string) =>
    (options.ask ?? askInWindow)({
      title: isNew ? texts.askDiscardDraft : texts.askDiscardChanges,
      text: why ?? (isNew ? texts.askDraftText : texts.askChangesText),
      yes: texts.askYes,
      no: texts.askNo,
    });
  useLeaveGuard(changed && options.leaveGuard !== false, {
    ask: () => askDiscard(texts.askLeaveText),
    placeRef,
  });
  async function discard(trigger: "button" | "esc" = "button") {
    const { step, ask } = discardStep({ isNew, changed }, trigger);
    if (step === "nothing") return;
    if (ask && !(await askDiscard())) return;
    if (step === "close" && options.close) options.close();
    else options.reset();
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape" || event.defaultPrevented || event.nativeEvent.isComposing) return;
    // A dialog opened from the form closes itself with Esc; the draft stays.
    const dialog = event.target instanceof Element ? event.target.closest("dialog") : null;
    if (dialog && !dialog.contains(event.currentTarget)) return;
    event.preventDefault();
    void discard("esc");
  }
  return { isNew, changed, discard, onKeyDown, placeRef };
}

/**
 * With unsaved changes the browser asks before the page is closed or reloaded. With `inApp` a link and the
 * back button within the app ask too.
 */
export function useLeaveGuard(
  changed: boolean,
  inApp?: {
    readonly ask: () => boolean | Promise<boolean>;
    /** Something inside the form. */
    readonly placeRef?: RefObject<HTMLElement | null>;
  },
): void {
  const ref = useRef(changed);
  ref.current = changed;
  const latest = useRef(inApp);
  latest.current = inApp;
  const asks = inApp !== undefined;
  useEffect(() => {
    if (!changed || typeof window === "undefined") return;
    const guard = (event: BeforeUnloadEvent) => {
      if (!ref.current || isLeaving()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    const stop = asks
      ? guardLeaving({
          ask: () => latest.current?.ask() ?? true,
          place: () => latest.current?.placeRef?.current,
        })
      : undefined;
    return () => {
      window.removeEventListener("beforeunload", guard);
      stop?.();
    };
  }, [changed, asks]);
}

/**
 * True while the bar reaches into the room a fixed corner button keeps at the right edge of the
 * window (`--ba-assistant-room`, set by the Workbench's assistant). Only then does the bar leave
 * that room free; a bar in a column away from the edge keeps its buttons flush with the fields.
 */
export function useAtWindowEdge(ref: { readonly current: HTMLElement | null }): boolean {
  const [atEdge, setAtEdge] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof window === "undefined") return;
    const measure = () => {
      const room = parseFloat(getComputedStyle(element).getPropertyValue("--ba-assistant-room"));
      const right = element.getBoundingClientRect().right;
      setAtEdge(room > 0 && right > document.documentElement.clientWidth - room);
    };
    measure();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : undefined;
    observer?.observe(element);
    observer?.observe(document.documentElement);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [ref]);
  return atEdge;
}

/** "… delete" at its fixed place: on a phone only the icon shows, the name stays. */
export interface SaveBarRemove<Answer = unknown> extends Pick<
  ActionButtonProps<Answer>,
  "confirm" | "locked"
> {
  /** With the item: "Delete number sequence". */
  readonly label: string;
  readonly icon: ReactNode;
  /** After the question; with a promise the button shows "Running …" and an error. */
  readonly onClick: (answer?: Answer) => unknown;
}

const isRemove = <Answer,>(
  remove: ReactNode | SaveBarRemove<Answer>,
): remove is SaveBarRemove<Answer> =>
  typeof remove === "object" && remove !== null && !isValidElement(remove) && "label" in remove;

const fill = (text: string, item: string) => text.replace("{item}", item);

/** Labels and state of the two buttons and the status line. */
export function saveBarState(
  state: {
    readonly isNew: boolean;
    readonly changed: boolean;
    readonly busy?: boolean | undefined;
    readonly invalid?: boolean | undefined;
    readonly savable?: boolean | undefined;
  },
  texts: SaveBarTexts,
  item?: string,
) {
  const label = item
    ? fill(state.isNew ? texts.createItem : texts.saveItem, item)
    : state.isNew
      ? texts.create
      : texts.save;
  return {
    main: {
      label,
      busyLabel: state.isNew ? texts.creating : texts.saving,
      active:
        state.busy !== true &&
        state.invalid !== true &&
        (state.isNew || state.changed || state.savable === true),
    },
    discard: state.isNew
      ? { label: texts.discardDraft, active: state.busy !== true, hint: texts.backHint }
      : {
          label: texts.discardChanges,
          active: state.busy !== true && state.changed,
          hint: state.changed ? texts.resetHint : texts.nothingChanged,
        },
    status: state.changed && !state.isNew ? texts.unsaved : "",
  };
}

export function SaveBar<Answer = unknown>({
  draft,
  item,
  texts = SAVE_BAR_TEXTS_EN,
  busy,
  invalid,
  savable,
  onSave,
  remove,
  extra,
  message,
  mainLabel,
  form,
  readOnly,
  buttonTexts,
  className,
  anchor,
}: {
  readonly draft: Draft;
  /** Named in the main button: "Save {item}". */
  readonly item?: string;
  readonly texts?: SaveBarTexts;
  /** Saving runs. */
  readonly busy?: boolean;
  /** The input is clearly invalid: the main button is off. */
  readonly invalid?: boolean;
  /** The main button is on even without a change (e.g. take over defaults the first time). */
  readonly savable?: boolean;
  /** Without it the main button submits the surrounding form. */
  readonly onSave?: () => unknown;
  /** The fixed place on the left for "… delete": as data, or an element of your own. */
  readonly remove?: ReactNode | SaveBarRemove<Answer>;
  /** More buttons on the right, before "Discard". */
  readonly extra?: ReactNode;
  /** A message instead of the state, e.g. "Saved." or an error. */
  readonly message?: { readonly tone: "good" | "bad"; readonly text: string };
  /** An own label for the main button (rare). */
  readonly mainLabel?: string;
  /** Id of the form when the bar stands outside it. */
  readonly form?: string;
  /** Only reading: only "… delete" and the state, no discard and save. */
  readonly readOnly?: boolean;
  /** Texts of the buttons themselves: "Running …", "Why locked?". */
  readonly buttonTexts?: ActionButtonTexts;
  readonly className?: string;
  /** Target for tours (`data-anchor`). */
  readonly anchor?: string;
}) {
  const state = saveBarState(
    { isNew: draft.isNew, changed: draft.changed, busy, invalid, savable },
    texts,
    item,
  );
  const bar = useRef<HTMLDivElement>(null);
  const atEdge = useAtWindowEdge(bar);
  const { placeRef } = draft;
  useEffect(() => {
    if (!placeRef) return;
    placeRef.current = bar.current;
    return () => {
      placeRef.current = null;
    };
  }, [placeRef]);
  return (
    <div
      ref={bar}
      className={["ba-savebar", atEdge && "ba-savebar--at-edge", className]
        .filter(Boolean)
        .join(" ")}
      data-anchor={anchor}
    >
      {isRemove<Answer>(remove) ? (
        <ActionButton<Answer>
          kind="danger"
          className="ba-savebar__delete"
          icon={remove.icon}
          title={remove.label}
          confirm={remove.confirm}
          locked={remove.locked}
          texts={buttonTexts}
          onClick={(_event, answer) => remove.onClick(answer)}
        >
          <span className="ba-savebar__delete-text">{remove.label}</span>
        </ActionButton>
      ) : (
        remove && <div className="ba-savebar__remove">{remove}</div>
      )}
      <span
        className={`ba-savebar__status${message?.tone === "bad" ? " ba-savebar__status--bad" : ""}`}
        role="status"
      >
        {message?.text ?? state.status}
      </span>
      {readOnly !== true && (
        <div className="ba-savebar__buttons">
          {extra}
          <ActionButton
            className="ba-savebar__discard"
            locked={!state.discard.active}
            title={state.discard.active ? state.discard.hint : undefined}
            texts={buttonTexts}
            onClick={() => void draft.discard()}
          >
            {state.discard.label}
          </ActionButton>
          <ActionButton
            kind="primary"
            type={onSave ? "button" : "submit"}
            form={onSave ? undefined : form}
            locked={!state.main.active && busy !== true}
            busy={busy === true}
            busyText={state.main.busyLabel}
            texts={buttonTexts}
            onClick={onSave && (() => onSave())}
          >
            {mainLabel ?? state.main.label}
          </ActionButton>
        </div>
      )}
    </div>
  );
}

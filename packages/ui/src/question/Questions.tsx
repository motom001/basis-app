import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Field, FIELD_TEXTS_EN, type FieldTexts } from "../fields/Field.js";
import { Button } from "../parts/Button.js";
import { buttonLook } from "../parts/ActionButton.js";
import { fits, showQuestions, type Answer, type OpenQuestion } from "./ask.js";

/** The words of the window itself; everything else comes with the question. */
export interface QuestionTexts extends FieldTexts {
  readonly cancel: string;
  readonly ok: string;
  /** With "{word}". */
  readonly type: string;
  readonly reason: string;
  readonly note: string;
  /** For an error without a text of its own. */
  readonly error: string;
}

export const QUESTION_TEXTS_EN: QuestionTexts = {
  ...FIELD_TEXTS_EN,
  cancel: "Cancel",
  ok: "Got it",
  type: "To confirm, type “{word}”",
  reason: "Reason",
  note: "Note",
  error: "That did not work. Please try again.",
};

export const QUESTION_TEXTS_DE: QuestionTexts = {
  optional: "(optional)",
  cancel: "Abbrechen",
  ok: "Verstanden",
  type: "Zum Bestätigen „{word}“ eintippen",
  reason: "Grund",
  note: "Anmerkung",
  error: "Das hat nicht geklappt. Bitte noch einmal versuchen.",
};

/** Shows what `ask()`, `askReason()` and `tell()` say. Once in the app, near its root. */
export function Questions({ texts = QUESTION_TEXTS_EN }: { readonly texts?: QuestionTexts }) {
  const [waiting, setWaiting] = useState<readonly OpenQuestion[]>([]);
  const latest = useRef(waiting);
  latest.current = waiting;
  useEffect(() => {
    const stop = showQuestions((open) => setWaiting((all) => [...all, open]));
    return () => {
      stop();
      // Nobody can answer any more: that is a no.
      for (const open of latest.current) open.settle(false);
    };
  }, []);
  const [now] = waiting;
  const count = useRef(0);
  if (!now) return null;
  return (
    <QuestionWindow
      key={count.current}
      open={now}
      texts={texts}
      onAnswer={(answer) => {
        count.current += 1;
        setWaiting((all) => all.filter((one) => one !== now));
        now.settle(answer);
      }}
    />
  );
}

function QuestionWindow({
  open: { question },
  texts,
  onAnswer,
}: {
  readonly open: OpenQuestion;
  readonly texts: QuestionTexts;
  readonly onAnswer: (answer: Answer) => void;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [typed, setTyped] = useState("");
  const [reason, setReason] = useState(question.reason ?? question.reasons?.[0]?.id ?? "");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const { title, text, danger, tells, instead, typeToConfirm, reasons } = question;
  const allowed = !typeToConfirm || fits(typed, typeToConfirm);

  useEffect(() => {
    const own = box.current;
    const before = document.activeElement;
    if (own && !own.open) {
      if (typeof own.showModal === "function") own.showModal();
      else own.setAttribute("open", "");
    }
    // The word to type, else the safe button when something is lost, so that Enter destroys nothing.
    own?.querySelector<HTMLElement>("[data-first]")?.focus();
    return () => {
      if (own?.open && typeof own.close === "function") own.close();
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, []);

  const first = (yes: boolean) => ({
    "data-first": typeToConfirm === undefined && yes ? "" : undefined,
  });
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (allowed) onAnswer(reasons ? { id: reason, note: note.trim() } : true);
  };
  const milder = async () => {
    setError("");
    try {
      await instead?.run();
      onAnswer(false);
    } catch (failed) {
      setError((failed instanceof Error && failed.message) || texts.error);
    }
  };

  return (
    <dialog
      ref={box}
      className="ba-question"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={`${id}t`}
      aria-describedby={text ? `${id}x` : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onAnswer(false);
      }}
    >
      <form onSubmit={send}>
        <h2 id={`${id}t`} className="ba-question__title">
          {title}
        </h2>
        {text && (
          <div id={`${id}x`} className="ba-question__text">
            {text}
          </div>
        )}
        {reasons && (
          <>
            <Field label={texts.reason}>
              <select value={reason} onChange={(event) => setReason(event.target.value)}>
                {reasons.map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={texts.note} optional texts={texts}>
              <input value={note} onChange={(event) => setNote(event.target.value)} />
            </Field>
          </>
        )}
        {typeToConfirm && (
          <Field label={texts.type.replace("{word}", typeToConfirm)}>
            <input
              data-first=""
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
        )}
        <p className="ba-field__error" aria-live="polite">
          {error}
        </p>
        <div className="ba-question__buttons">
          {!tells && (
            <Button {...first(danger === true)} onClick={() => onAnswer(false)}>
              {question.no ?? texts.cancel}
            </Button>
          )}
          {instead && <Button onClick={() => void milder()}>{instead.label}</Button>}
          <button
            type="submit"
            {...buttonLook({ kind: danger ? "decision" : "primary" })}
            {...first(!danger)}
            disabled={!allowed}
          >
            {question.yes ?? texts.ok}
          </button>
        </div>
      </form>
    </dialog>
  );
}

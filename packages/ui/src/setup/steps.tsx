import { useId, useRef, useState, type ReactNode } from "react";
import { Button } from "../parts/Button.js";
import { SetupChoice, SetupField, SetupForm } from "./Setup.js";
import { SETUP_TEXTS_EN, type SetupTexts } from "./texts.js";

/**
 * The general steps of a setup (#524, from Ablago): language, setup code, new or from a backup, your account, and the
 * setup file. Each is the content of a `SetupFrame`; the app does the work behind it (`onNext`, `check` …) and may
 * replace every word.
 */

interface WithTexts {
  readonly texts?: SetupTexts | undefined;
}

/** First step: in which language? Each one is named in itself, so everybody finds theirs. */
export function LanguageStep({
  languages,
  value,
  onNext,
  hint,
  texts = SETUP_TEXTS_EN,
}: WithTexts & {
  /** Code and own name, such as `{ code: "de", name: "Deutsch" }`. */
  readonly languages: ReadonlyArray<{ readonly code: string; readonly name: string }>;
  readonly value: string;
  readonly onNext: (language: string) => void | Promise<void>;
  readonly hint?: ReactNode | undefined;
}) {
  const [chosen, setChosen] = useState(value);
  return (
    <SetupForm onNext={() => onNext(chosen)} texts={texts}>
      <SetupChoice
        legend={texts.language}
        hideLegend
        hint={hint}
        options={languages.map((l) => ({ value: l.code, label: l.name, lang: l.code }))}
        value={chosen}
        onChange={setChosen}
      />
    </SetupForm>
  );
}

function CodeField({
  value,
  onChange,
  error,
  texts,
}: {
  readonly value: string;
  readonly onChange: (code: string) => void;
  readonly error?: string | undefined;
  readonly texts: SetupTexts;
}) {
  return (
    <SetupField label={texts.code} error={error} texts={texts}>
      <input
        className="ba-setup__code"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="XXXX-XXXX-XXXX"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        required
      />
    </SetupField>
  );
}

/** The setup code (`SetupCode` of `@basis-app/server`). `check` throws with the reason when it is not right. */
export function SetupCodeStep({
  check,
  onBack,
  file = "SETUP_CODE",
  where,
  texts = SETUP_TEXTS_EN,
}: WithTexts & {
  readonly check: (code: string) => Promise<void>;
  readonly onBack?: (() => void) | undefined;
  /** Name of the file with the code. */
  readonly file?: string | undefined;
  /** The app's own words on where the code stands. */
  readonly where?: ReactNode | undefined;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  return (
    <SetupForm
      onNext={async () => {
        setError(undefined);
        try {
          await check(code.trim());
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
        }
      }}
      onBack={onBack}
      disabled={!code.trim()}
      texts={texts}
    >
      {where ?? (
        <p>
          {texts.codeInLog} {texts.codeInFile(file)}
        </p>
      )}
      <CodeField value={code} onChange={setCode} error={error} texts={texts} />
      <p className="ba-setup__hint">{texts.codeAfter}</p>
    </SetupForm>
  );
}

/**
 * The code asked for later, inside any step: the first minutes without a code are over and this browser has no pass.
 * The step stays as it is, no answer is lost; after the right code the person clicks "Continue" once more.
 */
export function SetupCodeAsk({
  asked,
  check,
  file = "SETUP_CODE",
  where,
  texts = SETUP_TEXTS_EN,
}: WithTexts & {
  /** The server refused a request because the code is missing. */
  readonly asked: boolean;
  readonly check: (code: string) => Promise<void>;
  readonly file?: string | undefined;
  readonly where?: ReactNode | undefined;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [thanks, setThanks] = useState(false);
  if (!asked)
    return thanks ? (
      <p className="ba-setup__good" role="status">
        {texts.codeThanks}
      </p>
    ) : null;
  const use = async () => {
    if (busy || !code.trim()) return;
    setBusy(true);
    setError(undefined);
    try {
      await check(code.trim());
      setThanks(true);
      setCode("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="ba-setup__problems"
      role="alert"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void use();
      }}
    >
      <p>
        <strong>{texts.codeAsk}</strong>
      </p>
      <p>{texts.codeAskLead}</p>
      {where ?? (
        <p>
          {texts.codeInLog} {texts.codeInFile(file)}
        </p>
      )}
      <CodeField value={code} onChange={setCode} error={error} texts={texts} />
      <div className="ba-setup__buttons">
        <Button
          kind="primary"
          type="submit"
          busy={busy}
          busyText={texts.checking}
          disabled={!code.trim()}
        >
          {texts.codeUse}
        </Button>
      </div>
    </form>
  );
}

/** Two ways as cards: set up new, or restore from a backup. */
export function StartStep({
  onNew,
  onBackup,
  texts = SETUP_TEXTS_EN,
}: WithTexts & { readonly onNew: () => void; readonly onBackup: () => void }) {
  const way = (onClick: () => void, title: string, text: string) => (
    <button type="button" className="ba-setup__way" onClick={onClick}>
      <strong>{title}</strong>
      <span className="ba-setup__option-text">{text}</span>
    </button>
  );
  return (
    <div className="ba-setup__cards">
      {way(onNew, texts.startNew, texts.startNewLead)}
      {way(onBackup, texts.startBackup, texts.startBackupLead)}
    </div>
  );
}

export interface AccountAnswers {
  readonly name: string;
  readonly email: string;
}

/**
 * Your account: name, e-mail address and password of the person who sets the app up. The password is checked while
 * typing; only the field that does not fit is marked, and "Continue" jumps to it. Give it to `flow.secrets`, never to
 * the answers.
 */
export function AccountStep({
  value,
  password,
  onType,
  onNext,
  onBack,
  minLength = 12,
  emailNeeded = true,
  changing,
  children,
  texts = SETUP_TEXTS_EN,
}: WithTexts & {
  readonly value: AccountAnswers;
  /** Already typed, from `flow.secrets`. */
  readonly password: string;
  /** Name and address while typing, so a reload keeps them. */
  readonly onType: (account: AccountAnswers) => void;
  /** Checks on the server and goes on; what it throws stands above the buttons. */
  readonly onNext: (password: string) => void | Promise<void>;
  readonly onBack?: (() => void) | undefined;
  readonly minLength?: number | undefined;
  /** False when people sign in with only a password. */
  readonly emailNeeded?: boolean | undefined;
  readonly changing?: boolean | undefined;
  /** More of the app's own below the fields. */
  readonly children?: ReactNode | undefined;
}) {
  const [typed, setTyped] = useState(password);
  const [repeat, setRepeat] = useState(password);
  const [left, setLeft] = useState({ typed: false, repeat: false });
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const short = typed.length < minLength;
  const differs = typed !== repeat;
  const shortText = left.typed && short ? texts.passwordShort(minLength) : undefined;
  const differsText = left.repeat && !short && differs ? texts.passwordDiffers : undefined;
  const missing = !value.name.trim() || (emailNeeded && !value.email.trim());
  return (
    <SetupForm
      onBack={onBack}
      disabled={missing}
      changing={changing}
      texts={texts}
      onNext={() => {
        if (!short && !differs) return onNext(typed);
        setLeft({ typed: true, repeat: true });
        const wrong = short ? `${id}-password` : `${id}-repeat`;
        box.current?.querySelector<HTMLInputElement>(`[id="${wrong}"]`)?.focus();
      }}
    >
      <div ref={box} className="ba-setup__form">
        <SetupField label={texts.name} texts={texts}>
          <input
            value={value.name}
            onChange={(e) => onType({ ...value, name: e.target.value })}
            autoComplete="name"
            maxLength={100}
            required
          />
        </SetupField>
        <SetupField label={texts.email} hint={texts.emailHint} texts={texts}>
          <input
            type="email"
            value={value.email}
            onChange={(e) => onType({ ...value, email: e.target.value })}
            autoComplete="email"
            maxLength={254}
            required={emailNeeded}
          />
        </SetupField>
        <SetupField
          label={texts.password}
          hint={texts.passwordHint(minLength)}
          error={shortText}
          fits={!short}
          texts={texts}
        >
          <input
            id={`${id}-password`}
            type="password"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onBlur={() => typed && setLeft((l) => ({ ...l, typed: true }))}
            autoComplete="new-password"
            required
          />
        </SetupField>
        <SetupField
          label={texts.repeat}
          error={differsText}
          fits={!short && !differs}
          texts={texts}
        >
          <input
            id={`${id}-repeat`}
            type="password"
            value={repeat}
            onChange={(e) => setRepeat(e.target.value)}
            onBlur={() => repeat && setLeft((l) => ({ ...l, repeat: true }))}
            autoComplete="new-password"
            required
          />
        </SetupField>
        {children}
        <p className="ba-setup__hint">{texts.accountLater}</p>
      </div>
    </SetupForm>
  );
}

/** "Load a setup file": hands over the text; the server reads it (`SetupFile` of `@basis-app/server/setup`). */
export function SetupFileButton({
  onLoad,
  accept = ".yaml,.yml,.json",
  texts = SETUP_TEXTS_EN,
}: WithTexts & {
  readonly onLoad: (file: File) => void;
  readonly accept?: string | undefined;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button kind="link" onClick={() => input.current?.click()}>
        {texts.loadFile}
      </Button>
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          // The same file again after a correction is a change, too.
          e.target.value = "";
          if (file) onLoad(file);
        }}
      />
    </>
  );
}

/** Why a setup file cannot be loaded, with line and field. */
export function SetupFileErrors({
  errors,
  onClose,
  texts = SETUP_TEXTS_EN,
}: WithTexts & {
  readonly errors: ReadonlyArray<{
    readonly line: number | null;
    readonly field: string;
    readonly text: string;
  }>;
  readonly onClose: () => void;
}) {
  if (!errors.length) return null;
  return (
    <div className="ba-setup__problems ba-setup__problems--bad" role="alert">
      <p>
        <strong>{texts.fileErrors}</strong>
      </p>
      <ul>
        {errors.map((e, i) => (
          <li key={i}>
            {e.line ? texts.fileLine(e.line, e.field) : e.field}: {e.text}
          </li>
        ))}
      </ul>
      <div className="ba-setup__buttons">
        <Button onClick={onClose}>{texts.close}</Button>
      </div>
    </div>
  );
}

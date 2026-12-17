/**
 * "My account → Interfaces": the packages whose connection each person sets up for themselves (#396), e.g. their
 * own calendar. The form comes from the package's manifest; only the person sees the details. After Ablago
 * (motom001/dms), path web/src/profil/PaketBereich.tsx.
 */
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Button, ButtonRow, Notice } from "@basis-app/ui";
import type { Texts } from "../texts/texts.js";
import {
  AccountRequestError,
  type AccountApi,
  type UserPackageAnswer,
  type UserPackageField,
} from "./account.js";

type Call = <T>(path: string, init?: RequestInit) => Promise<T>;
type Said = { tone: "good" | "bad"; text: string } | null;

/** The name of a package in the reader's language. */
export const userPackageName = (p: UserPackageAnswer, texts: Texts) =>
  texts.language.startsWith("de") && p.de?.name ? p.de.name : p.name;

/** The line under a package in the list: connected or not. */
export const userPackageSub = (p: UserPackageAnswer, texts: Texts) =>
  texts.t(p.connected ? "workbench.account.pkg.connected" : "workbench.account.pkg.not-connected");

/** One field of the form; values as the manifest's types want them. */
function Field({
  f,
  id,
  value,
  set,
  secretSet,
  error,
  de,
  texts,
}: {
  f: UserPackageField;
  id: string;
  value: unknown;
  set: (v: unknown) => void;
  secretSet: boolean;
  error: string | undefined;
  de: boolean;
  texts: Texts;
}) {
  const help = de && f.helpDe ? f.helpDe : f.help;
  const described = [help ? `${id}-help` : "", error ? `${id}-error` : ""]
    .filter(Boolean)
    .join(" ");
  const common = {
    id,
    ...(described ? { "aria-describedby": described } : {}),
    ...(error ? { "aria-invalid": true } : {}),
    ...(f.required && !(f.type === "secret" && secretSet) ? { required: true } : {}),
  };
  const text = typeof value === "string" ? value : value === undefined ? "" : String(value);
  let input: ReactNode;
  if (f.type === "yesno")
    input = (
      <input
        {...common}
        type="checkbox"
        checked={value === true}
        onChange={(e) => {
          set(e.currentTarget.checked);
        }}
      />
    );
  else if (f.type === "choice")
    input = (
      <select
        {...common}
        value={text}
        onChange={(e) => {
          set(e.currentTarget.value || undefined);
        }}
      >
        <option value="">{texts.t("workbench.account.pkg.none-chosen")}</option>
        {f.options?.map((o) => (
          <option key={o.value} value={o.value}>
            {de && o.labelDe ? o.labelDe : o.label}
          </option>
        ))}
      </select>
    );
  else if (f.type === "multiline")
    input = (
      <textarea
        {...common}
        rows={4}
        value={text}
        onChange={(e) => {
          set(e.currentTarget.value);
        }}
      />
    );
  else
    input = (
      <input
        {...common}
        type={
          f.type === "secret"
            ? "password"
            : f.type === "number"
              ? "number"
              : f.type === "date"
                ? "date"
                : f.type === "address"
                  ? "url"
                  : "text"
        }
        {...(f.type === "secret" ? { autoComplete: "new-password" } : {})}
        placeholder={
          f.type === "secret" && secretSet
            ? texts.t("workbench.account.pkg.secret-set")
            : (f.example ?? "")
        }
        value={text}
        onChange={(e) => {
          const v = e.currentTarget.value;
          set(f.type === "number" ? (v === "" ? undefined : Number(v)) : v);
        }}
      />
    );
  return (
    <>
      <label htmlFor={id}>{(de && f.nameDe ? f.nameDe : f.name) + (f.required ? " *" : "")}</label>
      {input}
      {help && (
        <p id={`${id}-help`} className="ba-acc__quiet">
          {help}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="ba-acc__error">
          {error}
        </p>
      )}
    </>
  );
}

/**
 * The form of one package: its fields, Save, and Disconnect once connected. A secret is never shown again; an
 * empty field keeps it.
 */
export function UserPackagePart({
  texts,
  call,
  api,
  fail,
  pkg,
  changed,
}: {
  texts: Texts;
  call: Call;
  api: AccountApi;
  fail: (e: unknown) => string;
  pkg: UserPackageAnswer;
  /** After a save or a disconnect, with the package as the server answered. */
  changed: (p: UserPackageAnswer) => void;
}) {
  const t = texts.t;
  const de = texts.language.startsWith("de");
  const ids = useId();
  const [draft, setDraft] = useState<Record<string, unknown>>({ ...pkg.values });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [said, setSaid] = useState<Said>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const path = `${api.packages}/${encodeURIComponent(pkg.id)}`;
  const name = userPackageName(pkg, texts);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const next = await call<UserPackageAnswer>(path, {
        method: "PUT",
        body: JSON.stringify({ values: draft }),
      });
      setDraft({ ...next.values });
      setSaid({ tone: "good", text: t("workbench.account.pkg.saved") });
      changed(next);
    } catch (error) {
      if (error instanceof AccountRequestError) setErrors({ ...error.fields });
      setSaid({ tone: "bad", text: fail(error) });
    } finally {
      setBusy(false);
    }
  };
  const disconnect = async () => {
    setBusy(true);
    try {
      const next = await call<UserPackageAnswer>(path, { method: "DELETE" });
      setDraft({ ...next.values });
      setAsking(false);
      setSaid({ tone: "good", text: t("workbench.account.pkg.disconnected") });
      changed(next);
    } catch (error) {
      setSaid({ tone: "bad", text: fail(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <p className="ba-acc__quiet">{t("workbench.account.pkg.only-you")}</p>
      <form className="ba-acc-form" noValidate onSubmit={(e) => void save(e)}>
        {pkg.fields.map((f) => (
          <Field
            key={f.key}
            f={f}
            id={`${ids}-${f.key}`}
            value={draft[f.key]}
            set={(v) => {
              setSaid(null);
              setDraft({ ...draft, [f.key]: v });
            }}
            secretSet={pkg.secretsSet.includes(f.key)}
            error={errors[f.key]}
            de={de}
            texts={texts}
          />
        ))}
        <div>
          <Button type="submit" small busy={busy}>
            {t(pkg.connected ? "workbench.account.pkg.save" : "workbench.account.pkg.connect")}
          </Button>
        </div>
      </form>
      {said && <Notice tone={said.tone}>{said.text}</Notice>}
      {pkg.connected && !asking && (
        <ButtonRow>
          <Button
            small
            kind="link"
            onClick={() => {
              setAsking(true);
            }}
          >
            {t("workbench.account.pkg.disconnect")}
          </Button>
        </ButtonRow>
      )}
      {asking && (
        <Notice tone="warn">
          <strong>{t("workbench.account.pkg.disconnect-ask", { name })}</strong>{" "}
          {t("workbench.account.pkg.disconnect-text")}
          <ButtonRow>
            <Button small kind="danger" busy={busy} onClick={() => void disconnect()}>
              {t("workbench.account.pkg.disconnect")}
            </Button>
            <Button
              small
              onClick={() => {
                setAsking(false);
              }}
            >
              {t("workbench.account.pkg.cancel")}
            </Button>
          </ButtonRow>
        </Notice>
      )}
    </>
  );
}

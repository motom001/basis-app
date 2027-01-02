import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Dialog, DIALOG_TEXTS_DE, DIALOG_TEXTS_EN, type DialogTexts } from "../dialog/Dialog.js";
import { Field } from "../fields/Field.js";
import { Button } from "../parts/Button.js";
import { Notice } from "../parts/Notice.js";
import {
  confirmIdentity,
  showIdentityWindow,
  type IdentityAnswer,
  type IdentityNeed,
} from "./identity.js";
import { passkeyAnswer } from "./passkey.js";

export interface IdentityTexts extends DialogTexts {
  readonly title: string;
  readonly lead: string;
  readonly leadClick: string;
  readonly leadElsewhere: string;
  readonly password: string;
  readonly code: string;
  readonly codeHint: string;
  readonly confirm: string;
  readonly cancel: string;
  readonly passkey: string;
  readonly passkeyFailed: string;
  readonly nothing: string;
  readonly signInTitle: string;
  readonly signInLead: string;
  readonly signIn: string;
  readonly later: string;
  /** While the other window is open. */
  readonly waiting: string;
  readonly blocked: string;
  readonly failed: string;
}

export const IDENTITY_TEXTS_EN: IdentityTexts = {
  ...DIALOG_TEXTS_EN,
  title: "Confirm it is you",
  lead: "This step is specially protected. After that it goes on right here.",
  leadClick: "The password is switched off. Confirm with one click that you want to go on.",
  leadElsewhere:
    "This step is specially protected. Please confirm the way you usually sign in. After that it goes on right here.",
  password: "Password",
  code: "Code",
  codeHint: "From your authenticator app, or a recovery code.",
  confirm: "Confirm",
  cancel: "Cancel",
  passkey: "Confirm with a passkey",
  passkeyFailed: "That did not work with the passkey. Please try again.",
  nothing: "This account has no way to confirm here. Please ask an admin for a password link.",
  signInTitle: "Your sign-in has run out",
  signInLead:
    "Please sign in again in a small window. What you have entered here stays, and after that it goes on right here.",
  signIn: "Sign in",
  later: "Not now",
  waiting: "Waiting for the other window …",
  blocked: "The browser did not open the window. Please allow windows for this page and try again.",
  failed: "That did not work. Please try again.",
};

export const IDENTITY_TEXTS_DE: IdentityTexts = {
  ...DIALOG_TEXTS_DE,
  title: "Bestätige, dass du es bist",
  lead: "Dieser Schritt ist besonders geschützt. Danach geht es genau hier weiter.",
  leadClick:
    "Das Passwort ist ausgeschaltet. Bestätige mit einem Klick, dass du weitermachen willst.",
  leadElsewhere:
    "Dieser Schritt ist besonders geschützt. Bitte bestätige so, wie du dich sonst anmeldest. Danach geht es genau hier weiter.",
  password: "Passwort",
  code: "Code",
  codeHint: "Aus deiner Authenticator-App oder ein Wiederherstellungscode.",
  confirm: "Bestätigen",
  cancel: "Abbrechen",
  passkey: "Mit Passkey bestätigen",
  passkeyFailed: "Mit dem Passkey hat es nicht geklappt. Bitte versuche es noch einmal.",
  nothing:
    "Dieses Konto kann hier nicht bestätigen. Bitte frag einen Admin nach einem Passwort-Link.",
  signInTitle: "Deine Anmeldung ist abgelaufen",
  signInLead:
    "Bitte melde dich in einem kleinen Fenster neu an. Was du hier eingegeben hast, bleibt stehen, und danach geht es genau hier weiter.",
  signIn: "Anmelden",
  later: "Jetzt nicht",
  waiting: "Warte auf das andere Fenster …",
  blocked:
    "Der Browser hat das Fenster nicht geöffnet. Bitte erlaube Fenster für diese Seite und versuche es noch einmal.",
  failed: "Das hat nicht geklappt. Bitte versuche es noch einmal.",
};

/** `GET /signin/fresh` as JSON (`FreshWays` of `@basis-app/server`). */
interface Ways {
  readonly fresh: boolean;
  readonly account: string;
  readonly user: string;
  readonly password: boolean;
  readonly code: boolean;
  readonly click: boolean;
  readonly passkey: boolean;
  readonly provider: { readonly label: string; readonly href: string } | null;
}

/** How often the page looks whether the other window is done. */
const LOOK_MS = 1500;

/** What the server says about the session; `null`: signed out, `undefined`: it cannot say. */
async function askWays(path: string): Promise<Ways | null | undefined> {
  const response = await fetch(path, {
    credentials: "same-origin",
    cache: "no-store",
    headers: { accept: "application/json" },
  }).catch(() => null);
  // An older server leads to its pages instead.
  if (!response?.headers.get("content-type")?.includes("json")) return undefined;
  if (response.status === 401) return null;
  if (!response.ok) return undefined;
  const body = (await response.json().catch(() => null)) as Partial<Ways> | null;
  return typeof body?.account === "string" ? (body as Ways) : undefined;
}

export interface ConfirmIdentityProps {
  readonly texts?: IdentityTexts;
  /** The sign-in page; default `/signin`, under a path e.g. `/auth/signin`. */
  readonly signInPath?: string;
  /** Default `/api/passkeys`. */
  readonly passkeys?: string;
  /** Somebody else signed in: the page is not theirs. Default: load it anew. */
  readonly onOtherAccount?: () => void;
}

interface Asked {
  readonly ways: Ways | null;
  readonly settle: (answer: IdentityAnswer) => void;
}

/**
 * The window for signing in again (#866), once in the app near its root; the Workbench brings it along. It shows only
 * when `confirmIdentity()` or `confirmingFetch` asks: for a step that needs a fresh sign-in the ways the account has,
 * and after the sign-in has run out the way to the sign-in page in a small window.
 */
export function ConfirmIdentity({
  texts = IDENTITY_TEXTS_EN,
  signInPath = "/signin",
  passkeys = "/api/passkeys",
  onOtherAccount,
}: ConfirmIdentityProps) {
  const [asked, setAsked] = useState<Asked | null>(null);
  const account = useRef<string | null>(null);
  const other = useRef(onOtherAccount);
  other.current = onOtherAccount;
  const freshPath = `${signInPath}/fresh`;

  useEffect(() => {
    let gone = false;
    let pending: ((answer: IdentityAnswer) => void) | null = null;
    // Whose page this is, to notice when somebody else signs in later.
    const known = askWays(freshPath).then((ways) => {
      if (ways) account.current ??= ways.account;
    });
    const stop = showIdentityWindow({
      own: (path) =>
        path === signInPath ||
        path.startsWith(`${signInPath}/`) ||
        path.startsWith(`${passkeys}/fresh`),
      ask: async (need: IdentityNeed) => {
        await known;
        const ways = await askWays(freshPath);
        if (ways === undefined || gone) return "unavailable";
        if (ways && account.current !== null && ways.account !== account.current) {
          (other.current ?? (() => location.reload()))();
          return "cancelled";
        }
        // Confirmed or signed in meanwhile, e.g. in another tab.
        if (ways && (ways.fresh || need === "session")) return "confirmed";
        return new Promise<IdentityAnswer>((resolve) => {
          pending = resolve;
          setAsked({
            ways,
            settle: (answer) => {
              pending = null;
              setAsked(null);
              resolve(answer);
            },
          });
        });
      },
    });
    return () => {
      stop();
      gone = true;
      pending?.("cancelled");
      setAsked(null);
    };
  }, [freshPath, signInPath, passkeys]);

  if (!asked) return null;
  return (
    <IdentityDialog
      {...asked}
      texts={texts}
      signInPath={signInPath}
      passkeys={passkeys}
      isOther={(found) => {
        if (account.current === null || found === account.current) return false;
        asked.settle("cancelled");
        (other.current ?? (() => location.reload()))();
        return true;
      }}
    />
  );
}

function IdentityDialog({
  ways,
  settle,
  texts,
  signInPath,
  passkeys,
  isOther,
}: Asked & {
  readonly texts: IdentityTexts;
  readonly signInPath: string;
  readonly passkeys: string;
  readonly isOther: (account: string) => boolean;
}) {
  const id = useId();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [waiting, setWaiting] = useState(false);
  const other = useRef<Window | null>(null);
  const freshPath = `${signInPath}/fresh`;

  const latest = useRef({ settle, isOther });
  latest.current = { settle, isOther };
  const signedOut = ways === null;
  // The other window cannot tell this page (a provider may cut the tie), so the page asks the server.
  useEffect(() => {
    if (!waiting) return;
    let over = false;
    let looking = false;
    const look = async () => {
      if (looking) return;
      looking = true;
      const now = await askWays(freshPath);
      looking = false;
      if (over || !now || !(signedOut || now.fresh)) return;
      over = true;
      other.current?.close();
      if (!latest.current.isOther(now.account)) latest.current.settle("confirmed");
    };
    const timer = setInterval(() => void look(), LOOK_MS);
    const back = () => void look();
    addEventListener("focus", back);
    return () => {
      over = true;
      clearInterval(timer);
      removeEventListener("focus", back);
    };
  }, [waiting, freshPath, signedOut]);

  const elsewhere = (href: string) => {
    setError("");
    other.current = window.open(href, "_blank", "popup,width=520,height=720");
    setWaiting(other.current !== null);
    if (!other.current) setError(texts.blocked);
  };
  const post = async (path: string, body: unknown) => {
    const response = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
    });
    const answer = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!response.ok || !answer)
      throw new Error(typeof answer?.message === "string" ? answer.message : texts.failed);
    return answer;
  };
  /** One step; what the server says stands over the fields, anything else in the words of `otherwise`. */
  const run = async (step: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await step();
      settle("confirmed");
    } catch (failed) {
      setError(failed instanceof TypeError ? texts.failed : (failed as Error).message);
      setCode("");
      setBusy(false);
    }
  };
  const send = (event: FormEvent) => {
    event.preventDefault();
    // React hands events of a dialog on to the form around it in the page.
    event.stopPropagation();
    void run(async () => {
      await post(freshPath, ways?.click ? {} : { password, code });
    });
  };
  const withPasskey = () =>
    run(async () => {
      const start = await post(`${passkeys}/fresh/options`, {});
      const response = await passkeyAnswer(start.options).catch(() => {
        throw new Error(texts.passkeyFailed);
      });
      await post(`${passkeys}/fresh`, { challenge: start.challenge, response });
    });

  const done = `${freshPath}/done`;
  const byForm = !!ways && (ways.password || ways.click);
  let lead = texts.signInLead;
  if (ways) lead = ways.click ? texts.leadClick : ways.password ? texts.lead : texts.leadElsewhere;
  return (
    <Dialog
      title={signedOut ? texts.signInTitle : texts.title}
      intro={signedOut ? undefined : lead}
      onClose={() => settle("cancelled")}
      history={false}
      texts={texts}
      className="ba-identity"
      actions={
        <>
          <Button onClick={() => settle("cancelled")}>
            {signedOut ? texts.later : texts.cancel}
          </Button>
          {signedOut && (
            <Button
              kind="primary"
              onClick={() => elsewhere(`${signInPath}?next=${encodeURIComponent(done)}`)}
            >
              {texts.signIn}
            </Button>
          )}
          {byForm && (
            <Button kind="primary" type="submit" form={`${id}f`} busy={busy}>
              {texts.confirm}
            </Button>
          )}
        </>
      }
    >
      <div className="ba-identity__ways">
        {signedOut && <p>{lead}</p>}
        {error && <Notice tone="bad">{error}</Notice>}
        {waiting && <Notice tone="info">{texts.waiting}</Notice>}
        {byForm && (
          <form id={`${id}f`} className="ba-identity__ways" onSubmit={send}>
            {ways.password && (
              <>
                <input type="text" autoComplete="username" value={ways.user} readOnly hidden />
                <Field label={texts.password}>
                  <input
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(event) => setPassword(event.currentTarget.value)}
                  />
                </Field>
              </>
            )}
            {ways.code && (
              <Field label={texts.code} hint={texts.codeHint}>
                <input
                  autoComplete="one-time-code"
                  required
                  value={code}
                  onChange={(event) => setCode(event.currentTarget.value)}
                />
              </Field>
            )}
          </form>
        )}
        {ways?.passkey && (
          <div>
            <Button disabled={busy} onClick={() => void withPasskey()}>
              {texts.passkey}
            </Button>
          </div>
        )}
        {ways?.provider && (
          <div>
            <Button disabled={busy} onClick={() => elsewhere(ways.provider!.href)}>
              {ways.provider.label}
            </Button>
          </div>
        )}
        {ways && !byForm && !ways.passkey && !ways.provider && (
          <Notice tone="warn">{texts.nothing}</Notice>
        )}
      </div>
    </Dialog>
  );
}

/**
 * The link of a page to "Confirm it is you": opens the window where there is one, else it leads to the page and
 * back. `onConfirmed` takes the hint away or loads anew what depends on it.
 */
export function ConfirmLink({
  href,
  onConfirmed,
  children,
}: {
  readonly href: string;
  readonly onConfirmed?: (() => void) | undefined;
  readonly children: ReactNode;
}) {
  const open = async (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    const answer = await confirmIdentity();
    if (answer === "confirmed") onConfirmed?.();
    else if (answer === "unavailable") location.assign(href);
  };
  return (
    <a href={href} onClick={(event) => void open(event)}>
      {children}
    </a>
  );
}

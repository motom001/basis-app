/**
 * What a failed connection test means for the person: the device wants a sign-in, nothing answered, or something else,
 * and which fields of the form they should look at. Read from the status of the package's network calls, and from the
 * words of its error where it names none.
 */
import type { ConnectionCheck, PackageSettings } from "./packages.js";

export interface TestVerdict {
  readonly kind: "signin" | "silent" | "refused";
  /** The host that answered. */
  readonly reached: string | null;
  /** Setting keys to mark. */
  readonly fields: readonly string[];
  readonly mark: "missing" | "wrong" | "address";
}

const SIGN_IN =
  /\b(401|403)\b|\b(sign|log)[- ]?(in|on)\b|unauthori[sz]ed|credentials|password|anmeld|passwort|zugangsdaten/iu;
const SILENT =
  /did not answer|no answer|not reach|unreachable|time[d-]? ?out|ECONN|EHOST|ENET|ENOTFOUND|nicht erreich|antwortet nicht|keine antwort/iu;
const USER = /user|login|account|e?mail|benutzer/iu;

export function judgeTest(check: ConnectionCheck, settings: PackageSettings): TestVerdict {
  const net = check.net ?? [];
  const answered = net.find((n) => n.status !== null);
  const reached = answered?.host ?? null;
  const error = check.error ?? "";
  const status = net.some((n) => n.status === 401 || n.status === 403);
  // A time-out on the sign-in page is a time-out; a refused sign-in over a socket has no status at all.
  const signIn = status || (!SILENT.test(error) && SIGN_IN.test(error));
  const silent = !signIn && !answered && (net.length > 0 || SILENT.test(error));
  if (signIn) {
    const fields = settings.fields.filter(
      (f) => f.type === "secret" || (f.type === "text" && USER.test(f.key)),
    );
    const missing = fields.filter(
      (f) => !settings.values[f.key] && !settings.secretsSet.includes(f.key),
    );
    return {
      kind: "signin",
      reached,
      fields: (missing.length ? missing : fields).map((f) => f.key),
      mark: missing.length ? "missing" : "wrong",
    };
  }
  if (silent)
    return {
      kind: "silent",
      reached,
      fields: settings.fields.filter((f) => f.type === "address").map((f) => f.key),
      mark: "address",
    };
  return { kind: "refused", reached, fields: [], mark: "wrong" };
}

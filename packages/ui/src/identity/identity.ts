/**
 * Signing in again without leaving the page (#866). Two answers of the server mean it: a step needs a fresh sign-in
 * (403 `not-fresh`), or the sign-in has run out (401 with `X-Sign-In`). `confirmingFetch` sees them on any request,
 * asks in the window `ConfirmIdentity`, and sends the refused request again. The server refused it before it did
 * anything, so nothing happens twice, and the page keeps what was set and typed.
 *
 * Without a mounted window every answer passes through unchanged, and the page shows its link as before.
 */
import { SIGN_IN_HEADER } from "../status/sign-in-header.js";

/** `fresh`: the step needs a recent sign-in. `session`: the sign-in has run out. */
export type IdentityNeed = "fresh" | "session";
/** `unavailable`: no window here, or the server cannot answer it; the link to the sign-in page is the way then. */
export type IdentityAnswer = "confirmed" | "cancelled" | "unavailable";

/** What a mounted window offers. */
export interface IdentityWindow {
  ask(need: IdentityNeed): Promise<IdentityAnswer>;
  /** Requests of the window itself: they never open it. */
  own(path: string): boolean;
}

const windows: IdentityWindow[] = [];
let open: Promise<IdentityAnswer> | null = null;
/** The person closed the window of a sign-in that had run out: requests in the background leave them alone. */
let quiet = false;

/** Mounts a window; the last one mounted is asked. Returns how to take it away. */
export function showIdentityWindow(window: IdentityWindow): () => void {
  windows.push(window);
  quiet = false;
  return () => {
    windows.splice(windows.indexOf(window), 1);
  };
}

/** Asks the person to confirm it is them. Several askers at the same time share one window. */
export function confirmIdentity(need: IdentityNeed = "fresh"): Promise<IdentityAnswer> {
  if (open) return open;
  const window = windows.at(-1);
  if (!window) return Promise.resolve("unavailable");
  open = window
    .ask(need)
    .catch((): IdentityAnswer => "unavailable")
    .then((answer) => {
      open = null;
      quiet = need === "session" && answer === "cancelled";
      return answer;
    });
  return open;
}

const FRESH = new Set(["not-fresh", "notFresh", "freshSignIn", "error.freshSignIn"]);
/** Routes without the header, such as the guard of the Workbench, say it in a word. */
const OUT = new Set(["not-signed-in", "signed-out", "sign-in", "signInRequired"]);

/** What the server asks for with this answer, or null for any other answer. */
export async function identityNeed(response: Response): Promise<IdentityNeed | null> {
  if (response.status !== 401 && response.status !== 403) return null;
  if (response.status === 401 && response.headers.get(SIGN_IN_HEADER)) return "session";
  if (!response.headers.get("content-type")?.includes("json")) return null;
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { code?: unknown; error?: unknown } | null;
  const error = body?.error;
  const words = [
    body?.code,
    error,
    error && typeof error === "object" ? (error as { key?: unknown }).key : undefined,
  ];
  if (response.status === 401)
    return words.some((word) => typeof word === "string" && OUT.has(word)) ? "session" : null;
  return words.some((word) => typeof word === "string" && FRESH.has(word)) ? "fresh" : null;
}

/** Answers the person has already been asked about, for a fetch wrapped twice. */
const settled = new WeakSet<Response>();

/** Can this request be sent a second time? A stream is used up, and so is the body of a `Request`. */
const repeatable = (input: RequestInfo | URL, init: RequestInit | undefined) =>
  !(typeof Request !== "undefined" && input instanceof Request) &&
  !(typeof ReadableStream !== "undefined" && init?.body instanceof ReadableStream);

const pathOf = (input: RequestInfo | URL) => {
  const address = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  try {
    return new URL(address, "http://here.invalid").pathname;
  } catch {
    return "";
  }
};

/** A `fetch` that asks the person to confirm or to sign in again where the server wants it, and then goes on. */
export function confirmingFetch(
  base: typeof fetch = (input, init) => fetch(input, init),
): typeof fetch {
  return async (input, init) => {
    const response = await base(input, init);
    const window = windows.at(-1);
    if (!window || settled.has(response) || !repeatable(input, init) || window.own(pathOf(input)))
      return response;
    const need = await identityNeed(response);
    if (!need) return response;
    const reads = ["GET", "HEAD"].includes((init?.method ?? "GET").toUpperCase());
    if (need === "session" && quiet && reads && !open) {
      settled.add(response);
      return response;
    }
    const answer = await confirmIdentity(need);
    const result = answer === "confirmed" ? await base(input, init) : response;
    // Left to the page's own way (`signInFetch`) only when there was no window to ask in.
    if (answer !== "unavailable") settled.add(result);
    return result;
  };
}

/** Has the person been asked about this answer already? */
export const identitySettled = (response: Response): boolean => settled.has(response);

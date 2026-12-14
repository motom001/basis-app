/**
 * Why the package refused something. Routes map `code` to an HTTP status and to a fixed sentence in the
 * person's language; details stay in the log, never in the answer (Ablago: fixed sentences only).
 */
export type RefusalCode =
  | "forbidden" // the actor may not do this (403)
  | "not-found" // no such account, client … (404)
  | "invalid" // the input does not fit (400)
  | "conflict" // a unique value is taken (409)
  | "last-admin" // would leave no active admin (409)
  | "self" // not on your own account (409)
  | "in-use" // the account was used; deactivate instead (409)
  | "blocked" // too many failed attempts (429)
  | "not-fresh" // a sensitive action needs a fresh sign-in first (403, then the confirm page)
  | "pairing-closed"; // a new AI assistant while pairing is closed (#299, 403)

export class Refused extends Error {
  constructor(
    public readonly code: RefusalCode,
    message: string = code,
  ) {
    super(message);
    this.name = "Refused";
  }
}

/** Thrown when someone may not do what they asked. Routes answer 403. */
export class Forbidden extends Refused {
  constructor(message = "Not allowed") {
    super("forbidden", message);
    this.name = "Forbidden";
  }
}

/**
 * A sensitive action needs a fresh sign-in (#42): the person signed in too long ago. Routes send them to the
 * confirm page (`/signin/fresh?next=…`) and let them try again.
 */
export class NotFresh extends Refused {
  constructor() {
    super("not-fresh", "A fresh sign-in is needed");
    this.name = "NotFresh";
  }
}

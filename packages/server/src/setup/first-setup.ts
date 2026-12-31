import type { Account, Store } from "../store/types.js";
import type { Accounts, Actor } from "../accounts/accounts.js";
import { Refused } from "../errors.js";
import type { Handler } from "../http/node.js";
import { redirect, sameOrigin } from "../pages/respond.js";
import { sessionCookieFor } from "../pages/routes.js";
import { HashBusy } from "../signin/password-hash.js";
import { MIN_LENGTH, passwordProblem } from "../signin/password-policy.js";
import { type PasswordSignIn, WeakPassword } from "../signin/signin.js";
import type { Sessions } from "../signin/sessions.js";

/**
 * The first start of an app (#665): as long as there is no account, every page leads to the setup assistant
 * (`FirstSetup` of `@basis-app/ui`), and whoever goes through it becomes the admin and is signed in. No password and
 * no code stand in the log. That is a decision: whoever opens the fresh app first sets it up, so the admin does it
 * right after the start; the assistant says so.
 *
 * One account of any kind closes the setup for good. An app that is in use never falls back into it: the last admin
 * can be neither locked nor deleted (`Accounts`).
 */
export interface FirstSetupOptions {
  store: Store;
  accounts: Accounts;
  passwords: PasswordSignIn;
}

export interface FirstAdmin {
  name: string;
  email: string;
  password: string;
  /** The language chosen in the assistant. */
  locale?: string | null;
}

const SYSTEM: Actor = { account: null, via: "system", viaId: null };

export class FirstSetup {
  private done = false;
  /** One after the other: of two people at the same time only the first becomes admin. */
  private last: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: FirstSetupOptions) {}

  /** Has nobody set up the app yet? Asks the store only until somebody has. */
  async open(): Promise<boolean> {
    if (this.done) return false;
    await this.last;
    return this.empty();
  }

  private async empty(): Promise<boolean> {
    if (!this.done && (await this.options.store.accounts.list()).length > 0) this.done = true;
    return !this.done;
  }

  /** Makes the admin; null when the app is already set up. Throws `Refused` or `WeakPassword` when an answer does not fit. */
  create(admin: FirstAdmin): Promise<Account | null> {
    const made = this.last.then(() => this.make(admin));
    this.last = made.catch(() => {});
    return made;
  }

  private async make({ name, email, password, locale }: FirstAdmin): Promise<Account | null> {
    if (!(await this.empty())) return null;
    const { store, accounts, passwords } = this.options;
    // Before the account, so that a weak password leaves nothing behind.
    const problem = passwordProblem(password, email);
    if (problem) throw new WeakPassword(problem);
    const account = await accounts.create(SYSTEM, {
      name,
      email,
      role: "admin",
      locale: locale ?? null,
    });
    try {
      await passwords.setPassword(SYSTEM, account.id, password);
    } catch (error) {
      // An admin without a password could never sign in, and the setup would be closed.
      await store.accounts.delete(account.id);
      throw error;
    }
    this.done = true;
    return account;
  }
}

export interface FirstSetupRoutesOptions {
  setup: FirstSetup;
  sessions: Sessions;
  /** The page with the assistant; default `/setup`. */
  page?: string;
  /** Where the page leads once the app is set up; default `/`. */
  home?: string;
  /** Default `/api/setup`. */
  api?: string;
}

/** Why an answer was refused; the assistant has a sentence for each. */
export type FirstSetupProblem =
  "name" | "email" | "too-short" | "too-long" | "common" | "is-email" | "busy" | "done" | "foreign";

const MAX_BODY = 16_384;
const string = (value: unknown) => (typeof value === "string" ? value : "");

/**
 * The routes of the first start. They come first in the app's `chain`, before sign-in:
 *
 *   GET  /api/setup   `{ open, minLength }`
 *   POST /api/setup   `{ name, email, password, locale }`: makes the admin and signs them in (201); `{ error }` otherwise
 *
 * While the setup is open, every page (a GET that wants HTML) leads to `page`, which the app serves; afterwards `page`
 * leads to `home`. Everything else is left to the app, which refuses it, because nobody can be signed in yet.
 */
export function firstSetupRoutes({
  setup,
  sessions,
  page = "/setup",
  home = "/",
  api = "/api/setup",
}: FirstSetupRoutesOptions): Handler {
  const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        ...headers,
      },
    });
  const refuse = (error: FirstSetupProblem, status = 422) => json({ error }, status);

  return async (request, info) => {
    const { pathname } = new URL(request.url);
    const reading = request.method === "GET" || request.method === "HEAD";
    if (pathname === api) {
      if (reading) return json({ open: await setup.open(), minLength: MIN_LENGTH });
      if (request.method !== "POST")
        return new Response(null, { status: 405, headers: { Allow: "GET, HEAD, POST" } });
      if (!sameOrigin(request, info)) return refuse("foreign", 403);
      if (!(await setup.open())) return refuse("done", 409);
      const text = await request.text();
      let body: Record<string, unknown> = {};
      try {
        const parsed: unknown = text.length > MAX_BODY ? null : JSON.parse(text);
        if (parsed && typeof parsed === "object") body = parsed as Record<string, unknown>;
      } catch {
        // no JSON: the empty name below is refused
      }
      try {
        const account = await setup.create({
          name: string(body.name),
          email: string(body.email),
          password: string(body.password),
          locale: string(body.locale).slice(0, 35) || null,
        });
        if (!account) return refuse("done", 409);
        const { token } = await sessions.start(account, {
          address: info.address,
          userAgent: request.headers.get("user-agent") ?? "",
        });
        return json({ ok: true }, 201, { "Set-Cookie": sessionCookieFor(info, token) });
      } catch (error) {
        if (error instanceof WeakPassword) return refuse(error.problem);
        if (error instanceof HashBusy) return refuse("busy", 503);
        if (error instanceof Refused && (error.message === "name" || error.message === "email"))
          return refuse(error.message);
        throw error;
      }
    }
    if (!reading) return null;
    if (pathname === page) return (await setup.open()) ? null : redirect(home);
    if (!request.headers.get("accept")?.includes("text/html")) return null;
    return (await setup.open()) ? redirect(page) : null;
  };
}

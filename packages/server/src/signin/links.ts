import { renderSVG } from "uqr";
import { type Actor, isAdmin, requireFresh } from "../accounts/accounts.js";
import type { Clock } from "../clock.js";
import { Forbidden, Refused } from "../errors.js";
import type { AuditLog } from "../log/audit.js";
import { hashToken, newToken } from "../secrets.js";
import type { Account, Store } from "../store/types.js";
import { passwordProblem } from "./password-policy.js";
import { type PasswordSignIn, WeakPassword } from "./signin.js";
import { withoutSlash } from "../trim.js";

/** An invitation (no password yet) or a link to set a new password. */
export type LinkPurpose = "invite" | "reset";

export const INVITE_MS = 7 * 24 * 60 * 60 * 1000;
export const RESET_MS = 60 * 60 * 1000;
/** A link shown as a QR code is valid at most this long. */
export const QR_MS = 60 * 60 * 1000;
const PREFIX = "bas_pl_";
const KIND = "password.link";
const BY_ACCOUNT = "password.link.account";
const NOTICES = (id: string) => `password.link.notices.${id}`;
const NOTICES_MAX = 10;

/** What the app's mail hook gets: send `link` to `account.email`, in the account's language. */
export interface LinkMail {
  account: Account;
  purpose: LinkPurpose;
  link: string;
  expiresAt: number;
}

/** The answer to `issue`: sent by mail, or shown to the admin to pass on (optionally as a QR code). */
export type IssuedLink =
  | { sent: true; purpose: LinkPurpose; expiresAt: number }
  | {
      sent: false;
      purpose: LinkPurpose;
      link: string;
      expiresAt: number;
      qrSvg?: string;
      /** Why the mail was not sent, when the hook failed. */
      mailError?: string;
    };

/** A password link was shown to an admin for this person's account: when, by whom, seen yet? */
export interface LinkNotice {
  at: number;
  by: string;
  seen: boolean;
}

export interface PasswordLinkOptions {
  store: Store;
  log: AuditLog;
  clock: Clock;
  passwords: PasswordSignIn;
  /** The public address; links lead to `<url>/password/<token>`. */
  publicUrl: string;
  /** Sends the link by e-mail. Without it, links are shown to the admin. */
  send?: (mail: LinkMail) => Promise<void>;
  /**
   * May this account have a password? With a sign-in provider (#39) pass `provider.passwordAllowed`: an account
   * that may sign in only through the provider gets no password link, and an open one stops working.
   */
  passwordAllowed?: (account: Account) => Promise<boolean>;
}

interface Entry {
  accountId: string;
  purpose: LinkPurpose;
}

/**
 * Invitations and password links (#41, requirements from Ablago). Nobody ever tells anybody a password:
 *
 * - An admin makes a link for an account: an invitation (valid 7 days) while it has no password, else a
 *   password link (valid 1 hour). Each new link ends the account's previous one. The old password stays valid
 *   until a new one is set.
 * - With a mail hook the link goes to the person; without one, or when the admin asks to see it, the admin
 *   gets it to pass on, optionally as a QR code (then valid at most 1 hour).
 * - Showing a password link for an account that was already used needs a fresh sign-in (#42), and the person
 *   sees a notice at their next sign-in.
 * - Links are stored only as hashes; making and using one is logged.
 */
export class PasswordLinks {
  constructor(private readonly options: PasswordLinkOptions) {}

  /**
   * Makes a new link for an account. `show`: return it to the admin instead of mailing it. `qr`: also as a QR
   * code, valid at most one hour.
   */
  async issue(
    actor: Actor,
    accountId: string,
    options: { show?: boolean; qr?: boolean } = {},
  ): Promise<IssuedLink> {
    const { store, clock, passwords, send } = this.options;
    if (!isAdmin(actor)) throw new Forbidden();
    const account = await store.accounts.get(accountId);
    if (!account) throw new Refused("not-found");
    if (account.locked) throw new Refused("invalid", "locked");
    if (this.options.passwordAllowed && !(await this.options.passwordAllowed(account)))
      throw new Refused("invalid", "provider-only");
    const purpose: LinkPurpose = (await passwords.hasPassword(accountId)) ? "reset" : "invite";
    const used = purpose === "reset" || account.lastSignInAt !== null;
    const show = Boolean(options.show || options.qr || !send);
    // Showing a link for a used account signs whoever holds it in as that person.
    if (show && used) requireFresh(actor);

    const now = clock();
    let valid = purpose === "invite" ? INVITE_MS : RESET_MS;
    if (options.qr) valid = Math.min(valid, QR_MS);
    const token = newToken(PREFIX);
    const expiresAt = now + valid;
    await this.end(accountId);
    await store.short.set(
      KIND,
      hashToken(token),
      { accountId, purpose } satisfies Entry,
      expiresAt,
    );
    await store.short.set(BY_ACCOUNT, accountId, hashToken(token), expiresAt);
    const link = `${withoutSlash(this.options.publicUrl)}/password/${token}`;

    let mailError: string | undefined;
    if (!show && send) {
      try {
        await send({ account, purpose, link, expiresAt });
        await this.record(actor, "password.link", accountId, "ok", { purpose, sent: true });
        return { sent: true, purpose, expiresAt };
      } catch (error) {
        mailError = String(error instanceof Error ? error.message : error).slice(0, 300);
        if (used) {
          try {
            requireFresh(actor);
          } catch (refusal) {
            await this.end(accountId);
            throw refusal;
          }
        }
      }
    }
    if (used) await this.addNotice(accountId, actor);
    await this.record(actor, "password.link", accountId, "ok", {
      purpose,
      sent: false,
      ...(options.qr ? { qr: true } : {}),
      ...(mailError ? { mailError } : {}),
    });
    return {
      sent: false,
      purpose,
      link,
      expiresAt,
      ...(options.qr ? { qrSvg: renderSVG(link, { border: 2 }) } : {}),
      ...(mailError ? { mailError } : {}),
    };
  }

  /** The account and purpose of a valid link, for the page; null otherwise. */
  async peek(token: string): Promise<{ account: Account; purpose: LinkPurpose } | null> {
    if (!token.startsWith(PREFIX)) return null;
    const entry = await this.options.store.short.get(KIND, hashToken(token));
    if (!entry) return null;
    const { accountId, purpose } = entry.value as Entry;
    const account = await this.options.store.accounts.get(accountId);
    if (!account || account.locked) return null;
    if (this.options.passwordAllowed && !(await this.options.passwordAllowed(account))) return null;
    return { account, purpose };
  }

  /**
   * Uses a link once and sets the password. A weak password is refused before the link is used up
   * (`WeakPassword`). Returns the account, or null when the link is unknown, expired or used.
   */
  async use(token: string, password: string): Promise<Account | null> {
    const { store, passwords } = this.options;
    const found = await this.peek(token);
    if (!found) return null;
    const problem = passwordProblem(password, found.account.email);
    if (problem) throw new WeakPassword(problem);
    const taken = await store.short.take(KIND, hashToken(token));
    if (!taken) return null;
    await store.short.delete(BY_ACCOUNT, found.account.id);
    await passwords.setPassword(
      { account: null, via: "system", viaId: null },
      found.account.id,
      password,
    );
    await this.options.log.record({
      actor: found.account.id,
      via: "system",
      viaId: null,
      action: "password.link.used",
      target: found.account.id,
      result: "ok",
      details: { purpose: found.purpose },
    });
    return found.account;
  }

  /** Ends the account's open link, if any (for example when it is locked). */
  async end(accountId: string): Promise<void> {
    const { store } = this.options;
    const old = await store.short.take(BY_ACCOUNT, accountId);
    if (old) await store.short.delete(KIND, old.value as string);
  }

  /** Is there an open link for this account, and until when? For the admin's account page. */
  async open(accountId: string): Promise<{ expiresAt: number | null } | null> {
    const entry = await this.options.store.short.get(BY_ACCOUNT, accountId);
    return entry ? { expiresAt: entry.until } : null;
  }

  /** The person's notices about password links shown to an admin, newest last. */
  async notices(accountId: string): Promise<LinkNotice[]> {
    return (await this.options.store.settings.get<LinkNotice[]>(NOTICES(accountId))) ?? [];
  }

  /** Notices the person has not confirmed yet: show these after sign-in. */
  async unseen(accountId: string): Promise<LinkNotice[]> {
    return (await this.notices(accountId)).filter((n) => !n.seen);
  }

  async markSeen(accountId: string): Promise<void> {
    const list = await this.notices(accountId);
    if (!list.some((n) => !n.seen)) return;
    await this.options.store.settings.set(
      NOTICES(accountId),
      list.map((n) => ({ ...n, seen: true })),
    );
  }

  private async addNotice(accountId: string, actor: Actor): Promise<void> {
    const list = await this.notices(accountId);
    const by = actor.account?.name ?? "system";
    list.push({ at: this.options.clock(), by, seen: false });
    await this.options.store.settings.set(NOTICES(accountId), list.slice(-NOTICES_MAX));
  }

  private async record(
    actor: Actor,
    action: string,
    target: string,
    result: "ok" | "refused",
    details: Record<string, unknown>,
  ) {
    await this.options.log.record({
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action,
      target,
      result,
      details,
    });
  }
}

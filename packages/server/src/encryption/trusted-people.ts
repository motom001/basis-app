// After Ablago (motom001/dms): server/src/notfallkontakte/ (Notfallkontakte, Ablago #812) and
// shared/src/notfallkontakte.ts.
import { type Actor, isAdmin } from "../accounts/accounts.js";
import type { Clock } from "../clock.js";
import type { AuditLog } from "../log/audit.js";
import type { Mailer } from "../mail/mail.js";
import { isEmail } from "../mail/providers.js";
import { newId } from "../secrets.js";
import type { SettingsRepo, ShortState } from "../store/types.js";
import { type Locale, type TextKey, localeFrom, text } from "./texts.js";

/** At most this many trusted people. */
export const TRUSTED_PEOPLE_MAX = 10;
/** At most this many mails to trusted people a day per installation, counted across processes. */
export const TRUSTED_MAILS_PER_DAY = 20;
export const TRUSTED_NAME_MAX = 60;
export const TRUSTED_EMAIL_MAX = 254;
/** The note stands on the emergency sheet (one page): short. */
export const TRUSTED_NOTE_MAX = 120;

const LIST = "encryption.trusted-people";
const PRINTED = "encryption.trusted-people.sheet";
const MAILS = "trusted-people.mails";
const LOCK = "trusted-people.lock";
/** A day with room for the change of the clocks; the key is the date anyway. */
const DAY_MS = 26 * 60 * 60 * 1000;

/** Where the mail stands: waiting (no sending set up yet), sent, or it failed. */
export type TrustedMail = "waiting" | "sent" | "failed";

/** Someone who knows the app exists and whom to ask, without an account, a right or a link (#350). */
export interface TrustedPerson {
  id: string;
  name: string;
  email: string;
  /** On the sheet only, never in a mail. */
  note: string;
  /** The admin who added the person, and their name then. */
  addedBy: string | null;
  addedByName: string;
  mail: TrustedMail;
  mailAt: number | null;
  createdAt: number;
  updatedAt: number;
}

/** What a change did about the mail: as `TrustedMail`, `none` (nothing to send) or `limit` (removal over the limit). */
export type TrustedMailResult = TrustedMail | "none" | "limit";

/** Why an input or a change was refused; routes answer `status` with the text in the person's language. */
export class TrustedPeopleError extends Error {
  constructor(
    readonly status: number,
    readonly key: TextKey,
    readonly values: Record<string, string | number> = {},
  ) {
    super(text("en", key, values));
    this.name = "TrustedPeopleError";
  }
}

export interface TrustedPeopleOptions {
  settings: SettingsRepo;
  /** Short-lived state shared by every process (`store.short`): the count of mails, the lock. */
  short: ShortState;
  log: AuditLog;
  clock: Clock;
  /** The app's name in the mail, for example `CustosHome`. */
  app: string;
  /** The mail sending, when it is set up (`MailService.mailer()`); without it mails wait. */
  mailer?: () => Mailer | null;
  /** IANA time zone for "a day"; default the process's. */
  timeZone?: string;
}

/** Control, format and separator characters (line breaks, direction marks, zero width). */
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

/** One line without control characters, spaces folded. */
const line = (value: unknown): string =>
  (typeof value === "string" ? value : "").replace(INVISIBLE, " ").replace(/\s+/gu, " ").trim();

/** Would a mail program make a link of it? Then it does not belong in a name. */
export const linkLike = (value: string): boolean =>
  /:\/\/|www\.|@/iu.test(value.replace(INVISIBLE, ""));

/** A name as it goes into a mail: one line, at most 60 characters. */
export const mailName = (value: string): string =>
  [...line(value)].slice(0, TRUSTED_NAME_MAX).join("").trim();

/** For the log: `lena@example.org` → `l***@example.org`. */
export function shortAddress(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "***";
  return `${[...email.slice(0, at)][0]}***${email.slice(at)}`;
}

/** The input cleaned and checked; the keys of what does not fit (empty when all fits). */
export function checkTrustedPerson(input: unknown): {
  value: { name: string; email: string; note: string };
  problems: TextKey[];
} {
  const x = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const value = { name: line(x.name), email: line(x.email).toLowerCase(), note: line(x.note) };
  const problems: TextKey[] = [];
  if (!value.name) problems.push("trustedNameEmpty");
  else if ([...value.name].length > TRUSTED_NAME_MAX) problems.push("trustedNameLong");
  if (linkLike(typeof x.name === "string" ? x.name : "")) problems.push("trustedNameLink");
  if (!isEmail(value.email) || value.email.length > TRUSTED_EMAIL_MAX)
    problems.push("trustedEmail");
  if ([...value.note].length > TRUSTED_NOTE_MAX) problems.push("trustedNoteLong");
  return { value, problems };
}

/** What stands on the sheet, as a fingerprint: when it changes after printing, the sheet is out of date. */
function sheetPrint(list: readonly TrustedPerson[]): string {
  return JSON.stringify(list.map((p) => [p.name, p.email, p.note]));
}

/**
 * Trusted people on the emergency sheet (#350): someone the admin trusts knows the app exists and whom to ask when
 * the admin cannot be reached, without an account, a right or a link.
 *
 * - Admins keep up to 10 (name, e-mail address, a short note). They stand on the emergency sheet under "Whom to
 *   ask?", and `sheetOutdated` tells the Workbench to ask for printing the sheet again after a change.
 * - Each gets a plain text mail when added, when the address changes (to the new one) and when removed after a mail
 *   was sent: no link, no attachment, no address of the app, never the note. At most 20 a day per installation,
 *   counted across processes before sending; adding and changing over the limit are refused, removing always works
 *   (then without a mail). Without mail sending the mail waits (`deliver`).
 * - Link-like input (`://`, `www.`, `@` in a name) is refused; the log keeps only a shortened address.
 */
export class TrustedPeople {
  constructor(private readonly options: TrustedPeopleOptions) {}

  /** Every trusted person, oldest first. Admins only. */
  async list(actor: Actor): Promise<TrustedPerson[]> {
    this.admin(actor);
    return this.all();
  }

  /** For the Workbench: the list, the limit, whether mail is set up and whether the sheet is out of date. */
  async state(actor: Actor): Promise<{
    people: TrustedPerson[];
    max: number;
    sending: boolean;
    sheetOutdated: boolean;
  }> {
    const people = await this.list(actor);
    return {
      people,
      max: TRUSTED_PEOPLE_MAX,
      sending: this.mailer() !== null,
      sheetOutdated: await this.sheetOutdated(people),
    };
  }

  /** For the emergency sheet: name, address and note. */
  async forSheet(): Promise<{ name: string; email: string; note: string }[]> {
    return (await this.all()).map(({ name, email, note }) => ({ name, email, note }));
  }

  /** The emergency sheet was made with the trusted people of now. */
  async sheetPrinted(): Promise<void> {
    await this.options.settings.set(PRINTED, sheetPrint(await this.all()));
  }

  /**
   * Did the trusted people change since the last emergency sheet? Never without a sheet made since #350 and without
   * people: a sheet from before carried none.
   */
  async sheetOutdated(people?: TrustedPerson[]): Promise<boolean> {
    const list = people ?? (await this.all());
    const printed = await this.options.settings.get<string>(PRINTED);
    if (printed === null) return list.length > 0;
    return printed !== sheetPrint(list);
  }

  async add(
    actor: Actor,
    input: unknown,
  ): Promise<{ person: TrustedPerson; mail: TrustedMailResult }> {
    const admin = this.admin(actor);
    const value = this.check(input, admin.name);
    const mailer = this.mailer();
    const person = await this.locked(async () => {
      const list = await this.all();
      if (list.length >= TRUSTED_PEOPLE_MAX)
        throw new TrustedPeopleError(409, "trustedMax", { max: TRUSTED_PEOPLE_MAX });
      // Counted before saving, so that requests at the same time never pass the limit.
      if (mailer) await this.countMail(true);
      const now = this.options.clock();
      const added: TrustedPerson = {
        id: newId(),
        ...value,
        addedBy: admin.id,
        addedByName: mailName(admin.name),
        mail: "waiting",
        mailAt: null,
        createdAt: now,
        updatedAt: now,
      };
      await this.save([...list, added]);
      return added;
    });
    await this.record(actor, "trusted-person.add", person, {});
    const mail = mailer ? await this.send(person, "added", mailer, admin.locale) : "waiting";
    return { person: (await this.find(person.id)) ?? person, mail };
  }

  async change(
    actor: Actor,
    id: string,
    input: unknown,
  ): Promise<{ person: TrustedPerson; mail: TrustedMailResult }> {
    const admin = this.admin(actor);
    const value = this.check(input, admin.name);
    let before: TrustedPerson | undefined;
    const mailer = this.mailer();
    const person = await this.locked(async () => {
      const list = await this.all();
      before = list.find((p) => p.id === id);
      if (!before) throw new TrustedPeopleError(404, "trustedUnknown");
      const newAddress = value.email !== before.email;
      if (newAddress && mailer) await this.countMail(true);
      const changed: TrustedPerson = {
        ...before,
        ...value,
        // A new address gets the mail again; a new name or note sends nothing.
        ...(newAddress ? { mail: "waiting" as const, mailAt: null } : {}),
        updatedAt: this.options.clock(),
      };
      await this.save(list.map((p) => (p.id === id ? changed : p)));
      return changed;
    });
    const newAddress = person.email !== before!.email;
    await this.record(
      actor,
      "trusted-person.change",
      person,
      newAddress ? { before: shortAddress(before!.email) } : {},
    );
    const mail: TrustedMailResult = !newAddress
      ? "none"
      : mailer
        ? await this.send(person, "added", mailer, admin.locale)
        : "waiting";
    return { person: (await this.find(person.id)) ?? person, mail };
  }

  /**
   * Removing always works, also over the limit of mails (a person may want out). The short mail goes only to someone
   * who got the first one, only with mail sending set up and within the limit.
   */
  async remove(actor: Actor, id: string): Promise<{ mail: TrustedMailResult }> {
    const admin = this.admin(actor);
    const person = await this.locked(async () => {
      const list = await this.all();
      const found = list.find((p) => p.id === id);
      if (!found) throw new TrustedPeopleError(404, "trustedUnknown");
      await this.save(list.filter((p) => p.id !== id));
      return found;
    });
    await this.record(actor, "trusted-person.remove", person, {});
    const mailer = this.mailer();
    if (person.mail !== "sent" || !mailer) return { mail: "none" };
    if (!(await this.countMail(false))) {
      await this.record(actor, "trusted-person.mail", person, { kind: "removed" }, "refused");
      return { mail: "limit" };
    }
    return { mail: await this.send(person, "removed", mailer, admin.locale) };
  }

  /**
   * Sends the mails that wait because there was no mail sending when the people were added, within the limit of the
   * day; the rest waits. For a schedule in one process. Returns how many went out.
   */
  async deliver(): Promise<number> {
    const mailer = this.mailer();
    if (!mailer) return 0;
    let sent = 0;
    for (const p of (await this.all()).filter((x) => x.mail === "waiting")) {
      if (!(await this.countMail(false))) break;
      if ((await this.send(p, "added", mailer, null)) === "sent") sent++;
    }
    return sent;
  }

  /* ---------- inside ---------- */

  private admin(actor: Actor) {
    if (!isAdmin(actor) || actor.account === null) throw new TrustedPeopleError(403, "adminsOnly");
    return actor.account;
  }

  private check(input: unknown, adminName: string) {
    const { value, problems } = checkTrustedPerson(input);
    if (problems.length) throw new TrustedPeopleError(400, problems[0]!);
    // The admin's and the app's names go into the mail: nothing link-like there either.
    if (!mailName(adminName) || linkLike(adminName))
      throw new TrustedPeopleError(400, "trustedOwnName");
    if (linkLike(this.options.app)) throw new TrustedPeopleError(400, "trustedAppName");
    return value;
  }

  private mailer(): Mailer | null {
    return this.options.mailer?.() ?? null;
  }

  private async all(): Promise<TrustedPerson[]> {
    return (await this.options.settings.get<TrustedPerson[]>(LIST)) ?? [];
  }

  private async find(id: string): Promise<TrustedPerson | undefined> {
    return (await this.all()).find((p) => p.id === id);
  }

  private save(list: TrustedPerson[]): Promise<void> {
    return this.options.settings.set(LIST, list);
  }

  /** One change at a time across processes: the list is one value. */
  private async locked<T>(run: () => Promise<T>): Promise<T> {
    for (let i = 0; i < 50; i++) {
      if (await this.options.short.claim(LOCK, "list", 10_000)) {
        try {
          return await run();
        } finally {
          await this.options.short.delete(LOCK, "list");
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new TrustedPeopleError(503, "trustedBusy");
  }

  /** One more mail today (atomic, across processes). `refuse`: over the limit 429; else false. */
  private async countMail(refuse: boolean): Promise<boolean> {
    const day = new Date(this.options.clock()).toLocaleDateString("sv-SE", {
      ...(this.options.timeZone ? { timeZone: this.options.timeZone } : {}),
    });
    const { count } = await this.options.short.count(MAILS, day, DAY_MS);
    if (count <= TRUSTED_MAILS_PER_DAY) return true;
    if (refuse)
      throw new TrustedPeopleError(429, "trustedMailLimit", { max: TRUSTED_MAILS_PER_DAY });
    return false;
  }

  /**
   * The mail itself: plain text, no link, no attachment, no address of the app, never the note. In the language of
   * the admin who acts. Afterwards the state at the person (not when removed).
   */
  private async send(
    person: TrustedPerson,
    kind: "added" | "removed",
    mailer: Mailer,
    locale: string | null,
  ): Promise<TrustedMail> {
    const names = {
      by: mailName(person.addedByName),
      app: mailName(this.options.app),
      name: mailName(person.name),
    };
    const { subject, body } = trustedMail(kind, names, localeFrom(locale ?? ""));
    let result: TrustedMail = "sent";
    let reason: string | null = null;
    try {
      await mailer.send({
        to: person.email,
        subject,
        text: body,
        logAs: shortAddress(person.email),
      });
    } catch (error) {
      result = "failed";
      // A mail server's message often names the address: in the log only shortened.
      reason = String((error as Error)?.message ?? error)
        .split(person.email)
        .join(shortAddress(person.email))
        .slice(0, 200);
    }
    await this.options.log.record({
      actor: null,
      via: "system",
      viaId: null,
      action: "trusted-person.mail",
      target: person.id,
      result: result === "sent" ? "ok" : "failed",
      details: { kind, email: shortAddress(person.email), ...(reason ? { reason } : {}) },
    });
    if (kind === "added") {
      await this.locked(async () => {
        const list = await this.all();
        await this.save(
          list.map((p) =>
            p.id === person.id && p.email === person.email
              ? { ...p, mail: result, mailAt: result === "sent" ? this.options.clock() : p.mailAt }
              : p,
          ),
        );
      });
    }
    return result;
  }

  private async record(
    actor: Actor,
    action: string,
    person: TrustedPerson,
    details: Record<string, unknown>,
    result: "ok" | "refused" = "ok",
  ) {
    await this.options.log.record({
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action,
      target: person.id,
      result,
      details: { name: person.name, email: shortAddress(person.email), ...details },
    });
  }
}

/** Subject and text of a mail to a trusted person. The names are cleaned already (one line, nothing link-like). */
export function trustedMail(
  kind: "added" | "removed",
  names: { by: string; app: string; name: string },
  locale: Locale,
): { subject: string; body: string } {
  const t = (key: TextKey) => text(locale, key, names);
  const hello = t("trustedMailHello");
  if (kind === "removed")
    return {
      subject: t("trustedMailRemovedSubject"),
      body: `${[hello, t("trustedMailRemovedText"), t("trustedMailStranger")].join("\n\n")}\n`,
    };
  return {
    subject: t("trustedMailAddedSubject"),
    body: `${[
      hello,
      t("trustedMailAddedText"),
      t("trustedMailNoAccess"),
      t("trustedMailObject"),
      t("trustedMailStranger"),
    ].join("\n\n")}\n`,
  };
}

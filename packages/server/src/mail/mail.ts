// From Ablago (motom001/dms), server/src/einstellungen/betrieb.ts and server/src/mail/mail.ts.
import { checkPublicUrl, isLocalhost } from "./address.js";
import {
  defaultDiscovery,
  discoverMailServer,
  type Discovery,
  type DiscoveryDeps,
} from "./discovery.js";
import { MailError, type Problem } from "./mail-error.js";
import type {
  Clock,
  EventLog,
  MailAttachment,
  MailOAuth,
  MailTransport,
  Secrets,
  Settings,
  TransportConfig,
} from "./ports.js";
import {
  isEmail,
  OAUTH_SENDING_SERVERS,
  senderName,
  senderSuggestion,
  type MailSecurity,
  type OAuthMailProvider,
} from "./providers.js";
import { text, type Locale, type TextKey } from "./texts.js";

/** Settings keys of this module. */
export const MAIL_SETTINGS_KEYS = {
  /** The public address of the installation, a normalised http(s) URL; empty or missing = not maintained. */
  publicUrl: "mail.publicUrl",
  /** The sending settings (`MailSettings`), with the password sealed. */
  sending: "mail.sending",
} as const;

export const MAIL_SECURITY: readonly MailSecurity[] = ["starttls", "ssl", "none"];

export interface MailSettings {
  enabled: boolean;
  host: string;
  port: number;
  security: MailSecurity;
  user: string;
  /** Sealed through the `Secrets` port, as stored. Never goes to a page or a log. */
  password: string;
  /** Empty = `‹App› – ‹installation› <user>`. */
  sender: string;
  /** Allow a self-signed certificate of the mail server (own server in the home network). */
  allowSelfSigned: boolean;
  /** Sign in with a password (default) or, later, via OAuth (Microsoft 365, Google). */
  signIn: "password" | "oauth";
  /** With OAuth: the provider. */
  oauthProvider?: OAuthMailProvider;
}

/** How a page sees the settings: without the password. */
export type MailSettingsView = Omit<MailSettings, "password"> & {
  passwordSet: boolean;
  /** False = sealed with a key that is gone; please enter again. */
  passwordReadable: boolean;
};

const EMPTY: MailSettings = {
  enabled: false,
  host: "",
  port: 587,
  security: "starttls",
  user: "",
  password: "",
  sender: "",
  allowSelfSigned: false,
  signIn: "password",
};

/**
 * Checks and normalises settings from a form. An empty password keeps the previous one; `removePassword: true`
 * removes it. `seal` turns a new password into what is stored.
 */
export function cleanSettings(
  input: unknown,
  previous: MailSettings,
  seal: (plain: string) => string,
): MailSettings {
  const x = (input ?? {}) as Record<string, unknown>;
  const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const security = MAIL_SECURITY.includes(x.security as MailSecurity)
    ? (x.security as MailSecurity)
    : "starttls";
  const port = Math.floor(Number(x.port ?? (security === "ssl" ? 465 : 587)));
  const signIn = x.signIn === "oauth" ? "oauth" : "password";
  const oauthProvider =
    x.oauthProvider === "microsoft" || x.oauthProvider === "google" ? x.oauthProvider : undefined;
  const m: MailSettings = {
    enabled: x.enabled === true,
    host: str(x.host),
    port,
    security,
    user: str(x.user),
    password:
      x.removePassword === true
        ? ""
        : typeof x.password === "string" && x.password !== ""
          ? seal(x.password.slice(0, 500))
          : previous.password,
    sender: str(x.sender),
    allowSelfSigned: x.allowSelfSigned === true,
    signIn,
    ...(signIn === "oauth" && oauthProvider ? { oauthProvider } : {}),
  };
  const problems: Problem[] = [];
  if (signIn === "oauth") {
    // The access token goes only to the provider's own sending server, encrypted and with a valid certificate.
    m.password = "";
    m.allowSelfSigned = false;
    if (!oauthProvider) problems.push({ key: "oauth.providerMissing" });
    else if (!OAUTH_SENDING_SERVERS[oauthProvider].includes(m.host.toLowerCase()))
      problems.push({
        key: "oauth.server",
        values: { server: OAUTH_SENDING_SERVERS[oauthProvider].join(", ") },
      });
    if (m.security === "none") problems.push({ key: "oauth.encrypted" });
    if (!isEmail(m.user)) problems.push({ key: "oauth.user" });
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push({ key: "settings.port" });
  if (m.host && !/^[a-z0-9.-]+$|^\[[0-9a-f:]+\]$/i.test(m.host))
    problems.push({ key: "settings.host" });
  if (m.sender && !isEmail(m.sender.replace(/^.*<([^>]+)>\s*$/, "$1")))
    problems.push({ key: "settings.sender" });
  if (m.enabled && !m.host) problems.push({ key: "settings.enableNeedsServer" });
  if (problems.length) throw new MailError(422, problems);
  return m;
}

/**
 * Makes the mail server's answer understandable, without passwords: `key` names the cause in one sentence,
 * `technical` is the server's answer for reading up.
 */
export function explainMailError(
  e: unknown,
  signIn: "password" | "oauth" = "password",
): { key: TextKey; technical: string } {
  const f = (e ?? {}) as {
    message?: string;
    code?: string;
    responseCode?: number;
    response?: string;
  };
  const technical = String(f.response || f.message || e)
    .replace(/[\r\n]+/g, " ")
    .slice(0, 500);
  const all = `${f.code ?? ""} ${f.responseCode ?? ""} ${technical}`;
  const code = f.responseCode ?? 0;
  let key: TextKey;
  if (/5\.7\.139|SmtpClientAuthentication is disabled|basic authentication is disabled/i.test(all))
    key = "error.microsoftOauth";
  else if (/5\.7\.9|application-specific password|InvalidSecondFactor/i.test(all))
    key = "error.appPassword";
  else if (f.code === "EAUTH" || code === 535 || code === 534)
    key = signIn === "oauth" ? "error.oauth" : "error.password";
  else if (code === 530) key = "error.signInNeeded";
  else if (
    (code === 550 || code === 553 || code === 554 || code === 501) &&
    /sender|from|absender|5\.7\.1|not owned|relay/i.test(technical)
  )
    key = "error.sender";
  else if (
    /wrong version number|ssl3_get_record|packet length too long|unknown protocol/i.test(all)
  )
    key = "error.securityType";
  else if (/self[- ]signed|unable to verify|certificate/i.test(all)) key = "error.certificate";
  else if (f.code === "EDNS" || /ENOTFOUND|EAI_AGAIN/.test(all)) key = "error.unknownHost";
  else if (f.code === "ETIMEDOUT" || /timeout|timed out/i.test(all)) key = "error.timeout";
  else if (f.code === "ECONNECTION" || /ECONNREFUSED|EHOSTUNREACH|ENETUNREACH/.test(all))
    key = "error.connection";
  else if (f.code === "ETLS") key = "error.tls";
  else if (f.code === "ESOCKET") key = "error.aborted";
  else key = "error.other";
  return { key, technical };
}

/** Result of "Test connection" and "Send test mail". */
export interface MailProbe {
  ok: boolean;
  message: string;
  technical?: string;
}

/** One mail as the app sends it. `logAs`: how the recipient appears in the log (for example shortened). */
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
  attachments?: MailAttachment[];
  logAs?: string;
}

export interface Mailer {
  send(mail: MailMessage): Promise<void>;
}

export interface MailServiceOptions {
  settings: Settings;
  /** The SMTP client. */
  transport: MailTransport;
  /** Name of the app, the first part of the sender name and of the test mail, for example `DomusVox`. */
  appName: string;
  /** Name of this installation, the second part of the sender name (`‹App› – ‹name›`). */
  installationName?: () => string | null | Promise<string | null>;
  /** Seals the password. Without it no password can be saved (as in Ablago without a key). */
  secrets?: Secrets;
  /** Used for links while no public address is maintained. Default `http://localhost:3000`. */
  defaultPublicUrl?: string;
  /** DNS and HTTPS for finding the server; default `node:dns` and `fetch`. */
  discovery?: DiscoveryDeps;
  clock?: Clock;
  log?: EventLog;
  /** Extension point: sending via OAuth (later step). */
  oauth?: MailOAuth;
  /** Maintenance mode: while true, no mail goes out (skipped, logged, not repeated). */
  paused?: () => boolean;
}

/**
 * E-mail sending and the public address of the installation. Settings apply at once, without a restart.
 * Call `load()` once at start and `reload()` when another process changed the settings.
 */
export class MailService {
  private mail: MailSettings = { ...EMPTY };
  private address = "";
  private readonly discovery: DiscoveryDeps;
  private readonly clock: Clock;
  private readonly defaultUrl: string;

  constructor(private readonly o: MailServiceOptions) {
    this.discovery = o.discovery ?? defaultDiscovery();
    this.clock = o.clock ?? Date.now;
    this.defaultUrl = checkPublicUrl(o.defaultPublicUrl ?? "http://localhost:3000");
  }

  /** The app name from the options. */
  get appName(): string {
    return this.o.appName;
  }

  async load(): Promise<void> {
    const stored = await this.o.settings.get<Partial<MailSettings>>(MAIL_SETTINGS_KEYS.sending);
    this.mail = { ...EMPTY, ...(stored ?? {}) };
    this.address = String((await this.o.settings.get<string>(MAIL_SETTINGS_KEYS.publicUrl)) ?? "");
  }

  /** Several processes: read the settings again after another process changed them. */
  reload(): Promise<void> {
    return this.load();
  }

  /* ---------- public address ---------- */

  /** The maintained address; null when none is. Use it for links that sign someone in. */
  configuredPublicUrl(): string | null {
    return this.address || null;
  }

  /**
   * Address for links in e-mails, the emergency sheet and the OAuth issuer: maintained, otherwise the default.
   * Never the address of a request: its Host header is chosen by whoever sends it.
   */
  publicUrl(): string {
    return this.address || this.defaultUrl;
  }

  /** The public address is still localhost (or not maintained and the default is): links work only here. */
  isLocalhost(): boolean {
    return isLocalhost(this.publicUrl());
  }

  /** The maintained address starts with https://, so cookies may be marked secure. */
  isHttps(): boolean {
    return this.address.startsWith("https://");
  }

  async savePublicUrl(value: unknown, actor?: string | null): Promise<string> {
    this.address = checkPublicUrl(value);
    await this.o.settings.set(MAIL_SETTINGS_KEYS.publicUrl, this.address);
    await this.record("mail.address.changed", actor, { publicUrl: this.address || null });
    return this.address;
  }

  /* ---------- sending ---------- */

  /** The mailer as currently set up; null = no sending. */
  mailer(): Mailer | null {
    if (!this.mail.enabled || !this.mail.host) return null;
    const m = { ...this.mail };
    return { send: (mail) => this.deliver(m, mail) };
  }

  /** Sender for the settings: as entered, otherwise `‹App› – ‹installation› <user>`. */
  async senderFor(m: Pick<MailSettings, "sender" | "user" | "host">): Promise<string> {
    if (m.sender) return m.sender;
    const installation = (await this.o.installationName?.()) ?? null;
    const address = isEmail(m.user) ? m.user : `noreply@${m.host}`;
    return senderSuggestion(address, this.o.appName, installation);
  }

  /** The sender name `‹App› – ‹installation›`. */
  async senderName(): Promise<string> {
    return senderName(this.o.appName, (await this.o.installationName?.()) ?? null);
  }

  private async deliver(m: MailSettings, mail: MailMessage): Promise<void> {
    const shown = mail.logAs ?? mail.to;
    if (this.o.paused?.()) {
      await this.record("mail.skipped", null, { to: shown, reason: "paused" });
      throw new MailError(503, { key: "send.paused" });
    }
    const start = this.clock();
    let plain = "";
    try {
      const config = await this.config(m);
      plain = config.password;
      await this.o.transport.send(config, {
        from: await this.senderFor(m),
        to: mail.to,
        subject: mail.subject,
        text: mail.text,
        ...(mail.replyTo ? { replyTo: mail.replyTo } : {}),
        ...(mail.attachments?.length ? { attachments: mail.attachments } : {}),
      });
      await this.record("mail.sent", null, { to: shown, ms: this.clock() - start });
    } catch (e) {
      const failure = e instanceof MailError ? e : this.failure(e, m.signIn, plain);
      const technical = failure.technical
        ? mail.logAs
          ? failure.technical.split(mail.to).join(mail.logAs)
          : failure.technical
        : undefined;
      await this.record("mail.failed", null, {
        to: shown,
        cause: failure.problems[0]?.key,
        ...(technical ? { technical } : {}),
      });
      throw failure;
    }
  }

  private failure(e: unknown, signIn: MailSettings["signIn"], password: string): MailError {
    const x = explainMailError(e, signIn);
    // Servers do not echo passwords, but if one ever did, it stops here.
    const technical = password ? x.technical.split(password).join("***") : x.technical;
    return new MailError(502, { key: x.key }, technical);
  }

  /** The password for the mail server; empty when it cannot be read. */
  private unseal(stored: string): string {
    if (!stored || !this.o.secrets) return "";
    try {
      return this.o.secrets.unseal(stored);
    } catch {
      return "";
    }
  }

  private async config(m: MailSettings, plainPassword?: string): Promise<TransportConfig> {
    const base = {
      host: m.host,
      port: m.port,
      security: m.security,
      user: m.user,
      allowSelfSigned: m.allowSelfSigned,
    };
    if (m.signIn === "oauth") {
      if (!this.o.oauth || !m.oauthProvider) throw new MailError(409, { key: "oauth.notSetUp" });
      const accessToken = await this.o.oauth.accessToken({
        provider: m.oauthProvider,
        user: m.user,
      });
      return { ...base, password: "", accessToken };
    }
    return { ...base, password: plainPassword ?? this.unseal(m.password) };
  }

  /* ---------- for the Workbench ---------- */

  async view(locale?: string | null): Promise<{
    publicUrl: string;
    effectivePublicUrl: string;
    isLocalhost: boolean;
    addressNotice: string | null;
    mail: MailSettingsView;
    passwordsPossible: boolean;
    oauthPossible: boolean;
    securityTypes: Record<MailSecurity, string>;
    senderName: string;
  }> {
    const { password, ...rest } = this.mail;
    const local = this.isLocalhost();
    const app = this.o.appName;
    return {
      publicUrl: this.address,
      effectivePublicUrl: this.publicUrl(),
      isLocalhost: local,
      addressNotice: local
        ? text(locale, "address.localhost", { app })
        : this.address
          ? null
          : text(locale, "address.notSet", { url: this.publicUrl() }),
      mail: {
        ...rest,
        passwordSet: !!password,
        passwordReadable: !password || !!this.unseal(password),
      },
      passwordsPossible: !!this.o.secrets,
      oauthPossible: !!this.o.oauth,
      securityTypes: {
        starttls: text(locale, "security.starttls"),
        ssl: text(locale, "security.ssl"),
        none: text(locale, "security.none"),
      },
      senderName: await this.senderName(),
    };
  }

  async saveSettings(input: unknown, actor?: string | null): Promise<MailSettings> {
    const next = cleanSettings(input, this.mail, (plain) => {
      if (!this.o.secrets) throw new MailError(409, { key: "settings.noKey" });
      return this.o.secrets.seal(plain);
    });
    const before = this.mail;
    await this.o.settings.set(MAIL_SETTINGS_KEYS.sending, next);
    this.mail = next;
    // OAuth: sign-in type, provider, account or server changed, so the stored sign-in no longer applies.
    if (
      before.signIn === "oauth" &&
      before.oauthProvider &&
      (next.signIn !== "oauth" ||
        before.oauthProvider !== next.oauthProvider ||
        before.user !== next.user ||
        before.host !== next.host)
    )
      await this.o.oauth?.signOut?.({ provider: before.oauthProvider, user: before.user });
    const { password: _p, ...shown } = next;
    await this.record("mail.settings.changed", actor, {
      ...shown,
      ...(next.password !== before.password ? { passwordChanged: true } : {}),
    });
    return next;
  }

  /** Server for an address; `thunderbird` only on button press. */
  suggestServer(input: unknown): Promise<Discovery> {
    const x = (input ?? {}) as Record<string, unknown>;
    return discoverMailServer(
      x.email,
      { thunderbird: x.thunderbird === true },
      this.discovery,
      (action, details) => void this.record(action, null, details),
    );
  }

  /** With the values from the form (not saved yet); an empty password = the saved one. */
  private async probe(input: unknown): Promise<{ m: MailSettings; config: TransportConfig }> {
    // Nothing is saved for testing: an entered password stays plain.
    const x = (input ?? {}) as Record<string, unknown>;
    const entered =
      typeof x.password === "string" && x.password !== "" && x.removePassword !== true;
    const m = cleanSettings({ ...x, enabled: false }, this.mail, (plain) => plain);
    if (!m.host) throw new MailError(422, { key: "settings.serverFirst" });
    if (m.signIn === "oauth") {
      // A token only with the saved sign-in (same provider, same account, provider's server).
      const saved = this.mail;
      if (
        saved.signIn !== "oauth" ||
        saved.oauthProvider !== m.oauthProvider ||
        saved.user !== m.user
      )
        throw new MailError(409, { key: "oauth.saveFirst" });
      return { m, config: await this.config(m) };
    }
    return { m, config: await this.config(m, entered ? m.password : this.unseal(m.password)) };
  }

  private failed(
    e: unknown,
    m: MailSettings,
    config: TransportConfig,
    locale: Locale | string | null | undefined,
  ): MailProbe {
    const f = e instanceof MailError ? e : this.failure(e, m.signIn, config.password);
    return {
      ok: false,
      message: f.messageIn(locale),
      ...(f.technical ? { technical: f.technical } : {}),
    };
  }

  /** Signs in at the mail server without sending anything. */
  async testConnection(
    input: unknown,
    locale?: string | null,
    actor?: string | null,
  ): Promise<MailProbe> {
    const { m, config } = await this.probe(input);
    const start = this.clock();
    try {
      await this.o.transport.verify(config);
      const ms = this.clock() - start;
      await this.record("mail.connection.checked", actor, { server: m.host, ms });
      return {
        ok: true,
        message: m.user
          ? text(locale, "test.connectedAs", { host: m.host, port: m.port, user: m.user, ms })
          : text(locale, "test.connected", { host: m.host, port: m.port, ms }),
      };
    } catch (e) {
      const r = this.failed(e, m, config, locale);
      await this.record("mail.connection.failed", actor, {
        server: m.host,
        ...(r.technical ? { technical: r.technical } : {}),
      });
      return r;
    }
  }

  /** Sends a test mail with the values from the form, in the language `locale`. */
  async sendTestMail(
    input: unknown,
    to: unknown,
    locale?: string | null,
    actor?: string | null,
  ): Promise<MailProbe> {
    const target = typeof to === "string" ? to.trim() : "";
    if (!isEmail(target)) throw new MailError(422, { key: "test.invalidRecipient" });
    const { m, config } = await this.probe(input);
    const app = this.o.appName;
    try {
      await this.o.transport.send(config, {
        from: await this.senderFor(m),
        to: target,
        subject: text(locale, "test.subject", { app }),
        text: text(locale, "test.body", { app, host: m.host }),
      });
      await this.record("mail.test.sent", actor, { to: target, server: m.host });
      return { ok: true, message: text(locale, "test.sent", { to: target }) };
    } catch (e) {
      const r = this.failed(e, m, config, locale);
      await this.record("mail.test.failed", actor, {
        to: target,
        server: m.host,
        ...(r.technical ? { technical: r.technical } : {}),
      });
      return r;
    }
  }

  private async record(
    action: string,
    actor: string | null | undefined,
    details: Record<string, unknown>,
  ): Promise<void> {
    try {
      await this.o.log?.record({ action, actor: actor ?? null, details });
    } catch {
      // A failing log must not stop sending.
    }
  }
}

/* ---------- letters ---------- */

/** Frame of a mail to a person: greeting, paragraphs, blank line at the end, in the recipient's language. */
export function letter(
  locale: string | null | undefined,
  name: string,
  ...paragraphs: string[]
): string {
  const hello = name ? text(locale, "letter.hello", { name }) : text(locale, "letter.helloAll");
  return `${[hello, ...paragraphs].join("\n\n")}\n`;
}

/** A recipient as the accounts know it. */
export interface Recipient {
  email: string;
  role: string;
  locked?: boolean;
  locale?: string | null;
}

/**
 * Mail to every admin with a real address, each in their own language. Without sending set up nothing happens;
 * returns the number of mails sent.
 */
export async function sendToAdmins(
  recipients: readonly Recipient[],
  mailer: Mailer | null,
  build: (locale: Locale) => { subject: string; text: string },
): Promise<number> {
  if (!mailer) return 0;
  let n = 0;
  for (const r of recipients) {
    if (r.locked || r.role !== "admin" || !r.email || r.email.endsWith(".invalid")) continue;
    const { subject, text: body } = build(r.locale?.toLowerCase().startsWith("de") ? "de" : "en");
    await mailer.send({ to: r.email, subject, text: body });
    n++;
  }
  return n;
}

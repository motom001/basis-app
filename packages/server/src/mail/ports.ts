import type { Readable } from "node:stream";
import type { MailSecurity, OAuthMailProvider } from "./providers.js";

/** Settings of the app, keyed by name. Same shape as `SettingsRepo` of the `Store`. Keys here start with `mail.`. */
export interface Settings {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
}

/** Settings in memory, for tests and trials. Values are copied in and out. */
export function memorySettings(): Settings {
  const map = new Map<string, unknown>();
  return {
    async get<T>(key: string) {
      return map.has(key) ? (structuredClone(map.get(key)) as T) : null;
    },
    async set(key, value) {
      if (value === null || value === undefined) map.delete(key);
      else map.set(key, structuredClone(value));
    },
  };
}

/** Seals the mail password before it is stored (the server key comes with #71). `unseal` throws when it cannot read. */
export interface Secrets {
  seal(plain: string): string;
  unseal(sealed: string): string;
}

/** Milliseconds since 1970. */
export type Clock = () => number;

/** Log of events. Never titles or contents of user data, never passwords or tokens. */
export interface EventLog {
  record(event: {
    action: string;
    actor?: string | null;
    details?: Record<string, unknown>;
  }): void | Promise<void>;
}

/** Who is asking. Admin = role `"admin"`. `locale` (optional) picks the language of answers. */
export interface Actor {
  id: string;
  email: string;
  role: string;
  locale?: string | null;
}

/** What a transport needs to reach the mail server. The password is plain here and never leaves the transport. */
export interface TransportConfig {
  host: string;
  port: number;
  security: MailSecurity;
  /** Empty = without sign-in. */
  user: string;
  password: string;
  /** OAuth (later step): an access token instead of the password, for SMTP XOAUTH2. */
  accessToken?: string;
  /** Accept a self-signed certificate (own server in the home network). */
  allowSelfSigned: boolean;
}

export interface MailAttachment {
  name: string;
  mime: string;
  content: Uint8Array | Readable;
}

export interface OutgoingMail {
  from: string;
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
  attachments?: MailAttachment[];
}

/**
 * Talks SMTP. The package brings no SMTP client; the app plugs one in (for example nodemailer, see the manual).
 * Errors keep the client's fields (`code`, `responseCode`, `response`) so that `explainMailError` can name the cause.
 */
export interface MailTransport {
  /** Connect and sign in without sending. */
  verify(config: TransportConfig): Promise<void>;
  send(config: TransportConfig, message: OutgoingMail): Promise<void>;
}

/**
 * Extension point for sending via OAuth (Microsoft 365, Gmail), a later step. The app passes the sign-in it
 * keeps for the provider; the mail module only asks it for a fresh access token.
 */
export interface MailOAuth {
  accessToken(target: { provider: OAuthMailProvider; user: string }): Promise<string>;
  /** Forget the sign-in, when provider, account or server changed. */
  signOut?(target: { provider: OAuthMailProvider; user: string }): Promise<void>;
}

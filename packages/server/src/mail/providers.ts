// From Ablago (motom001/dms), shared/src/mailanbieter.ts.
/**
 * Common mail providers for sending: server, port and connection type from the domain of the address, without a
 * network call. Per provider, notes on where it usually gets stuck (enable sending first, app password, sign-in
 * via OAuth), with a link to the provider's help.
 *
 * Own domains (for example at IONOS, Strato, Microsoft 365, Google Workspace) are recognised by the MX record of
 * the domain (see `discovery.ts`); that is what `mx` is for.
 */
import type { TextKey } from "./texts.js";

export type MailSecurity = "starttls" | "ssl" | "none";
export type OAuthMailProvider = "microsoft" | "google";

export type MailProviderId =
  | "gmx"
  | "webde"
  | "tonline"
  | "gmail"
  | "outlook"
  | "microsoft365"
  | "icloud"
  | "posteo"
  | "mailboxorg"
  | "ionos"
  | "strato";

export interface MailHint {
  /** Key in `texts.ts`; takes `{provider}`. */
  text: TextKey;
  /** The provider's help. */
  link?: string;
}

export interface MailProvider {
  id: MailProviderId;
  name: string;
  host: string;
  port: number;
  security: MailSecurity;
  /** Domains of the addresses (without subdomains). */
  domains: string[];
  /** Endings of MX servers by which an own domain at this provider is recognised. */
  mx?: string[];
  hints: MailHint[];
  /** Sign-in via OAuth possible (Microsoft 365, Google). */
  oauth?: OAuthMailProvider;
}

const ENABLE: TextKey = "hint.enable";
const APP_PASSWORD: TextKey = "hint.appPassword";
const MICROSOFT_HELP =
  "https://learn.microsoft.com/exchange/clients-and-mobile-in-exchange-online/authenticated-client-smtp-submission";

export const MAIL_PROVIDERS: readonly MailProvider[] = [
  {
    id: "gmx",
    name: "GMX",
    host: "mail.gmx.net",
    port: 587,
    security: "starttls",
    domains: ["gmx.de", "gmx.net", "gmx.at", "gmx.ch", "gmx.com"],
    hints: [{ text: ENABLE, link: "https://hilfe.gmx.net/pop-imap/einschalten.html" }],
  },
  {
    id: "webde",
    name: "WEB.DE",
    host: "smtp.web.de",
    port: 587,
    security: "starttls",
    domains: ["web.de"],
    hints: [{ text: ENABLE, link: "https://hilfe.web.de/pop-imap/einschalten.html" }],
  },
  {
    id: "tonline",
    name: "T-Online",
    host: "securesmtp.t-online.de",
    port: 465,
    security: "ssl",
    domains: ["t-online.de", "magenta.de"],
    hints: [{ text: "hint.tonline" }],
  },
  {
    id: "gmail",
    name: "Gmail",
    host: "smtp.gmail.com",
    port: 465,
    security: "ssl",
    domains: ["gmail.com", "googlemail.com"],
    mx: ["google.com", "googlemail.com"],
    oauth: "google",
    hints: [{ text: APP_PASSWORD, link: "https://support.google.com/accounts/answer/185833" }],
  },
  {
    id: "outlook",
    name: "Outlook.com",
    host: "smtp-mail.outlook.com",
    port: 587,
    security: "starttls",
    domains: [
      "outlook.com",
      "outlook.de",
      "hotmail.com",
      "hotmail.de",
      "live.com",
      "live.de",
      "msn.com",
    ],
    oauth: "microsoft",
    hints: [{ text: "hint.microsoft", link: MICROSOFT_HELP }],
  },
  {
    id: "microsoft365",
    name: "Microsoft 365",
    host: "smtp.office365.com",
    port: 587,
    security: "starttls",
    domains: [],
    mx: ["mail.protection.outlook.com"],
    oauth: "microsoft",
    hints: [{ text: "hint.microsoft", link: MICROSOFT_HELP }],
  },
  {
    id: "icloud",
    name: "iCloud",
    host: "smtp.mail.me.com",
    port: 587,
    security: "starttls",
    domains: ["icloud.com", "me.com", "mac.com"],
    hints: [{ text: APP_PASSWORD, link: "https://support.apple.com/102654" }],
  },
  {
    id: "posteo",
    name: "Posteo",
    host: "posteo.de",
    port: 587,
    security: "starttls",
    domains: ["posteo.de", "posteo.net", "posteo.org", "posteo.eu", "posteo.at", "posteo.ch"],
    hints: [],
  },
  {
    id: "mailboxorg",
    name: "mailbox.org",
    host: "smtp.mailbox.org",
    port: 465,
    security: "ssl",
    domains: ["mailbox.org"],
    mx: ["mailbox.org"],
    hints: [],
  },
  {
    id: "ionos",
    name: "IONOS",
    host: "smtp.ionos.de",
    port: 587,
    security: "starttls",
    domains: [],
    mx: ["ionos.de", "kundenserver.de"],
    hints: [],
  },
  {
    id: "strato",
    name: "Strato",
    host: "smtp.strato.de",
    port: 465,
    security: "ssl",
    domains: [],
    mx: ["rzone.de"],
    hints: [],
  },
];

/** Servers to which an OAuth access token may go: only the provider's own. */
export const OAUTH_SENDING_SERVERS: Record<OAuthMailProvider, readonly string[]> = {
  microsoft: ["smtp.office365.com", "smtp-mail.outlook.com"],
  google: ["smtp.gmail.com"],
};

/** A rough check of an e-mail address: something, @, a domain with a dot. */
export const isEmail = (value: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

/** Domain of an address in lower case; null when it is no address. */
export function domainOf(email: string): string | null {
  const m = /^[^\s@]+@([a-z0-9.-]+\.[a-z]{2,})$/i.exec(email.trim());
  return m?.[1] ? m[1].toLowerCase().replace(/\.$/, "") : null;
}

const endsWithDomain = (name: string, ending: string) =>
  name === ending || name.endsWith(`.${ending}`);

/** Provider from the built-in list for an address (no network). */
export function providerForAddress(email: string): MailProvider | null {
  const d = domainOf(email);
  return d ? (MAIL_PROVIDERS.find((p) => p.domains.includes(d)) ?? null) : null;
}

/** Provider for an MX server (own domain at IONOS, Strato, Microsoft 365, Google …). */
export function providerForMx(mx: string): MailProvider | null {
  const n = mx.toLowerCase().replace(/\.$/, "");
  return MAIL_PROVIDERS.find((p) => p.mx?.some((e) => endsWithDomain(n, e))) ?? null;
}

/** Provider for a sending server (for the notes when the server was found another way). */
export function providerForServer(host: string): MailProvider | null {
  const n = host.toLowerCase();
  return MAIL_PROVIDERS.find((p) => p.host === n) ?? null;
}

/** Display name of the sender: `‹App› – ‹name of the installation›`, without characters that break a header. */
export function senderName(app: string, installation: string | null | undefined): string {
  const name = `${app.trim()}${installation?.trim() ? ` – ${installation.trim()}` : ""}`;
  return name.replace(/[<>"\r\n]/g, "");
}

/** Sender as suggested: `‹App› – ‹name of the installation› <address>`. */
export function senderSuggestion(
  address: string,
  app: string,
  installation: string | null | undefined,
): string {
  return `${senderName(app, installation)} <${address.trim()}>`;
}

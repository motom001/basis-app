/**
 * "My account" (#75): what the page gets from the JSON routes of `@basis-app/server` (`accountRoutes`,
 * `apiKeyRoutes`, passkey routes), and small helpers. No React here. The shapes are written out
 * instead of imported, so the browser bundle needs nothing of the server.
 */

export interface OwnAccount {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly role: string;
  readonly locale: string | null;
  readonly lastSignInAt: number | null;
  readonly createdAt: number;
}

/** `GET /api/account`. */
export interface AccountAnswer {
  readonly account: OwnAccount;
  /** Address of the profile picture (#578), null without one; missing when the server keeps no pictures. */
  readonly picture?: string | null;
  readonly hasPassword: boolean;
  readonly secondFactor: {
    readonly enabled: boolean;
    readonly since: number | null;
    readonly recoveryCodesLeft: number;
  };
  /** An admin made a password link for this account (#41). */
  readonly notices: readonly { readonly at: number; readonly by: string; readonly seen: boolean }[];
  readonly fresh: boolean;
  /** One's own password hint (#348); missing when the app keeps no hints. */
  readonly passwordHint?: string;
  /** The password is switched off for the installation (#348). */
  readonly passwordOff?: boolean;
  /** An admin is signed in as this person right now (#347): who, since and until when. */
  readonly signedInAs?: {
    readonly by: string;
    readonly since: number;
    readonly until: number;
  } | null;
  /** An admin was signed in as this person (#347), not yet seen. */
  readonly signInAsNotices?: readonly {
    readonly at: number;
    readonly by: string;
    readonly seen: boolean;
  }[];
}

export interface SessionLine {
  readonly id: string;
  readonly createdAt: number;
  readonly lastUsedAt: number;
  readonly expiresAt: number;
  readonly userAgent: string;
  readonly address: string;
  readonly current: boolean;
}

export interface ConnectedApp {
  readonly id: string;
  readonly app: string;
  readonly host: string;
  readonly scopes: readonly string[];
  readonly createdAt: number;
  readonly lastUsedAt: number | null;
}

export interface PasskeyLine {
  readonly id: string;
  readonly name: string;
  readonly createdAt: number;
  readonly lastUsedAt: number | null;
  readonly multiDevice: boolean;
  /** Works at this address. */
  readonly fits: boolean;
  readonly rpId: string;
}

/** `GET /api/passkeys`. */
export interface PasskeysAnswer {
  /** Passkeys work at this address. */
  readonly available: boolean;
  readonly passkeys: readonly PasskeyLine[];
}

export interface ApiKeyLine {
  readonly id: string;
  readonly name: string;
  readonly prefix: string;
  readonly level: string;
  readonly tool: string | null;
  /** Extra rights the app defines that the key was given (#349), for example `passwords`. */
  readonly extras?: readonly string[];
  readonly expiresAt: number | null;
  readonly createdAt: number;
  readonly lastUsedAt: number | null;
}

/** `GET /api/keys/options`. */
export interface ApiKeyOptions {
  readonly max: number;
  readonly levels: readonly {
    readonly level: string;
    readonly title: string;
    readonly help: string;
  }[];
  readonly tools: readonly {
    readonly name: string;
    readonly title: string;
    readonly writes: boolean;
  }[];
  /** Extra rights the app defines (#349), each for some levels. */
  readonly extras?: readonly ApiKeyExtraOption[];
}

/** An extra right a key may be given (#349), as `GET /api/keys/options` names it. */
export interface ApiKeyExtraOption {
  readonly id: string;
  readonly title: string;
  readonly help: string;
  readonly levels: readonly string[];
}

/** What a key may do, in the words of the server's options: level, its tool, and extra rights (#349). */
export function keyAbility(key: ApiKeyLine, options: ApiKeyOptions | null): string {
  const level = options?.levels.find((l) => l.level === key.level)?.title ?? key.level;
  const tool =
    key.level === "tool" && key.tool
      ? (options?.tools.find((t) => t.name === key.tool)?.title ?? key.tool)
      : "";
  const extras = (key.extras ?? [])
    .map((id) => options?.extras?.find((e) => e.id === id)?.title ?? id)
    .join(", ");
  return `${tool ? `${level}: ${tool}` : level}${extras ? ` + ${extras}` : ""}`;
}

/** Where the routes are; defaults as `@basis-app/server` mounts them. */
export interface AccountApi {
  readonly account: string;
  readonly passkeys: string;
  readonly keys: string;
  /** The page to confirm a fresh sign-in; `?next=` is added. */
  readonly fresh: string;
  /** Packages with connections of their own per user (#396, `accountPackagesRoutes`); an app without them answers 404. */
  readonly packages: string;
}

export const DEFAULT_ACCOUNT_API: AccountApi = {
  account: "/api/account",
  passkeys: "/api/passkeys",
  keys: "/api/keys",
  fresh: "/signin/fresh",
  packages: "/api/account/packages",
};

/** A setting field of a package, as far as "My account" shows it (#396). */
export interface UserPackageField {
  readonly key: string;
  readonly name: string;
  readonly nameDe?: string;
  readonly type: string;
  readonly help?: string;
  readonly helpDe?: string;
  readonly required?: true;
  readonly example?: string;
  readonly options?: readonly {
    readonly value: string;
    readonly label: string;
    readonly labelDe?: string;
  }[];
}

/** `GET /api/account/packages` (#396): a package whose connection each person sets up for themselves. */
export interface UserPackageAnswer {
  readonly id: string;
  readonly name: string;
  readonly de?: { readonly name: string; readonly description: string };
  readonly fields: readonly UserPackageField[];
  readonly values: Readonly<Record<string, unknown>>;
  readonly secretsSet: readonly string[];
  readonly saved: string | null;
  readonly connected: boolean;
}

/** Built-in groups, in this order (Security and Interfaces one below the other, #75). */
export const ACCOUNT_SECTIONS = ["account", "security", "interfaces", "display", "about"] as const;
export type AccountSection = (typeof ACCOUNT_SECTIONS)[number];

/** A refusal of the server: its sentence, and `not-fresh` when a fresh sign-in is needed first. */
export class AccountRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code: string | null,
    /** Problems per field of a form (`details.fields`), e.g. of a package's settings (#396). */
    readonly fields: Readonly<Record<string, string>> = {},
  ) {
    super(message);
    this.name = "AccountRequestError";
  }
  get notFresh(): boolean {
    return this.code === "not-fresh";
  }
}

/**
 * Reads a refusal. The account and key routes answer `{ error: sentence, code }`, the passkey
 * routes `{ error: code, message: sentence }`.
 */
export function refusal(status: number, body: unknown): AccountRequestError {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const message =
    typeof b.message === "string" ? b.message : typeof b.error === "string" ? b.error : "";
  const code =
    typeof b.code === "string"
      ? b.code
      : typeof b.message === "string" && typeof b.error === "string"
        ? b.error
        : null;
  const details =
    b.details && typeof b.details === "object" ? (b.details as { fields?: unknown }) : {};
  const fields =
    details.fields && typeof details.fields === "object" && !Array.isArray(details.fields)
      ? Object.fromEntries(
          Object.entries(details.fields as Record<string, unknown>).filter(
            (e): e is [string, string] => typeof e[1] === "string",
          ),
        )
      : {};
  return new AccountRequestError(status, message || String(status), code, fields);
}

/** "Firefox on Linux": a short name for a signed-in device from its user agent. */
export function deviceName(userAgent: string): { browser: string; system: string } {
  const ua = userAgent;
  const browser = /Edg\//u.test(ua)
    ? "Edge"
    : /OPR\//u.test(ua)
      ? "Opera"
      : /Firefox\//u.test(ua)
        ? "Firefox"
        : /Chrome\//u.test(ua)
          ? "Chrome"
          : /Safari\//u.test(ua)
            ? "Safari"
            : "";
  const system = /iPhone|iPad/u.test(ua)
    ? "iOS"
    : /Android/u.test(ua)
      ? "Android"
      : /Mac OS X|Macintosh/u.test(ua)
        ? "macOS"
        : /Windows/u.test(ua)
          ? "Windows"
          : /CrOS/u.test(ua)
            ? "ChromeOS"
            : /Linux/u.test(ua)
              ? "Linux"
              : "";
  return { browser, system };
}

/* ---------- Font size per device ---------- */

export const FONT_SIZES = ["small", "normal", "large"] as const;
export type FontSize = (typeof FONT_SIZES)[number];
const SCALE: Record<FontSize, string> = { small: "93.75%", normal: "100%", large: "112.5%" };
export const fontSizeKey = (prefix = "basis-app") => `${prefix}.font-size`;

/** The font size chosen on this device; `null` when never asked. */
export function readFontSize(prefix = "basis-app"): FontSize | null {
  try {
    const v = globalThis.localStorage?.getItem(fontSizeKey(prefix));
    return (FONT_SIZES as readonly string[]).includes(v ?? "") ? (v as FontSize) : null;
  } catch {
    return null;
  }
}

/** Applies the font size to the page (the root's font size, so every `rem` follows). */
export function applyFontSize(size: FontSize | null, root?: HTMLElement): void {
  const el = root ?? (typeof document === "undefined" ? undefined : document.documentElement);
  if (el) el.style.fontSize = size && size !== "normal" ? SCALE[size] : "";
}

/** Keeps the font size on this device and applies it. */
export function saveFontSize(size: FontSize, prefix = "basis-app"): void {
  try {
    globalThis.localStorage?.setItem(fontSizeKey(prefix), size);
  } catch {
    // private mode: it holds until the page is closed
  }
  applyFontSize(size);
}

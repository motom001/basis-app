// From Ablago (motom001/dms), shared/src/sprachen/{de,en}/meldungen/system.json (keys "wartung.*").

/** The languages of the maintenance texts. German is the first further language after English. */
export type Locale = "en" | "de";

const en = {
  appFallback: "The app",
  beingMaintained: "{app} is being maintained{text}.{end} Please try again later.",
  announcedFor: "Maintenance of {app} begins on {time}{text}.",
  signInTitle: "Maintenance",
  toSignIn: "Go to sign-in",
  expectedUntil: " Expected until {time}.",
  endInvalid: "The expected end isn’t a valid point in time.",
  startInvalid: "The start isn’t a valid point in time.",
  startInPast: "The start is in the past. To lock at once, please use “Lock right now”.",
  startTooFar:
    "The start may be at most 24 hours in the future – from the announcement on, only people who may administer can sign in.",
  endBeforeStart: "The expected end must be after the start.",
  leadOutOfRange: "The lead time must be between 0 and 1440 minutes.",
  signInOnlyAdmins: "New sign-ins are only possible for people who may administer {app}.",
  stageOff: "off",
  stageAnnounced: "announced",
  stageActive: "on",
  lockedNow: "locked immediately",
  signInRequired: "Please sign in.",
  adminsOnly: "Only people who may administer can do this.",
  invalidJson: "The request is not valid JSON.",
} as const;

export type TextKey = keyof typeof en;

const de: Record<TextKey, string> = {
  appFallback: "Die App",
  beingMaintained: "{app} wird gerade gewartet{text}.{end} Bitte versuche es später noch einmal.",
  announcedFor: "Die Wartung von {app} beginnt am {time} Uhr{text}.",
  signInTitle: "Wartung",
  toSignIn: "Zur Anmeldung",
  expectedUntil: " Voraussichtlich bis {time} Uhr.",
  endInvalid: "Das erwartete Ende ist kein gültiger Zeitpunkt.",
  startInvalid: "Der Beginn ist kein gültiger Zeitpunkt.",
  startInPast:
    "Der Beginn liegt in der Vergangenheit. Für sofort bitte „Jetzt sofort sperren“ nutzen.",
  startTooFar:
    "Der Beginn darf höchstens 24 Stunden in der Zukunft liegen – ab der Ankündigung können sich nur noch Personen anmelden, die verwalten dürfen.",
  endBeforeStart: "Das erwartete Ende muss nach dem Beginn liegen.",
  leadOutOfRange: "Die Vorlaufzeit muss zwischen 0 und 1440 Minuten liegen.",
  signInOnlyAdmins: "Neue Anmeldungen gehen nur noch für Personen, die {app} verwalten dürfen.",
  stageOff: "aus",
  stageAnnounced: "angekündigt",
  stageActive: "an",
  lockedNow: "sofort gesperrt",
  signInRequired: "Bitte melde dich an.",
  adminsOnly: "Das dürfen nur Personen, die verwalten dürfen.",
  invalidJson: "Die Anfrage ist kein gültiges JSON.",
};

/** Both dictionaries; they have the same keys (checked by a test). */
export const texts: { en: Record<TextKey, string>; de: Record<TextKey, string> } = { en, de };

/** A text in the given language (fallback English), with `{name}` placeholders filled in. */
export function text(
  locale: string | null | undefined,
  key: TextKey,
  values: Record<string, string | number> = {},
): string {
  const dictionary = locale === "de" ? texts.de : texts.en;
  const template = dictionary[key] ?? texts.en[key];
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in values ? String(values[name]) : whole,
  );
}

/** The language a request asks for: German when `Accept-Language` prefers it, otherwise English. */
export function localeOf(request: Request | null | undefined): Locale {
  const header = request?.headers.get("accept-language") ?? "";
  const first = header.split(",")[0]?.trim().toLowerCase() ?? "";
  return first.startsWith("de") ? "de" : "en";
}

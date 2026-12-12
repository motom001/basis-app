// From Ablago (motom001/dms), shared/src/sprachen/{de,en}/konten.json (keys "verwaltung.*").

/** The languages of the admin mode texts. German is the first further language after English. */
export type Locale = "en" | "de";

const en = {
  appFallback: "the app",
  start: "Administer {app}",
  again: "Administer again",
  end: "End administration",
  line: "Administration",
  minutesLeft: "{minutes} min left",
  active: "in administration mode",
  others: "Also in administration mode right now: {names}",
  otherPerson: "{name} (since {time})",
  confirmText:
    "Please sign in again. Afterwards you are in administration mode until you end it or do nothing for {minutes} minutes.",
  expiredTitle: "Administration mode expired",
  expiredText:
    "After {minutes} minutes without activity, administration mode has ended. Sign in again and it continues.",
  againTitle: "Continue administering?",
  againText:
    "Administration mode has expired. You already signed in again today in this browser – one click and you continue administering.",
  signInRequired: "Please sign in.",
  notAdmin: "You may not administer {app}.",
  actingFor: "While you work on behalf of another person, there is no administration mode.",
  notFresh: "Please sign in again to administer {app}.",
  notInMode:
    "That’s only possible in administration mode. Choose “Administer {app}” in the user menu.",
} as const;

export type TextKey = keyof typeof en;

const de: Record<TextKey, string> = {
  appFallback: "die App",
  start: "{app} verwalten",
  again: "Wieder verwalten",
  end: "Verwaltung beenden",
  line: "Verwaltung",
  minutesLeft: "noch {minutes} Min.",
  active: "im Verwaltungsmodus",
  others: "Gerade auch im Verwaltungsmodus: {names}",
  otherPerson: "{name} (seit {time})",
  confirmText:
    "Bitte melde dich erneut an. Danach bist du im Verwaltungsmodus, bis du ihn beendest oder {minutes} Minuten nichts tust.",
  expiredTitle: "Verwaltungsmodus abgelaufen",
  expiredText:
    "Nach {minutes} Minuten ohne Aktivität ist der Verwaltungsmodus beendet. Melde dich erneut an, dann geht es weiter.",
  againTitle: "Weiter verwalten?",
  againText:
    "Der Verwaltungsmodus ist abgelaufen. Du hast dich heute in diesem Browser schon erneut angemeldet – mit einem Klick verwaltest du weiter.",
  signInRequired: "Bitte melde dich an.",
  notAdmin: "Du darfst {app} nicht verwalten.",
  actingFor: "Während du im Namen einer anderen Person arbeitest, gibt es keinen Verwaltungsmodus.",
  notFresh: "Bitte melde dich erneut an, um {app} zu verwalten.",
  notInMode: "Das geht nur im Verwaltungsmodus. Wähle im Benutzermenü „{app} verwalten“.",
};

/** Both dictionaries; they have the same keys (checked by a test). */
export const texts: { en: Record<TextKey, string>; de: Record<TextKey, string> } = { en, de };

/**
 * A text in the given language (fallback English), with `{name}` placeholders filled in. `{app}` defaults to
 * "the app"; a text that starts with a placeholder starts with a capital letter.
 */
export function text(
  locale: string | null | undefined,
  key: TextKey,
  values: Record<string, string | number> = {},
): string {
  const dictionary = locale === "de" ? texts.de : texts.en;
  const template = dictionary[key] ?? texts.en[key];
  const all: Record<string, string | number> = { app: dictionary.appFallback, ...values };
  const filled = template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in all ? String(all[name]) : whole,
  );
  return template.startsWith("{") ? filled.charAt(0).toUpperCase() + filled.slice(1) : filled;
}

/** The language a request asks for: German when `Accept-Language` prefers it, otherwise English. */
export function localeOf(request: Request | null | undefined): Locale {
  const header = request?.headers.get("accept-language") ?? "";
  const first = header.split(",")[0]?.trim().toLowerCase() ?? "";
  return first.startsWith("de") ? "de" : "en";
}

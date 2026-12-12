/** The languages of the single sign-on texts. German is the first further language after English. */
export type Locale = "en" | "de";

const en = {
  // The scope on the consent page
  scopeOpenId: "Know who you are: your name, e-mail address and role",
  // Errors of the routes
  signInRequired: "Please sign in.",
  adminsOnly: "Only people who may administer can do this.",
  freshSignIn: "Please confirm your sign-in again first.",
  invalidJson: "The request is not valid JSON.",
  notFound: "This app is not known.",
  notFixed:
    "Only apps set up by an admin with a fixed client ID can be an app of this home. Apps that registered themselves cannot.",
  // Secret kind (Workbench → Encryption)
  kindSigningKey: "Single sign-on (signing key)",
  kindSigningKeyWhere:
    "nothing to enter: a new key is made by itself, the other apps fetch it on their next sign-in",
};

export type TextKey = keyof typeof en;

const de: Record<TextKey, string> = {
  scopeOpenId: "Wissen, wer du bist: Name, E-Mail-Adresse und Rolle",
  signInRequired: "Bitte melde dich an.",
  adminsOnly: "Das dürfen nur Personen, die verwalten dürfen.",
  freshSignIn: "Bitte bestätige zuerst deine Anmeldung noch einmal.",
  invalidJson: "Die Anfrage ist kein gültiges JSON.",
  notFound: "Diese App ist nicht bekannt.",
  notFixed:
    "Nur Apps, die eine Person mit Verwaltungsrechten mit fester Client-ID eingerichtet hat, können eine App dieses Zuhauses sein. Apps, die sich selbst registriert haben, nicht.",
  kindSigningKey: "Einmal anmelden (Signaturschlüssel)",
  kindSigningKeyWhere:
    "nichts einzugeben: Ein neuer Schlüssel entsteht von selbst, die anderen Apps holen ihn bei der nächsten Anmeldung",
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
  return template.replace(/\{(\w+)\}/gu, (whole, name: string) =>
    name in values ? String(values[name]) : whole,
  );
}

/** German when the language starts with `de`, otherwise English. */
export function localeFrom(value: string | null | undefined): Locale {
  return (value ?? "").trim().toLowerCase().startsWith("de") ? "de" : "en";
}

/** The language a request asks for: German when `Accept-Language` prefers it, otherwise English. */
export function localeOf(request: Request | null | undefined): Locale {
  return localeFrom(request?.headers.get("accept-language")?.split(",")[0]);
}

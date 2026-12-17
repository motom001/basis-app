// From Ablago (motom001/dms), shared/src/sprachen/{de,en}/ (api.json, mail.json, profil.json, meldungen/anmeldung.json, meldungen/http.json).
/**
 * Texts of the API keys (#45) in English and German. German texts are Ablago's, cut to what is generic; `{app}`
 * is the name of the app (Ablago, DomusVox …).
 */
const en = {
  title: "API keys",
  subtitle: "Access for other programs, such as a scanner",
  newKey: "New API key",
  name: "Name",
  level: "Permission",
  expires: "Expiry date",
  noExpiry: "no expiry",
  lastUsed: "Last used",
  never: "never",
  revoke: "Delete",
  shownOnce: "Copy the key now: it is shown in full only this once.",
  levelRead: "read only",
  levelWrite: "read and write",
  levelTool: "one tool only",
  helpRead: "Reads everything you may read, changes nothing.",
  helpWrite: "Reads and changes everything you may.",
  helpTool:
    "For home automation and displays: the key only uses this one tool. If it gets lost, someone learns at most what this tool shows.",
  nameRequired: "Please enter a name, e.g. “Office scanner”.",
  invalidLevel:
    "Permission: “read” (read only), “write” (read and write) or “tool” (one tool only).",
  unknownTool: "A key of the level “one tool only” needs one of the offered tools.",
  unknownExtra: "This extra right does not exist or does not fit the key's level.",
  invalidExpiry: "The expiry date isn’t a valid date.",
  expiryPast: "The expiry date is in the past.",
  tooMany: "At most {max} keys per user.",
  notFound: "This key doesn’t exist.",
  unknownFormat: "Unknown key format. Expected: Authorization: Bearer bas_key_…",
  invalidKey: "This API key is invalid or has been deleted.",
  expiredKey: "This API key expired on {date}.",
  accountLocked: "The user of this key is deactivated or deleted.",
  readOnlyKey: "This API key may only read.",
  toolOnlyKey: "This API key may only use “{tool}”.",
  sessionOnly: "API keys are managed in the browser, not with an API key.",
  freshSignIn: "Please sign in again to confirm this.",
  signedInAs: "Not while you are signed in as another person. Go back to your own account first.",
  signInRequired: "Please sign in.",
  adminOnly: "Only administrators may do this.",
  invalidRequest: "The request is invalid.",
  noticeSubject: "New access to your {app} account",
  noticeCreated:
    "an API key “{name}” ({level}) has just been created for your {app} account. With it, a program can access {app} in your name until it expires or is deleted.",
  noticeExtended:
    "the API key “{name}” ({level}) of your {app} account has just been given a later expiry date. With it, a program can access {app} in your name until it expires or is deleted.",
};

const de: Record<keyof typeof en, string> = {
  title: "API-Schlüssel",
  subtitle: "Zugang für andere Programme, etwa einen Scanner",
  newKey: "Neuer API-Schlüssel",
  name: "Name",
  level: "Berechtigung",
  expires: "Ablaufdatum",
  noExpiry: "kein Ablauf",
  lastUsed: "Zuletzt benutzt",
  never: "nie",
  revoke: "Löschen",
  shownOnce: "Kopiere den Schlüssel jetzt: Vollständig wird er nur dieses eine Mal angezeigt.",
  levelRead: "nur lesen",
  levelWrite: "lesen und schreiben",
  levelTool: "nur ein Werkzeug",
  helpRead: "Liest alles, was du lesen darfst, ändert nichts.",
  helpWrite: "Liest und ändert alles, was du darfst.",
  helpTool:
    "Für Hausautomatisierung und Anzeigen: Der Schlüssel nutzt nur dieses eine Werkzeug. Geht er verloren, erfährt jemand höchstens, was dieses Werkzeug zeigt.",
  nameRequired: "Bitte einen Namen angeben, z. B. „Scanner Büro“.",
  invalidLevel:
    "Berechtigung: „read“ (nur lesen), „write“ (lesen und schreiben) oder „tool“ (nur ein Werkzeug).",
  unknownTool: "Ein Schlüssel „nur ein Werkzeug“ braucht eines der angebotenen Werkzeuge.",
  unknownExtra:
    "Dieses zusätzliche Recht gibt es nicht, oder es passt nicht zur Stufe des Schlüssels.",
  invalidExpiry: "Ablaufdatum ist kein gültiges Datum.",
  expiryPast: "Das Ablaufdatum liegt in der Vergangenheit.",
  tooMany: "Höchstens {max} Schlüssel je Benutzer.",
  notFound: "Diesen Schlüssel gibt es nicht.",
  unknownFormat: "Unbekanntes Schlüsselformat. Erwartet: Authorization: Bearer bas_key_…",
  invalidKey: "Dieser API-Schlüssel ist ungültig oder wurde gelöscht.",
  expiredKey: "Dieser API-Schlüssel ist am {date} abgelaufen.",
  accountLocked: "Der Benutzer dieses Schlüssels ist deaktiviert oder gelöscht.",
  readOnlyKey: "Dieser API-Schlüssel darf nur lesen.",
  toolOnlyKey: "Dieser API-Schlüssel darf nur „{tool}“ nutzen.",
  sessionOnly: "API-Schlüssel verwaltest du im Browser, nicht mit einem API-Schlüssel.",
  freshSignIn: "Bitte melde dich zur Bestätigung erneut an.",
  signedInAs:
    "Nicht, solange du als eine andere Person angemeldet bist. Geh zuerst zurück zum eigenen Konto.",
  signInRequired: "Bitte melde dich an.",
  adminOnly: "Das dürfen nur Administratoren.",
  invalidRequest: "Die Anfrage ist ungültig.",
  noticeSubject: "Neuer Zugang zu deinem Konto in {app}",
  noticeCreated:
    "für deinen Zugang zu {app} wurde soeben ein API-Schlüssel „{name}“ ({level}) angelegt. Mit ihm kann ein Programm in deinem Namen auf {app} zugreifen, bis er abläuft oder gelöscht wird.",
  noticeExtended:
    "für deinen Zugang zu {app} hat der API-Schlüssel „{name}“ ({level}) soeben ein späteres Ablaufdatum bekommen. Mit ihm kann ein Programm in deinem Namen auf {app} zugreifen, bis er abläuft oder gelöscht wird.",
};

export const texts = { en, de } as const;
export type ApiKeyTextKey = keyof typeof en;

/** The text in this language (fallback English), with `{name}` filled in. */
export function text(
  locale: string,
  key: ApiKeyTextKey | string,
  values: Record<string, string | number> = {},
): string {
  const dict: Record<string, string> = locale.toLowerCase().startsWith("de") ? texts.de : texts.en;
  const raw = dict[key] ?? (texts.en as Record<string, string>)[key] ?? key;
  return raw.replace(/\{(\w+)\}/g, (all, name: string) =>
    values[name] === undefined ? all : String(values[name]),
  );
}

import type { Locale } from "../startup/texts.js";

const en = {
  file: "File",
  "type.object": "a section with fields",
  "type.array": "a list",
  "type.string": "a text",
  "type.integer": "a whole number",
  "type.boolean": "true or false",
  "error.const": "Unknown version. This {app} reads “{field}: {value}”.",
  "error.enum": "Allowed are: {values}.",
  "error.type": "Expected is {expected}.",
  "error.empty": "Must not be empty.",
  "error.long": "At most {max} characters.",
  "error.reference":
    "Passwords do not belong in the file. Leave the field out (then the setup asks for it) or refer to an environment variable, such as {example}.",
  "error.email": "Not a valid e-mail address.",
  "error.address": "The address must start with http:// or https://.",
  "error.pattern": "Not written in an allowed way.",
  "error.range": "Allowed is {min} to {max}.",
  "error.many": "At most {max} entries.",
  "error.required": "Missing. This field is required.",
  "error.unknown": "Unknown field. A typo, or from a newer version of {app}?",
  "error.empty-file": "The file is empty.",
  "error.too-large": "The file is too large (at most {kb} KB).",
  "error.syntax": "Not valid YAML: {message}",
} as const;

export type SetupFileTextKey = keyof typeof en;

/** Single messages in an app's own words. */
export type SetupFileWording = Partial<Record<SetupFileTextKey, string>>;

const de: Record<SetupFileTextKey, string> = {
  file: "Datei",
  "type.object": "ein Abschnitt mit Feldern",
  "type.array": "eine Liste",
  "type.string": "ein Text",
  "type.integer": "eine ganze Zahl",
  "type.boolean": "true oder false",
  "error.const": "Unbekannte Version. {app} liest hier „{field}: {value}“.",
  "error.enum": "Erlaubt sind: {values}.",
  "error.type": "Erwartet wird {expected}.",
  "error.empty": "Darf nicht leer sein.",
  "error.long": "Höchstens {max} Zeichen.",
  "error.reference":
    "Passwörter gehören nicht in die Datei. Lass das Feld weg (dann fragt die Einrichtung danach) oder verweise auf eine Umgebungsvariable, zum Beispiel {example}.",
  "error.email": "Keine gültige E-Mail-Adresse.",
  "error.address": "Die Adresse muss mit http:// oder https:// beginnen.",
  "error.pattern": "Ungültige Schreibweise.",
  "error.range": "Erlaubt ist {min} bis {max}.",
  "error.many": "Höchstens {max} Einträge.",
  "error.required": "Fehlt. Dieses Feld ist Pflicht.",
  "error.unknown": "Unbekanntes Feld. Vertippt, oder aus einer neueren Version von {app}?",
  "error.empty-file": "Die Datei ist leer.",
  "error.too-large": "Die Datei ist zu groß (höchstens {kb} KB).",
  "error.syntax": "Kein gültiges YAML: {message}",
};

/** Both dictionaries; they have the same keys (checked by a test). */
export const setupFileTexts: Record<Locale, Record<SetupFileTextKey, string>> = { en, de };

export function setupFileText(
  locale: Locale,
  key: SetupFileTextKey,
  values: Record<string, string | number> = {},
  own: SetupFileWording = {},
): string {
  return (own[key] ?? setupFileTexts[locale][key]).replace(/\{(\w+)\}/gu, (all, name: string) =>
    name in values ? String(values[name]) : all,
  );
}

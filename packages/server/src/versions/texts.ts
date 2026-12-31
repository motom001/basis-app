// From Ablago (motom001/dms), shared/src/sprachen/{de,en}/ (meldungen.fassungen.*).
/** Texts of the versions (#625) in English and German. */
const en = {
  created: "Created",
  first: "First version",
  restored: "Version {number} restored",
  changed: "{label} changed",
  change: "{label}: {before} → {after}",
  nothing: "empty",
  yes: "yes",
  no: "no",
  unknownPerson: "Somebody unknown",
  package: "Package {name}",
  automation: "Automation “{name}”",
  update: "Update to {version}",
  system: "The app",
  signInRequired: "Please sign in.",
  forbidden: "You may not see these saved versions.",
  notFound: "This saved version does not exist (any more).",
  gone: "This entry has been deleted.",
  alreadyCurrent: "This is how the entry looks already.",
  conflict: "Somebody has changed the entry in the meantime. Have a look at the list again first.",
  invalidRequest: "The request is invalid.",
};

const de: Record<keyof typeof en, string> = {
  created: "Angelegt",
  first: "Erste Fassung",
  restored: "Fassung {number} wiederhergestellt",
  changed: "{label} geändert",
  change: "{label}: {before} → {after}",
  nothing: "leer",
  yes: "ja",
  no: "nein",
  unknownPerson: "Unbekannte Person",
  package: "Paket {name}",
  automation: "Automatisierung „{name}“",
  update: "Update auf {version}",
  system: "Die App",
  signInRequired: "Bitte melde dich an.",
  forbidden: "Diese Fassungen darfst du nicht sehen.",
  notFound: "Diese Fassung gibt es nicht (mehr).",
  gone: "Dieser Eintrag wurde gelöscht.",
  alreadyCurrent: "So sieht der Eintrag schon aus.",
  conflict: "Der Eintrag wurde inzwischen geändert. Sieh dir die Liste erst noch einmal an.",
  invalidRequest: "Die Anfrage ist ungültig.",
};

export type VersionsTextKey = keyof typeof en;

export function text(
  locale: string,
  key: VersionsTextKey,
  values: Record<string, string | number> = {},
): string {
  const raw = (locale.toLowerCase().startsWith("de") ? de : en)[key];
  return raw.replace(/\{(\w+)\}/g, (all, name: string) => String(values[name] ?? all));
}

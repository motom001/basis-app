// From Ablago (motom001/dms), shared/src/sprachen/{de,en}/konten.json (systemkonten.*).
/**
 * Texts of the service accounts (#72) in English and German. German texts are Ablago's, cut to what is generic (no
 * folders, no automations). A key ending in `_one` / `_other` is chosen by the value `count`.
 */
const en = {
  title: "System accounts",
  description:
    "Accounts under which packages with code and connected programs work. They never sign in, have no password, no second factor and no API key, and can never become administrators. They may only do what was confirmed when the package was installed.",
  empty: "No system accounts yet.",
  ownerPackage: "Package",
  ownerProgram: "Program",
  ofPackage: "Service account of the package “{name}”",
  ofProgram: "Service account of the program “{name}”",
  cannotSignIn: "can’t sign in",
  rights: "Permissions: {list}",
  noRights: "No permissions.",
  lastActive: "Last active: {time}",
  neverActive: "Not active yet.",
  paused: "paused",
  pausedText:
    "This account is paused: the package’s code doesn’t run and the account can’t do anything. Its data and settings stay.",
  pause: "Pause",
  resume: "Resume",
  pauseConfirm:
    "Pause the service account of “{name}”? The package’s code stops until you resume it.",
  farReaching: "far-reaching permissions",
  farReachingText:
    "This package may change everything or read everything and access the network as well. Check on the package whether that’s what you want.",
  group_one: "System accounts ({count})",
  group_other: "System accounts ({count})",
  groupPackages_one: "{count} package",
  groupPackages_other: "{count} packages",
  groupPrograms_one: "{count} program",
  groupPrograms_other: "{count} programs",
  groupPaused_one: "{count} paused",
  groupPaused_other: "{count} paused",
  groupFarReaching_one: "{count} with far-reaching permissions",
  groupFarReaching_other: "{count} with far-reaching permissions",
  groupOpen: "Collapse system accounts",
  groupClosed: "Expand system accounts",
  showLog: "Show in the log",
  toPackage: "Go to package",
  signInRequired: "Please sign in.",
  adminOnly: "Only administrators may do this.",
  freshSignIn: "Please confirm your password first.",
  notFound: "Not found.",
  invalidRequest: "The request is invalid.",
};

type Dictionary = Record<keyof typeof en, string>;

const de: Dictionary = {
  title: "Systemkonten",
  description:
    "Konten, unter denen Pakete mit Code und verbundene Programme arbeiten. Sie melden sich nie an, haben kein Passwort, keinen zweiten Faktor und keinen API-Schlüssel und werden nie Administratoren. Sie dürfen nur, was bei der Installation des Pakets bestätigt wurde.",
  empty: "Noch keine Systemkonten.",
  ownerPackage: "Paket",
  ownerProgram: "Programm",
  ofPackage: "Systemkonto des Pakets „{name}“",
  ofProgram: "Systemkonto des Programms „{name}“",
  cannotSignIn: "nicht anmeldbar",
  rights: "Berechtigungen: {list}",
  noRights: "Keine Berechtigungen.",
  lastActive: "Zuletzt aktiv: {time}",
  neverActive: "Noch nicht aktiv.",
  paused: "angehalten",
  pausedText:
    "Dieses Systemkonto ist angehalten: Der Code des Pakets läuft nicht, und das Konto kann nichts tun. Seine Daten und Einstellungen bleiben.",
  pause: "Anhalten",
  resume: "Fortsetzen",
  pauseConfirm:
    "Das Systemkonto von „{name}“ anhalten? Der Code des Pakets steht still, bis du es fortsetzt.",
  farReaching: "weitreichende Berechtigungen",
  farReachingText:
    "Dieses Paket darf alles ändern oder alles lesen und dazu ins Netz. Prüfe beim Paket, ob du das so willst.",
  group_one: "Systemkonten ({count})",
  group_other: "Systemkonten ({count})",
  groupPackages_one: "{count} Paket",
  groupPackages_other: "{count} Pakete",
  groupPrograms_one: "{count} Programm",
  groupPrograms_other: "{count} Programme",
  groupPaused_one: "{count} angehalten",
  groupPaused_other: "{count} angehalten",
  groupFarReaching_one: "{count} mit weitreichenden Berechtigungen",
  groupFarReaching_other: "{count} mit weitreichenden Berechtigungen",
  groupOpen: "Systemkonten einklappen",
  groupClosed: "Systemkonten aufklappen",
  showLog: "Im Protokoll zeigen",
  toPackage: "Zum Paket",
  signInRequired: "Bitte melde dich an.",
  adminOnly: "Das dürfen nur Administratoren.",
  freshSignIn: "Bitte bestätige zuerst dein Passwort.",
  notFound: "Gibt es nicht.",
  invalidRequest: "Die Anfrage ist ungültig.",
};

export const texts: { en: Dictionary; de: Dictionary } = { en, de };
export type TextKey = keyof typeof en;
export type Locale = "en" | "de";

/** A text in the language (fallback English); `{name}` is filled from `values`, `count` picks `_one`/`_other`. */
export function text(
  locale: string,
  key: TextKey | string,
  values: Record<string, string | number> = {},
): string {
  const dict: Record<string, string> = locale.toLowerCase().startsWith("de") ? texts.de : texts.en;
  const fallback: Record<string, string> = texts.en;
  const plural =
    typeof values.count === "number" ? `${key}_${values.count === 1 ? "one" : "other"}` : null;
  const raw = (plural && (dict[plural] ?? fallback[plural])) ?? dict[key] ?? fallback[key] ?? key;
  return raw.replace(/\{(\w+)\}/g, (all, name: string) =>
    values[name] === undefined ? all : String(values[name]),
  );
}

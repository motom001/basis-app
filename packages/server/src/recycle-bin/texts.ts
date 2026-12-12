// From Ablago (motom001/dms), shared/src/sprachen/{de,en}/ (papierkorb.*, dienst.*, teile.*).
/**
 * Texts of the recycle bin (#34) in English and German. German texts are Ablago's, cut to what is generic (an
 * "entry" rather than a "folder"). A key ending in `_one` / `_other` is chosen by the value `count`.
 */
const en = {
  title: "Recycle bin",
  empty: "The recycle bin is empty.",
  emptyBin: "Empty recycle bin",
  deletedBy: "Deleted by",
  deletedAt: "Deleted",
  restore: "Restore",
  deleteForGood: "Delete for good",
  searchLabel: "Search the recycle bin",
  daysField: "Days in the recycle bin",
  daysHint: "0 = no recycle bin, deleting is final straight away.",
  retentionLine_one: "Deleted items stay in the recycle bin for one day – change under {link}.",
  retentionLine_other:
    "Deleted items stay in the recycle bin for {count} days – change under {link}.",
  retentionOff:
    "The recycle bin is switched off: deleting is final straight away – change under {link}.",
  switchOffTitle: "Switch off the recycle bin?",
  switchOffConfirm_one: "Whatever is in it is permanently deleted immediately.",
  switchOffConfirm_other: "All {count} entries in it are permanently deleted immediately.",
  switchOffButton: "Switch off and empty",
  emptyOnSignOut: "Empty when signing out",
  deletedTogether_one: "Deleted together with {count} other entry – they come back together.",
  deletedTogether_other: "Deleted together with {count} other entries – they come back together.",
  invalidDays: "Please enter a whole number from 0 to 3650 days (0 = no recycle bin).",
  notInBin: "This entry isn’t in the recycle bin (any more).",
  alreadyInBin: "This is already in the recycle bin.",
  unknownKind: "The app no longer knows the kind “{kind}”.",
  nothingSelected: "Nothing selected.",
  tooMany: "At most {max} at once.",
  notRestored: "Could not be restored.",
  notDeleted: "Could not be deleted.",
  signInRequired: "Please sign in.",
  adminOnly: "Only administrators may do this.",
  notFound: "Not found.",
  invalidRequest: "The request is invalid.",
};

const de: Record<keyof typeof en, string> = {
  title: "Papierkorb",
  empty: "Der Papierkorb ist leer.",
  emptyBin: "Papierkorb leeren",
  deletedBy: "Gelöscht von",
  deletedAt: "Gelöscht",
  restore: "Wiederherstellen",
  deleteForGood: "Endgültig löschen",
  searchLabel: "Papierkorb durchsuchen",
  daysField: "Tage im Papierkorb",
  daysHint: "0 = kein Papierkorb, Löschen ist sofort endgültig.",
  retentionLine_one: "Gelöschtes bleibt einen Tag im Papierkorb – ändern unter {link}.",
  retentionLine_other: "Gelöschtes bleibt {count} Tage im Papierkorb – ändern unter {link}.",
  retentionOff:
    "Der Papierkorb ist ausgeschaltet: Löschen ist sofort endgültig – ändern unter {link}.",
  switchOffTitle: "Papierkorb ausschalten?",
  switchOffConfirm_one: "Was darin liegt, wird sofort endgültig gelöscht.",
  switchOffConfirm_other: "Alle {count} Einträge darin werden sofort endgültig gelöscht.",
  switchOffButton: "Ausschalten und leeren",
  emptyOnSignOut: "Beim Abmelden leeren",
  deletedTogether_one:
    "Zusammen mit {count} weiteren Eintrag gelöscht – sie kommen gemeinsam zurück.",
  deletedTogether_other:
    "Zusammen mit {count} weiteren Einträgen gelöscht – sie kommen gemeinsam zurück.",
  invalidDays: "Bitte eine ganze Zahl von 0 bis 3650 Tagen angeben (0 = kein Papierkorb).",
  notInBin: "Dieser Eintrag liegt nicht (mehr) im Papierkorb.",
  alreadyInBin: "Das liegt schon im Papierkorb.",
  unknownKind: "Die Art „{kind}“ kennt die App nicht mehr.",
  nothingSelected: "Nichts ausgewählt.",
  tooMany: "Höchstens {max} auf einmal.",
  notRestored: "Ließ sich nicht wiederherstellen.",
  notDeleted: "Ließ sich nicht löschen.",
  signInRequired: "Bitte melde dich an.",
  adminOnly: "Das dürfen nur Administratoren.",
  notFound: "Gibt es nicht.",
  invalidRequest: "Die Anfrage ist ungültig.",
};

export const texts = { en, de } as const;
export type Locale = keyof typeof texts;
/** A key without its plural ending. */
export type TextKey = keyof typeof en extends infer K
  ? K extends `${infer B}_one` | `${infer B}_other`
    ? B
    : K
  : never;

/** The text in this language (fallback English), with `{name}` filled in; `count` picks `_one` or `_other`. */
export function text(
  locale: string,
  key: TextKey | string,
  values: Record<string, string | number> = {},
): string {
  const dict: Record<string, string> = locale.toLowerCase().startsWith("de") ? texts.de : texts.en;
  const plural =
    typeof values.count === "number" ? `${key}_${values.count === 1 ? "one" : "other"}` : null;
  const raw =
    (plural && (dict[plural] ?? (texts.en as Record<string, string>)[plural])) ??
    dict[key] ??
    (texts.en as Record<string, string>)[key] ??
    key;
  return raw.replace(/\{(\w+)\}/g, (all, name: string) =>
    values[name] === undefined ? all : String(values[name]),
  );
}

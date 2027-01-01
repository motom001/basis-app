/**
 * Texts of reported errors (#69), English and German. After Ablago (motom001/dms),
 * web/src/werkbank/Fehlermeldungen.tsx.
 */
export const errorsEn = {
  "workbench.errors.title": "Reported errors",
  "workbench.errors.lead":
    "Errors in the browser and on the server, grouped by cause, with how often and since when. So you see problems nobody told you about.",
  "workbench.errors.lead-reports":
    "Everybody can report one, too: in the menu under their own name, with “Report an error”.",
  "workbench.errors.caught": "Caught by the app",
  "workbench.errors.privacy":
    "E-mail addresses, tokens, keys, long numbers and addresses are removed before anything is kept.",
  "workbench.errors.loading": "Loading …",
  "workbench.errors.failed": "The errors could not be loaded.",
  "workbench.errors.none": "No open error. Everything runs.",
  "workbench.errors.none-done": "No error marked as done.",
  "workbench.errors.show-done": "Show done ones",
  "workbench.errors.source.browser": "Browser",
  "workbench.errors.source.server": "Server",
  "workbench.errors.times_one": "once",
  "workbench.errors.times_other": "{count} times",
  "workbench.errors.last": "last {time}",
  "workbench.errors.where": "Where",
  "workbench.errors.how-often": "How often",
  "workbench.errors.first": "First",
  "workbench.errors.latest": "Last",
  "workbench.errors.versions": "Versions",
  "workbench.errors.areas": "Areas",
  "workbench.errors.stack": "Where in the code",
  "workbench.errors.done-by": "Marked as done by {by} on {time}",
  "workbench.errors.mark-done": "Mark as done",
  "workbench.errors.reopen": "Open again",
  "workbench.errors.remove": "Remove",
  "workbench.errors.report": "Report on GitHub",
  "workbench.errors.report-hint":
    "Opens a new issue of the app with the summary filled in. Nothing is sent until you submit it there.",
  "workbench.errors.not-found": "This error is no longer there.",
  "workbench.errors.card.title": "Reported errors",
  "workbench.errors.card.sub": "{count} in the last 24 hours",
  "workbench.errors.notice.open": "Open reported errors: {count}. Look at them and mark them done.",
  "workbench.errors.notice.action": "To the errors",
} as const;

export const errorsDe: Record<keyof typeof errorsEn, string> = {
  "workbench.errors.title": "Gemeldete Fehler",
  "workbench.errors.lead":
    "Fehler im Browser und auf dem Server, nach Ursache zusammengefasst, mit wie oft und seit wann. So siehst du Probleme, die dir niemand gesagt hat.",
  "workbench.errors.lead-reports":
    "Melden kann auch jede Person selbst: im Menü unter dem eigenen Namen, mit „Fehler melden“.",
  "workbench.errors.caught": "Von der App bemerkt",
  "workbench.errors.privacy":
    "E-Mail-Adressen, Token, Schlüssel, lange Nummern und Adressen werden entfernt, bevor etwas gespeichert wird.",
  "workbench.errors.loading": "Lade …",
  "workbench.errors.failed": "Die Fehler ließen sich nicht laden.",
  "workbench.errors.none": "Kein offener Fehler. Alles läuft.",
  "workbench.errors.none-done": "Kein Fehler als erledigt markiert.",
  "workbench.errors.show-done": "Erledigte zeigen",
  "workbench.errors.source.browser": "Browser",
  "workbench.errors.source.server": "Server",
  "workbench.errors.times_one": "einmal",
  "workbench.errors.times_other": "{count}-mal",
  "workbench.errors.last": "zuletzt {time}",
  "workbench.errors.where": "Wo",
  "workbench.errors.how-often": "Wie oft",
  "workbench.errors.first": "Zuerst",
  "workbench.errors.latest": "Zuletzt",
  "workbench.errors.versions": "Versionen",
  "workbench.errors.areas": "Bereiche",
  "workbench.errors.stack": "Wo im Code",
  "workbench.errors.done-by": "Als erledigt markiert von {by} am {time}",
  "workbench.errors.mark-done": "Als erledigt markieren",
  "workbench.errors.reopen": "Wieder öffnen",
  "workbench.errors.remove": "Entfernen",
  "workbench.errors.report": "Auf GitHub melden",
  "workbench.errors.report-hint":
    "Öffnet ein neues Issue der App mit der Zusammenfassung. Gesendet wird erst, wenn du es dort abschickst.",
  "workbench.errors.not-found": "Diesen Fehler gibt es nicht mehr.",
  "workbench.errors.card.title": "Gemeldete Fehler",
  "workbench.errors.card.sub": "{count} in den letzten 24 Stunden",
  "workbench.errors.notice.open":
    "Offene gemeldete Fehler: {count}. Sieh sie dir an und markiere sie als erledigt.",
  "workbench.errors.notice.action": "Zu den Fehlern",
};

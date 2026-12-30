/**
 * Every text of the app, in English and German. The Workbench brings its own words; here are the
 * names of the app's areas and the texts of its pages. A test checks that both languages are complete.
 */
import type { Dictionary } from "@basis-app/workbench";

const en = {
  "workbench.group.own": "Your content",
  "workbench.area.notes.name": "Notes",
  "workbench.area.notes.when": "write down, change and remove notes",
  "workbench.area.log.name": "Log",
  "workbench.area.log.when": "read the technical log, switch on debug mode",
  "workbench.area.errors.name": "Errors",
  "workbench.area.errors.when": "errors in the browser and on the server",
  "workbench.area.versions.name": "Versions",
  "workbench.area.versions.when": "the running version and the check for newer ones",

  "account.back": "Back to the Workbench",

  "notes.card": "Notes",
  "notes.lead": "The app's own area: a list in the middle, one note on the right.",
  "notes.add": "Add note",
  "notes.new": "New note",
  "notes.item": "note",
  "notes.empty": "No notes yet.",
  "notes.loading": "Loading notes …",
  "notes.failed": "The notes could not be loaded.",
  "notes.pick": "Choose a note from the list.",
  "notes.gone": "This note is no longer there.",
  "notes.title": "Title",
  "notes.text": "Text",
  "notes.remove": "Remove note",
  "notes.error.title": "Please give the note a title (up to 80 characters).",
  "notes.error.text": "Please keep the text below 2,000 characters.",
  "notes.error.other": "That did not work. Please try again.",
} satisfies Dictionary;

const de: Record<keyof typeof en, string> = {
  "workbench.group.own": "Deine Inhalte",
  "workbench.area.notes.name": "Notizen",
  "workbench.area.notes.when": "Notizen aufschreiben, ändern und entfernen",
  "workbench.area.log.name": "Protokoll",
  "workbench.area.log.when": "das technische Protokoll lesen, Fehlersuche einschalten",
  "workbench.area.errors.name": "Fehler",
  "workbench.area.errors.when": "Fehler im Browser und auf dem Server",
  "workbench.area.versions.name": "Versionen",
  "workbench.area.versions.when": "die laufende Version und die Suche nach neueren",

  "account.back": "Zurück zur Werkbank",

  "notes.card": "Notizen",
  "notes.lead": "Der eigene Bereich der App: eine Liste in der Mitte, rechts eine Notiz.",
  "notes.add": "Notiz hinzufügen",
  "notes.new": "Neue Notiz",
  "notes.item": "Notiz",
  "notes.empty": "Noch keine Notizen.",
  "notes.loading": "Notizen werden geladen …",
  "notes.failed": "Die Notizen konnten nicht geladen werden.",
  "notes.pick": "Wähle eine Notiz aus der Liste.",
  "notes.gone": "Diese Notiz gibt es nicht mehr.",
  "notes.title": "Titel",
  "notes.text": "Text",
  "notes.remove": "Notiz entfernen",
  "notes.error.title": "Bitte gib der Notiz einen Titel (bis 80 Zeichen).",
  "notes.error.text": "Bitte bleib beim Text unter 2.000 Zeichen.",
  "notes.error.other": "Das hat nicht geklappt. Bitte versuche es noch einmal.",
};

export const TEXTS = { en, de };

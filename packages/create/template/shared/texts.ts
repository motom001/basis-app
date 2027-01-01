/**
 * Every text of the app, in English and German. The Workbench brings its own words; here are the
 * names of the app's areas and the texts of its pages. A test checks that both languages are complete.
 */
import type { Dictionary } from "@basis-app/workbench";

const en = {
  // The name of the work area in the app bar: whatever fits the app ("Dashboard", "Rooms" …).
  "app.work": "Notes",

  "notes.card": "Notes",
  "notes.lead": "The app's work area: the list on the left, one note on the right.",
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

  // Lines of the log (server/notes.ts).
  "notes.log.added": "Note added",
  "notes.log.changed": "Note changed",
  "notes.log.removed": "Note removed",
} satisfies Dictionary;

const de: Record<keyof typeof en, string> = {
  "app.work": "Notizen",

  "notes.card": "Notizen",
  "notes.lead": "Der Arbeitsbereich der App: links die Liste, rechts eine Notiz.",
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

  "notes.log.added": "Notiz angelegt",
  "notes.log.changed": "Notiz geändert",
  "notes.log.removed": "Notiz entfernt",
};

export const TEXTS = { en, de };

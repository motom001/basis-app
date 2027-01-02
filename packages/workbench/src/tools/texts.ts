/**
 * Texts of the area "Tools" (ADR 0005), English and German. Words after the glossary: a tool (Werkzeug) is what the
 * app can be asked to do, a connection (Verbindung) a device of a package, the level (Berechtigungsstufe) None,
 * Read, Write after confirmation, Write. Calling a tool is "Call" (Aufrufen): it runs for real, unlike "Try out" of
 * a package. `{name}` is a person, a connection or a tool.
 */
export const toolsEn = {
  "workbench.area.tools.name": "Tools",
  "workbench.area.tools.when":
    "look through everything your packages can do, and call it over the REST API",
  "workbench.tools.title": "Tools",
  "workbench.tools.lead":
    "Every tool of every package and connection, as AI assistants and the REST API offer them. Choose one to see what it does and to call it.",
  "workbench.tools.openapi": "OpenAPI",
  "workbench.tools.as": "View as",
  "workbench.tools.as.me": "Myself",
  "workbench.tools.as.assistants": "Approved AI assistants",
  "workbench.tools.as.people": "User accounts",
  "workbench.tools.as-notice":
    "You see what {name} sees, with their levels. Reading runs with their rights and stands in the log under your name; changes run only as yourself.",
  "workbench.tools.failed": "The tools could not be loaded.",
  "workbench.tools.loading": "Loading …",
  "workbench.tools.none": "No tools yet. Install a package and set up a connection.",
  "workbench.tools.none-as": "This person may use no tool.",
  "workbench.tools.search": "Search tools",
  "workbench.tools.filter": "Show only",
  "workbench.tools.filter.all": "All",
  "workbench.tools.count_one": "{shown} of {count} tool",
  "workbench.tools.count_other": "{shown} of {count} tools",
  "workbench.tools.none-found": "No tool fits the search.",
  "workbench.tools.gone": "The tool {name} is not there any more, or may not be used in this view.",
  "workbench.tools.level.read": "Read",
  "workbench.tools.level.confirm": "After confirmation",
  "workbench.tools.level.write": "Write",
  "workbench.tools.level.read.long": "Read: it only reads, nothing changes.",
  "workbench.tools.level.confirm.long":
    "Write after confirmation: it first shows what would change, then changes it once confirmed.",
  "workbench.tools.level.confirm-read.long":
    "Read after confirmation: it only reads once confirmed.",
  "workbench.tools.level.write.long": "Write: it changes something at once, without asking.",
  "workbench.tools.level": "Your level",
  "workbench.tools.level-of": "Level of {name}",
  "workbench.tools.connection": "Connection: {name}",
  "workbench.tools.what": "What it does",
  "workbench.tools.name": "Name in rights and log",
  "workbench.tools.api": "REST API",
  "workbench.tools.api-lead":
    "Scripts and other programs reach the same tools over a REST API. Its OpenAPI description holds only what the caller may use: what someone may not read is not in it.",
  "workbench.tools.api.address": "Address",
  "workbench.tools.api.description": "OpenAPI description",
  "workbench.tools.api.sign-in": "Sign-in",
  "workbench.tools.api.key": "An API key in the header “Authorization: Bearer …”.",
  "workbench.tools.api.key-link": "Make an API key",
  "workbench.tools.api-rights":
    "An API key never carries admin rights, and it never gets more than the rights of its person. Every call stands in the log.",
  "workbench.tools.call": "Call",
  "workbench.tools.call.read":
    "Calls the tool for real, with your sign-in. Reading changes nothing.",
  "workbench.tools.call.write":
    "Calls the tool for real, with your sign-in. At the level “After confirmation” you see the preview first; nothing changes before you confirm it.",
  "workbench.tools.call.no-input": "This tool takes no input.",
  "workbench.tools.call.request": "Request",
  "workbench.tools.call.send-read": "Call",
  "workbench.tools.call.send-write": "Call",
  "workbench.tools.call.preview": "Nothing has changed yet. This is what would happen:",
  "workbench.tools.call.preview-read": "Nothing has been read yet.",
  "workbench.tools.call.confirm": "Confirm and carry out",
  "workbench.tools.call.answer": "Full answer",
  "workbench.tools.call.says-failed": "The tool could not do its job. Its answer says why:",
  "workbench.tools.call.curl": "The same call in a terminal",
  "workbench.tools.call.json": "A field with a list or an object holds no valid JSON.",
  "workbench.tools.call.failed": "The server could not be reached.",
  "workbench.tools.call.address": "Address",
  "workbench.tools.call.as-write":
    "In someone else's view you can only call read tools. Choose “Myself” to change something.",
  "workbench.tools.required": "required",
  "workbench.tools.try": "Test",
  "workbench.tools.try.summary": "Pick a tool of this connection and see what comes back",
  "workbench.tools.pick": "Tool",
  "workbench.tools.reads": "Only reads",
  "workbench.tools.changes": "Changes something",
  "workbench.tools.none-connection": "This connection offers no tools yet.",
  "workbench.tools.choose": "Choose …",
  "workbench.tools.yes": "yes",
  "workbench.tools.no": "no",
};

export const toolsDe: Record<keyof typeof toolsEn, string> = {
  "workbench.area.tools.name": "Werkzeuge",
  "workbench.area.tools.when":
    "alles durchsehen, was deine Pakete können, und es über die REST-API aufrufen",
  "workbench.tools.title": "Werkzeuge",
  "workbench.tools.lead":
    "Jedes Werkzeug jedes Pakets und jeder Verbindung, so wie KI-Assistenten und die REST-API sie anbieten. Wähle eins, um zu sehen, was es tut, und um es aufzurufen.",
  "workbench.tools.openapi": "OpenAPI",
  "workbench.tools.as": "Ansehen als",
  "workbench.tools.as.me": "Ich selbst",
  "workbench.tools.as.assistants": "Zugelassene KI-Assistenten",
  "workbench.tools.as.people": "Benutzerkonten",
  "workbench.tools.as-notice":
    "Du siehst, was {name} sieht, mit dessen Berechtigungsstufen. Lesen läuft mit dessen Berechtigungen und steht unter deinem Namen im Protokoll; ändern kannst du nur als du selbst.",
  "workbench.tools.failed": "Die Werkzeuge ließen sich nicht laden.",
  "workbench.tools.loading": "Lädt …",
  "workbench.tools.none":
    "Noch keine Werkzeuge. Installiere ein Paket und richte eine Verbindung ein.",
  "workbench.tools.none-as": "Diese Person darf kein Werkzeug verwenden.",
  "workbench.tools.search": "Werkzeuge suchen",
  "workbench.tools.filter": "Nur zeigen",
  "workbench.tools.filter.all": "Alle",
  "workbench.tools.count_one": "{shown} von {count} Werkzeug",
  "workbench.tools.count_other": "{shown} von {count} Werkzeugen",
  "workbench.tools.none-found": "Kein Werkzeug passt zur Suche.",
  "workbench.tools.gone":
    "Das Werkzeug {name} gibt es nicht mehr, oder es darf in dieser Ansicht nicht verwendet werden.",
  "workbench.tools.level.read": "Lesen",
  "workbench.tools.level.confirm": "Nach Bestätigung",
  "workbench.tools.level.write": "Schreiben",
  "workbench.tools.level.read.long": "Lesen: Es liest nur, nichts ändert sich.",
  "workbench.tools.level.confirm.long":
    "Schreiben nach Bestätigung: Es zeigt erst, was sich ändern würde, und ändert es nach der Bestätigung.",
  "workbench.tools.level.confirm-read.long":
    "Lesen nach Bestätigung: Es liest erst, wenn du bestätigt hast.",
  "workbench.tools.level.write.long": "Schreiben: Es ändert sofort, ohne Rückfrage.",
  "workbench.tools.level": "Deine Berechtigungsstufe",
  "workbench.tools.level-of": "Berechtigungsstufe von {name}",
  "workbench.tools.connection": "Verbindung: {name}",
  "workbench.tools.what": "Was es tut",
  "workbench.tools.name": "Name in Berechtigungen und Protokoll",
  "workbench.tools.api": "REST-API",
  "workbench.tools.api-lead":
    "Skripte und andere Programme erreichen dieselben Werkzeuge über eine REST-API. Ihre OpenAPI-Beschreibung enthält nur, was der Aufrufer verwenden darf: Was jemand nicht lesen darf, steht nicht darin.",
  "workbench.tools.api.address": "Adresse",
  "workbench.tools.api.description": "OpenAPI-Beschreibung",
  "workbench.tools.api.sign-in": "Anmeldung",
  "workbench.tools.api.key": "Ein API-Schlüssel im Header „Authorization: Bearer …“.",
  "workbench.tools.api.key-link": "API-Schlüssel anlegen",
  "workbench.tools.api-rights":
    "Ein API-Schlüssel hat nie Admin-Rechte und nie mehr als die Berechtigungen seiner Person. Jeder Aufruf steht im Protokoll.",
  "workbench.tools.call": "Aufrufen",
  "workbench.tools.call.read":
    "Ruft das Werkzeug wirklich auf, mit deiner Anmeldung. Lesen ändert nichts.",
  "workbench.tools.call.write":
    "Ruft das Werkzeug wirklich auf, mit deiner Anmeldung. Bei „Nach Bestätigung“ siehst du erst die Vorschau; vor deiner Bestätigung ändert sich nichts.",
  "workbench.tools.call.no-input": "Dieses Werkzeug braucht keine Eingabe.",
  "workbench.tools.call.request": "Anfrage",
  "workbench.tools.call.send-read": "Aufrufen",
  "workbench.tools.call.send-write": "Aufrufen",
  "workbench.tools.call.preview": "Noch ist nichts geändert. Das würde passieren:",
  "workbench.tools.call.preview-read": "Noch ist nichts gelesen.",
  "workbench.tools.call.confirm": "Bestätigen und ausführen",
  "workbench.tools.call.answer": "Ganze Antwort",
  "workbench.tools.call.says-failed":
    "Das Werkzeug konnte seine Aufgabe nicht erledigen. Seine Antwort sagt, warum:",
  "workbench.tools.call.curl": "Derselbe Aufruf im Terminal",
  "workbench.tools.call.json":
    "Ein Feld mit einer Liste oder einem Objekt enthält kein gültiges JSON.",
  "workbench.tools.call.failed": "Der Server war nicht erreichbar.",
  "workbench.tools.call.address": "Adresse",
  "workbench.tools.call.as-write":
    "In der Sicht eines anderen kannst du nur lesende Werkzeuge aufrufen. Wähle „Ich selbst“, um etwas zu ändern.",
  "workbench.tools.required": "Pflicht",
  "workbench.tools.try": "Testen",
  "workbench.tools.try.summary":
    "Ein Werkzeug dieser Verbindung auswählen und sehen, was zurückkommt",
  "workbench.tools.pick": "Werkzeug",
  "workbench.tools.reads": "Liest nur",
  "workbench.tools.changes": "Ändert etwas",
  "workbench.tools.none-connection": "Diese Verbindung bietet noch keine Werkzeuge.",
  "workbench.tools.choose": "Wählen …",
  "workbench.tools.yes": "ja",
  "workbench.tools.no": "nein",
};

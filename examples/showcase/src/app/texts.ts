/**
 * The showcase's own texts (#166). The Workbench brings its own words in German and English; an app
 * adds the names of its areas and groups and the texts of its own pages. Every key exists in both
 * languages; a test checks it.
 */
import type { Dictionary } from "@basis-app/workbench";

const en = {
  "showcase.name": "basis-app showcase",
  "showcase.bar.label": "Showcase",
  "showcase.bar.language": "Language",
  "showcase.bar.restart": "Start again",
  "showcase.bar.restart.ask":
    "Remove everything the showcase kept in this browser and start with the demo house again?",
  "showcase.bar.source": "Source code",
  "showcase.bar.manual": "Manual",
  "showcase.banner.title": "Showcase with sample data.",
  "showcase.bar.note":
    "Runs entirely in your browser and keeps everything there; nothing is sent anywhere. System health, connected services, packages and backups show made-up values.",
  "showcase.bar.note-server":
    "Sign-in, users and system accounts are real and kept on this server. Everything else runs in your browser with made-up data; system health, connected services, packages and backups show made-up values.",
  "showcase.sample.title": "Sample values, not measured.",
  "showcase.sample.health":
    "A browser cannot measure CPU, memory, network or storage; these figures are made up. On a real server the Workbench reads them from the container's cgroup and /proc, one sample a minute, and shows what it cannot measure as such.",
  "showcase.sample.rights":
    "A made-up home with two connected apps. Changes are accepted but not kept; on a real server they apply at once to every app.",
  "showcase.sample.services":
    "There are no outside services behind the showcase; these calls are made up. On a real server every call to an outside service is counted here as it happens.",
  "showcase.sample.packages":
    "Installed packages, catalogues and plans are made-up answers; nothing is downloaded or installed. On a real server the package manager fetches signed catalogues and runs packages in its WebAssembly runner.",
  "showcase.sample.backup":
    "The backups and the off-site storage here are made-up answers; nothing is written and every run finishes at once. The key on the emergency sheet of the oldest backup is “X80z zYh2 45eP zE_y ZP8q 27eF G58_ Ifwm eWHb wBzp TqC”. On a real server the backup part of @basis-app/server makes encrypted backups of the app's data.",

  "workbench.group.home": "Your home",
  "workbench.area.rooms.name": "Rooms",
  "workbench.area.rooms.short": "Rooms",
  "workbench.area.rooms.when": "the rooms of the demo house, the app's own area",
  "workbench.area.blocks.name": "Building blocks",
  "workbench.area.blocks.when": "buttons, notices, facts, the save bar and the connection bar",
  "workbench.area.packages.name": "Packages",
  "workbench.area.packages.when": "install ready-made parts from a catalogue",
  "workbench.area.log.name": "Log",
  "workbench.area.log.when": "read the technical log, switch on debug mode",
  "workbench.area.versions.name": "Versions",
  "workbench.area.versions.when": "version, components and the check for newer versions",
  "workbench.area.versions.also": "Update|Components|Licences",
  "workbench.area.health.name": "System health",
  "workbench.area.health.when": "storage, load and the queues in the background",
  "workbench.area.backup.name": "Backup",
  "workbench.area.backup.when": "back up, check backups, schedule and restore",
  "workbench.area.backup.also": "Restore|Test restore",
  "workbench.area.services.name": "Connected services",
  "workbench.area.services.when": "calls to outside services and how they went",
  "workbench.area.errors.name": "Errors",
  "workbench.area.errors.when": "errors in the browser and on the server, as issues",

  "showcase.card.rooms": "Rooms",
  "showcase.notice.no-sensor": "One room has no temperature sensor.",
  "showcase.notice.no-sensor.open": "Open rooms",
  "showcase.notice.browser-only":
    "This showcase keeps everything in your browser. Nobody signs in: you manage everything. Try changing a design, a room or the region, then reload the page.",
  "showcase.notice.browser-only.done": "Got it",

  "showcase.rooms.title": "Rooms",
  "showcase.rooms.lead": "The app's own area: a list in the middle, the room on the right.",
  "showcase.rooms.add": "Add room",
  "showcase.rooms.new": "New room",
  "showcase.rooms.empty": "No rooms yet.",
  "showcase.rooms.loading": "Loading rooms …",
  "showcase.rooms.failed": "The rooms could not be loaded.",
  "showcase.rooms.name": "Name",
  "showcase.rooms.floor": "Floor",
  "showcase.rooms.floor.basement": "Basement",
  "showcase.rooms.floor.ground": "Ground floor",
  "showcase.rooms.floor.upper": "Upper floor",
  "showcase.rooms.floor.attic": "Attic",
  "showcase.rooms.temperature": "Target temperature (°C)",
  "showcase.rooms.sensor": "Temperature sensor",
  "showcase.rooms.sensor.none": "none",
  "showcase.rooms.remove": "Remove room",
  "showcase.rooms.removed": "The room was removed.",
  "showcase.rooms.error.name": "Please give the room a name (up to 60 characters).",
  "showcase.rooms.error.floor": "Please choose a floor.",
  "showcase.rooms.error.temperature": "Please choose a temperature between 5 and 30 °C.",
  "showcase.rooms.pick": "Choose a room on the left.",
  "showcase.home.lead":
    "The app's work area. The search on top filters the rooms; you set them up in the Workbench.",
  "showcase.home.none": "No room fits “{text}”.",
  "showcase.home.no-sensor": "no sensor",
  "showcase.search.label": "Search your rooms",
  "showcase.search.placeholder": "Search in your rooms …",
  "showcase.action.new": "+ New",

  "showcase.blocks.title": "Building blocks",
  "showcase.blocks.lead":
    "What @basis-app/ui brings: the same parts in every app of the family, in every design.",
  "showcase.blocks.buttons": "Buttons",
  "showcase.blocks.primary": "Primary",
  "showcase.blocks.normal": "Normal",
  "showcase.blocks.quiet": "Quiet",
  "showcase.blocks.danger": "Danger",
  "showcase.blocks.busy": "Saving …",
  "showcase.blocks.try-busy": "Show busy",
  "showcase.blocks.new": "new",
  "showcase.blocks.notices": "Notices",
  "showcase.blocks.notice.good": "The backup of last night is fine.",
  "showcase.blocks.notice.warn": "The disk is 85 % full.",
  "showcase.blocks.notice.bad": "The heating does not answer.",
  "showcase.blocks.notice.info": "A new version is out.",
  "showcase.blocks.tags": "Tags and counts",
  "showcase.blocks.facts": "Facts",
  "showcase.blocks.facts.house": "House",
  "showcase.blocks.facts.rooms": "Rooms",
  "showcase.blocks.facts.since": "Set up",
  "showcase.blocks.disclosure": "Folded details",
  "showcase.blocks.disclosure.body":
    "Details that most people do not need stay folded; one click shows them.",
  "showcase.blocks.save": "Save bar",
  "showcase.blocks.save.lead":
    "Change the name: the save bar appears, and leaving the page asks first.",
  "showcase.blocks.save.name": "Name of the house",
  "showcase.blocks.save.saved": "Saved (only in this browser).",
  "showcase.blocks.status": "Status banners",
  "showcase.blocks.status.lead":
    "The connection bar shows on top when the app cannot be reached, when it is back, and when a new version runs. Here you play the server.",
  "showcase.blocks.status.down": "Server unreachable",
  "showcase.blocks.status.up": "Server back",
  "showcase.blocks.status.version": "New version",
  "showcase.blocks.errors": "Errors",
  "showcase.blocks.errors.lead":
    "Errors in the browser are reported to the Workbench by themselves. Throw one and look at Errors.",
  "showcase.blocks.errors.throw": "Throw a test error",
  "showcase.blocks.tips": "Tour and tip of the day",
  "showcase.blocks.tips.lead":
    "Tours walk through the real screens; tips point at a place. Both come from the app, from packages or from admins.",
  "showcase.blocks.tips.start": "Start the tour",
  "showcase.blocks.tips.all": "All tours and tips",
} satisfies Dictionary;

const de: Record<keyof typeof en, string> = {
  "showcase.name": "basis-app-Vorführung",
  "showcase.bar.label": "Vorführung",
  "showcase.bar.language": "Sprache",
  "showcase.bar.restart": "Neu beginnen",
  "showcase.bar.restart.ask":
    "Alles entfernen, was die Vorführung in diesem Browser gespeichert hat, und wieder mit dem Demo-Haus beginnen?",
  "showcase.bar.source": "Quellcode",
  "showcase.bar.manual": "Handbuch",
  "showcase.banner.title": "Vorführung mit Beispieldaten.",
  "showcase.bar.note":
    "Läuft ganz in deinem Browser und speichert alles dort; nichts wird irgendwohin geschickt. Systemzustand, verbundene Dienste, Pakete und Sicherungen zeigen ausgedachte Werte.",
  "showcase.bar.note-server":
    "Anmeldung, Benutzer und Systemkonten sind echt und liegen auf diesem Server. Alles andere läuft in deinem Browser mit ausgedachten Daten; Systemzustand, verbundene Dienste, Pakete und Sicherungen zeigen ausgedachte Werte.",
  "showcase.sample.title": "Beispielwerte, nicht gemessen.",
  "showcase.sample.health":
    "Ein Browser kann CPU, Arbeitsspeicher, Netzwerk und Speicherplatz nicht messen; diese Werte sind ausgedacht. Auf einem echten Server liest die Werkbank sie aus cgroup und /proc des Containers, einmal pro Minute, und zeigt, was sich nicht messen lässt, auch so an.",
  "showcase.sample.rights":
    "Ein ausgedachtes Zuhause mit zwei verbundenen Apps. Änderungen werden angenommen, aber nicht behalten; auf einem echten Server gelten sie sofort für jede App.",
  "showcase.sample.services":
    "Hinter der Vorführung stehen keine Dienste draußen; diese Aufrufe sind ausgedacht. Auf einem echten Server wird hier jeder Aufruf an einen Dienst draußen gezählt, wenn er passiert.",
  "showcase.sample.packages":
    "Installierte Pakete, Kataloge und Pläne sind ausgedachte Antworten; nichts wird heruntergeladen oder installiert. Auf einem echten Server holt die Paketverwaltung signierte Kataloge und führt Pakete in ihrem WebAssembly-Läufer aus.",
  "showcase.sample.backup":
    "Die Sicherungen und der Speicher außer Haus hier sind ausgedachte Antworten; nichts wird geschrieben und jeder Lauf ist sofort fertig. Der Schlüssel auf dem Notfallblatt der ältesten Sicherung ist „X80z zYh2 45eP zE_y ZP8q 27eF G58_ Ifwm eWHb wBzp TqC“. Auf einem echten Server legt der Sicherungsteil von @basis-app/server verschlüsselte Sicherungen der App-Daten an.",

  "workbench.group.home": "Dein Zuhause",
  "workbench.area.rooms.name": "Räume",
  "workbench.area.rooms.short": "Räume",
  "workbench.area.rooms.when": "die Räume des Demo-Hauses, der eigene Bereich der App",
  "workbench.area.blocks.name": "Bausteine",
  "workbench.area.blocks.when":
    "Schaltflächen, Hinweise, Fakten, Speicherleiste und Verbindungsleiste",
  "workbench.area.packages.name": "Pakete",
  "workbench.area.packages.when": "fertige Teile aus einem Katalog installieren",
  "workbench.area.log.name": "Protokoll",
  "workbench.area.log.when": "das technische Protokoll lesen, Fehlersuche einschalten",
  "workbench.area.versions.name": "Versionen",
  "workbench.area.versions.when": "Version, Bestandteile und die Suche nach neueren Versionen",
  "workbench.area.versions.also": "Update|Bestandteile|Lizenzen",
  "workbench.area.health.name": "Systemzustand",
  "workbench.area.health.when": "Speicherplatz, Auslastung und die Warteschlangen im Hintergrund",
  "workbench.area.backup.name": "Sicherung",
  "workbench.area.backup.when": "sichern, Sicherungen prüfen, Zeitplan und wiederherstellen",
  "workbench.area.backup.also": "Wiederherstellen|Probe-Wiederherstellung",
  "workbench.area.services.name": "Verbundene Dienste",
  "workbench.area.services.when": "Aufrufe an Dienste draußen und wie sie liefen",
  "workbench.area.errors.name": "Fehler",
  "workbench.area.errors.when": "Fehler im Browser und auf dem Server, als Issues",

  "showcase.card.rooms": "Räume",
  "showcase.notice.no-sensor": "Ein Raum hat keinen Temperaturfühler.",
  "showcase.notice.no-sensor.open": "Räume öffnen",
  "showcase.notice.browser-only":
    "Diese Vorführung speichert alles in deinem Browser. Niemand meldet sich an: Du verwaltest alles. Ändere ein Design, einen Raum oder die Region und lade die Seite neu.",
  "showcase.notice.browser-only.done": "Verstanden",

  "showcase.rooms.title": "Räume",
  "showcase.rooms.lead": "Der eigene Bereich der App: eine Liste in der Mitte, rechts der Raum.",
  "showcase.rooms.add": "Raum hinzufügen",
  "showcase.rooms.new": "Neuer Raum",
  "showcase.rooms.empty": "Noch keine Räume.",
  "showcase.rooms.loading": "Räume werden geladen …",
  "showcase.rooms.failed": "Die Räume konnten nicht geladen werden.",
  "showcase.rooms.name": "Name",
  "showcase.rooms.floor": "Stockwerk",
  "showcase.rooms.floor.basement": "Keller",
  "showcase.rooms.floor.ground": "Erdgeschoss",
  "showcase.rooms.floor.upper": "Obergeschoss",
  "showcase.rooms.floor.attic": "Dachgeschoss",
  "showcase.rooms.temperature": "Wunschtemperatur (°C)",
  "showcase.rooms.sensor": "Temperaturfühler",
  "showcase.rooms.sensor.none": "keiner",
  "showcase.rooms.remove": "Raum entfernen",
  "showcase.rooms.removed": "Der Raum wurde entfernt.",
  "showcase.rooms.error.name": "Bitte gib dem Raum einen Namen (bis 60 Zeichen).",
  "showcase.rooms.error.floor": "Bitte wähle ein Stockwerk.",
  "showcase.rooms.error.temperature": "Bitte wähle eine Temperatur zwischen 5 und 30 °C.",
  "showcase.rooms.pick": "Wähle links einen Raum.",
  "showcase.home.lead":
    "Der Arbeitsbereich der App. Die Suche oben filtert die Räume; eingerichtet werden sie in der Werkbank.",
  "showcase.home.none": "Kein Raum passt zu „{text}“.",
  "showcase.home.no-sensor": "kein Fühler",
  "showcase.search.label": "In deinen Räumen suchen",
  "showcase.search.placeholder": "Suchen in deinen Räumen …",
  "showcase.action.new": "+ Neu",

  "showcase.blocks.title": "Bausteine",
  "showcase.blocks.lead":
    "Was @basis-app/ui mitbringt: dieselben Teile in jeder App der Familie, in jedem Design.",
  "showcase.blocks.buttons": "Schaltflächen",
  "showcase.blocks.primary": "Haupt",
  "showcase.blocks.normal": "Normal",
  "showcase.blocks.quiet": "Leise",
  "showcase.blocks.danger": "Gefahr",
  "showcase.blocks.busy": "Wird gespeichert …",
  "showcase.blocks.try-busy": "Beschäftigt zeigen",
  "showcase.blocks.new": "neu",
  "showcase.blocks.notices": "Hinweise",
  "showcase.blocks.notice.good": "Die Sicherung von heute Nacht ist in Ordnung.",
  "showcase.blocks.notice.warn": "Die Festplatte ist zu 85 % voll.",
  "showcase.blocks.notice.bad": "Die Heizung antwortet nicht.",
  "showcase.blocks.notice.info": "Eine neue Version ist erschienen.",
  "showcase.blocks.tags": "Marken und Zähler",
  "showcase.blocks.facts": "Fakten",
  "showcase.blocks.facts.house": "Haus",
  "showcase.blocks.facts.rooms": "Räume",
  "showcase.blocks.facts.since": "Eingerichtet",
  "showcase.blocks.disclosure": "Eingeklappte Details",
  "showcase.blocks.disclosure.body":
    "Details, die die meisten nicht brauchen, bleiben eingeklappt; ein Klick zeigt sie.",
  "showcase.blocks.save": "Speicherleiste",
  "showcase.blocks.save.lead":
    "Ändere den Namen: Die Speicherleiste erscheint, und beim Verlassen der Seite wird erst gefragt.",
  "showcase.blocks.save.name": "Name des Hauses",
  "showcase.blocks.save.saved": "Gespeichert (nur in diesem Browser).",
  "showcase.blocks.status": "Statusleisten",
  "showcase.blocks.status.lead":
    "Die Verbindungsleiste erscheint oben, wenn die App nicht erreichbar ist, wenn sie wieder da ist und wenn eine neue Version läuft. Hier spielst du den Server.",
  "showcase.blocks.status.down": "Server nicht erreichbar",
  "showcase.blocks.status.up": "Server wieder da",
  "showcase.blocks.status.version": "Neue Version",
  "showcase.blocks.errors": "Fehler",
  "showcase.blocks.errors.lead":
    "Fehler im Browser landen von selbst in der Werkbank. Wirf einen und schau unter Fehler nach.",
  "showcase.blocks.errors.throw": "Testfehler werfen",
  "showcase.blocks.tips": "Rundgang und Tipp des Tages",
  "showcase.blocks.tips.lead":
    "Rundgänge führen durch die echten Seiten; Tipps zeigen auf eine Stelle. Beide kommen von der App, von Paketen oder von Admins.",
  "showcase.blocks.tips.start": "Rundgang starten",
  "showcase.blocks.tips.all": "Alle Rundgänge und Tipps",
};

export const SHOWCASE_TEXTS: Readonly<Record<"de" | "en", Dictionary>> = { en, de };

/** Texts of maintenance mode (#557), from Ablago, English and German. */
export const maintenanceEn = {
  "workbench.area.maintenance-mode.name": "Maintenance mode",
  "workbench.area.maintenance-mode.when":
    "lock out everyone else, AI assistants and programs for a while",
  "workbench.area.maintenance-mode.also": "Lock|Sign everyone out|Update|Sessions|Emergency",
  "workbench.maintenance.lead":
    "Switch it on before an update, a restore or while you set something up. First everyone sees a notice with a countdown and can save their work; then everyone except you is signed out, AI assistants and other programs get the answer “is being maintained” (503), and background work pauses.",
  "workbench.maintenance.loading": "Loading …",
  "workbench.maintenance.load-failed": "Maintenance mode could not be loaded.",
  "workbench.maintenance.failed": "That did not work. Please try again.",
  "workbench.maintenance.state": "State",
  "workbench.maintenance.stage.off": "off",
  "workbench.maintenance.stage.announced": "announced",
  "workbench.maintenance.stage.active": "on",
  "workbench.maintenance.from": "Active from",
  "workbench.maintenance.in": "{time} (in {left})",
  "workbench.maintenance.since": "Active since",
  "workbench.maintenance.locked-now": "{time} – locked immediately",
  "workbench.maintenance.by": "Switched on by",
  "workbench.maintenance.by-app": "the app itself",
  "workbench.maintenance.until": "Expected end",
  "workbench.maintenance.time": "{time}",
  "workbench.maintenance.text": "Text for everyone",
  "workbench.maintenance.text.hint": "e.g. “Restore, about 1 hour”",
  "workbench.maintenance.start": "Start",
  "workbench.maintenance.start.hint": "everyone else is signed out",
  "workbench.maintenance.start.quick": "Pick start quickly",
  "workbench.maintenance.start.15": "+15 min",
  "workbench.maintenance.start.30": "+30 min",
  "workbench.maintenance.start.60": "+1 hr",
  "workbench.maintenance.start.missing": "Please enter the start.",
  "workbench.maintenance.start.past":
    "The start is in the past. For right away please use “Lock right now”.",
  "workbench.maintenance.start.far":
    "The start may be at most 24 hours in the future, because from the announcement on only people who may administer can sign in.",
  "workbench.maintenance.end": "Expected end (optional)",
  "workbench.maintenance.end.early": "The expected end must be after the start.",
  "workbench.maintenance.plan":
    "From now on everyone sees a notice with a countdown; only people who may administer can still sign in. Everyone else is signed out at the start: {time}.",
  "workbench.maintenance.announce": "Announce maintenance",
  "workbench.maintenance.announced":
    "Maintenance announced. Everyone else is signed out at: {time}.",
  "workbench.maintenance.apply": "Apply text and end",
  "workbench.maintenance.applied": "Text and end applied.",
  "workbench.maintenance.now": "Sign everyone out now",
  "workbench.maintenance.now.ask": "Sign everyone out now? Maintenance is in effect immediately.",
  "workbench.maintenance.now.ask-count_one":
    "Sign everyone out now? One other session ends immediately.",
  "workbench.maintenance.now.ask-count_other":
    "Sign everyone out now? {count} other sessions end immediately.",
  "workbench.maintenance.now.done": "Everyone else is signed out. Maintenance mode is active.",
  "workbench.maintenance.stop": "End maintenance",
  "workbench.maintenance.stopped": "Maintenance mode ended. Everyone can sign in again.",
  "workbench.maintenance.lock": "Lock right now",
  "workbench.maintenance.lock.hint":
    "Without an announcement, e.g. after a security incident: everyone else is signed out immediately, AI assistants and programs are turned away.",
  "workbench.maintenance.lock.ask":
    "Lock right now? All other sessions end immediately, AI assistants and programs are turned away. You stay signed in.",
  "workbench.maintenance.locked":
    "Locked: everyone else is signed out, maintenance mode is active.",
  "workbench.maintenance.sessions": "Signed-in sessions",
  "workbench.maintenance.sessions.none": "Nobody is signed in.",
  "workbench.maintenance.sessions.person": "User",
  "workbench.maintenance.sessions.device": "Device",
  "workbench.maintenance.sessions.last": "Last activity",
  "workbench.maintenance.sessions.admin": "may administer",
  "workbench.maintenance.sessions.this": "this device",
  "workbench.maintenance.sessions.on": "{browser} on {system}",
  "workbench.maintenance.sessions.unknown": "unknown device",
} as const;

export const maintenanceDe: Record<keyof typeof maintenanceEn, string> = {
  "workbench.area.maintenance-mode.name": "Wartungsmodus",
  "workbench.area.maintenance-mode.when":
    "alle anderen, KI-Assistenten und Programme eine Zeit lang aussperren",
  "workbench.area.maintenance-mode.also": "Sperren|Alle abmelden|Update|Sitzungen|Notfall",
  "workbench.maintenance.lead":
    "Schalte ihn vor einem Update, vor einer Wiederherstellung oder zum Einrichten ein. Erst sehen alle einen Hinweis mit Countdown und können ihre Arbeit speichern; dann werden alle außer dir abgemeldet, KI-Assistenten und andere Programme bekommen die Antwort „wird gerade gewartet“ (503), und Hintergrundarbeiten pausieren.",
  "workbench.maintenance.loading": "Lade …",
  "workbench.maintenance.load-failed": "Der Wartungsmodus ließ sich nicht laden.",
  "workbench.maintenance.failed": "Das hat nicht geklappt. Bitte versuche es noch einmal.",
  "workbench.maintenance.state": "Stand",
  "workbench.maintenance.stage.off": "aus",
  "workbench.maintenance.stage.announced": "angekündigt",
  "workbench.maintenance.stage.active": "an",
  "workbench.maintenance.from": "Aktiv ab",
  "workbench.maintenance.in": "{time} Uhr (in {left})",
  "workbench.maintenance.since": "Aktiv seit",
  "workbench.maintenance.locked-now": "{time} Uhr – sofort gesperrt",
  "workbench.maintenance.by": "Eingeschaltet von",
  "workbench.maintenance.by-app": "der App selbst",
  "workbench.maintenance.until": "Erwartetes Ende",
  "workbench.maintenance.time": "{time} Uhr",
  "workbench.maintenance.text": "Text für alle",
  "workbench.maintenance.text.hint": "z. B. „Wiederherstellung, ca. 1 Stunde“",
  "workbench.maintenance.start": "Beginn",
  "workbench.maintenance.start.hint": "alle anderen werden abgemeldet",
  "workbench.maintenance.start.quick": "Beginn schnell wählen",
  "workbench.maintenance.start.15": "+15 min",
  "workbench.maintenance.start.30": "+30 min",
  "workbench.maintenance.start.60": "+1 Std",
  "workbench.maintenance.start.missing": "Bitte gib den Beginn an.",
  "workbench.maintenance.start.past":
    "Der Beginn liegt in der Vergangenheit. Für sofort bitte „Jetzt sofort sperren“ nutzen.",
  "workbench.maintenance.start.far":
    "Der Beginn darf höchstens 24 Stunden in der Zukunft liegen, denn ab der Ankündigung können sich nur noch Personen anmelden, die verwalten dürfen.",
  "workbench.maintenance.end": "Erwartetes Ende (optional)",
  "workbench.maintenance.end.early": "Das erwartete Ende muss nach dem Beginn liegen.",
  "workbench.maintenance.plan":
    "Ab jetzt sehen alle einen Hinweis mit Countdown; anmelden können sich nur noch Personen, die verwalten dürfen. Alle anderen werden zum Beginn abgemeldet: {time} Uhr.",
  "workbench.maintenance.announce": "Wartung ankündigen",
  "workbench.maintenance.announced":
    "Wartung angekündigt. Alle anderen werden abgemeldet: {time} Uhr.",
  "workbench.maintenance.apply": "Text und Ende übernehmen",
  "workbench.maintenance.applied": "Text und Ende übernommen.",
  "workbench.maintenance.now": "Alle jetzt abmelden",
  "workbench.maintenance.now.ask": "Alle jetzt abmelden? Die Wartung gilt sofort.",
  "workbench.maintenance.now.ask-count_one":
    "Alle jetzt abmelden? Eine andere Sitzung wird sofort beendet.",
  "workbench.maintenance.now.ask-count_other":
    "Alle jetzt abmelden? {count} andere Sitzungen werden sofort beendet.",
  "workbench.maintenance.now.done": "Alle anderen sind abgemeldet. Der Wartungsmodus ist aktiv.",
  "workbench.maintenance.stop": "Wartung beenden",
  "workbench.maintenance.stopped": "Wartungsmodus beendet. Alle können sich wieder anmelden.",
  "workbench.maintenance.lock": "Jetzt sofort sperren",
  "workbench.maintenance.lock.hint":
    "Ohne Ankündigung, z. B. nach einem Sicherheitsvorfall: Alle anderen werden sofort abgemeldet, KI-Assistenten und Programme abgewiesen.",
  "workbench.maintenance.lock.ask":
    "Jetzt sofort sperren? Alle anderen Sitzungen werden sofort beendet, KI-Assistenten und Programme abgewiesen. Du bleibst angemeldet.",
  "workbench.maintenance.locked":
    "Gesperrt: Alle anderen sind abgemeldet, der Wartungsmodus ist aktiv.",
  "workbench.maintenance.sessions": "Angemeldete Sitzungen",
  "workbench.maintenance.sessions.none": "Niemand ist angemeldet.",
  "workbench.maintenance.sessions.person": "Benutzer",
  "workbench.maintenance.sessions.device": "Gerät",
  "workbench.maintenance.sessions.last": "Letzte Aktivität",
  "workbench.maintenance.sessions.admin": "darf verwalten",
  "workbench.maintenance.sessions.this": "dieses Gerät",
  "workbench.maintenance.sessions.on": "{browser} auf {system}",
  "workbench.maintenance.sessions.unknown": "unbekanntes Gerät",
};

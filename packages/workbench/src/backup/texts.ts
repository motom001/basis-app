/**
 * Texts of the Workbench page "Backup" (#200, #204), English and German. From Ablago
 * (motom001/dms), path shared/src/sprachen/de/werkbank/sicherung.json, cut down to what every app
 * has. Messages of the server itself (errors, steps, notes) come with their text from the server.
 */
export const backupEn = {
  "workbench.backup.title": "Backup",
  "workbench.backup.lead":
    "A backup holds all data of the app at one moment, encrypted with a key derived from the app's key. Without that key no backup can be read: keep it on the emergency sheet, apart from the backups.",
  "workbench.backup.loading": "Loading …",
  "workbench.backup.failed": "The backup could not be loaded.",
  "workbench.backup.optional": "(optional)",
  "workbench.backup.cancel": "Cancel",
  "workbench.backup.save": "Save",
  "workbench.backup.saved": "Saved.",
  "workbench.backup.kind.manual": "by hand",
  "workbench.backup.kind.automatic": "automatic",
  "workbench.backup.kind.before-restore": "before a restore",
  "workbench.backup.kind.caught-up": "caught up",

  "workbench.backup.notice.open": "To the backup",
  "workbench.backup.notice.no-key": "No backup without a key: create the app's key first.",
  "workbench.backup.notice.failed": "The last backup failed.",
  "workbench.backup.notice.failed-at": "The backup of {time} failed: {reason}",
  "workbench.backup.notice.old": "The last successful backup is older than 2 days.",
  "workbench.backup.notice.sheet":
    "The emergency sheet with the current key has not been downloaded yet. Without it a backup can't be opened on a new machine, and the schedule stays off.",
  "workbench.backup.notice.sheet-link": "Download the emergency sheet",
  "workbench.backup.notice.test-failed": "The last test restore failed.",
  "workbench.backup.notice.test-old": "No successful test restore in the last 8 days.",
  "workbench.backup.notice.space":
    "Space in the backup folder is getting short: less than the minimum or than two more backups.",
  "workbench.backup.notice.same-disk":
    "The backups lie on the same disk as the data: a broken disk takes both. Copy them elsewhere too.",
  "workbench.backup.notice.plan-off": "Automatic backups are off.",

  "workbench.backup.now.title": "Back up now",
  "workbench.backup.now.last": "Last backup: {time}, {kind}.",
  "workbench.backup.now.none": "No backup yet.",
  "workbench.backup.now.lead":
    "Everything is backed up at the same moment, and the app keeps running meanwhile.",
  "workbench.backup.now.button": "Back up now",
  "workbench.backup.now.progress": "{bytes} written, since {time}. You can leave the page.",
  "workbench.backup.now.progress-of":
    "{bytes} of about {total} written, since {time}. You can leave the page.",
  "workbench.backup.now.done": "{title}: finished {time}.",
  "workbench.backup.now.failed": "{title} failed: {error}",
  "workbench.backup.reason": "What for?",
  "workbench.backup.reason.example": "e.g. Before the big update",
  "workbench.backup.upload.button": "Upload a backup …",
  "workbench.backup.upload.busy": "Uploading …",
  "workbench.backup.upload.lead":
    "A backup you downloaded earlier (.backup) goes back into the list, e.g. on a new machine. Then restore it from there.",
  "workbench.backup.upload.done": "{name} is in the list now.",

  "workbench.backup.list.title": "Backups",
  "workbench.backup.list.empty": "There are no backups in the folder yet.",
  "workbench.backup.list.by": "started by {who}",
  "workbench.backup.list.reason": "“{reason}”",
  "workbench.backup.list.download": "Download",
  "workbench.backup.list.check": "Check",
  "workbench.backup.list.restore": "Restore …",
  "workbench.backup.list.only-file": "only the file",
  "workbench.backup.list.only-file.help":
    "No metadata next to it (uploaded or copied over): the app reads versions and counts from the backup itself once the key fits.",
  "workbench.backup.list.other-key": "other key",
  "workbench.backup.list.other-key.help":
    "Made with another key: to restore it you need the emergency sheet of that time.",
  "workbench.backup.list.unchanged": "checked: unchanged",
  "workbench.backup.list.changed": "checked: changed",
  "workbench.backup.list.test-ok": "test restore ok",
  "workbench.backup.list.test-failed": "test restore failed",
  "workbench.backup.list.delete_one": "Delete {count} backup …",
  "workbench.backup.list.delete_other": "Delete {count} backups …",
  "workbench.backup.list.delete-ask_one":
    "Delete exactly this {count} backup for good? It can't be brought back.",
  "workbench.backup.list.delete-ask_other":
    "Delete exactly these {count} backups for good? They can't be brought back.",
  "workbench.backup.list.delete-yes_one": "Delete {count} backup",
  "workbench.backup.list.delete-yes_other": "Delete {count} backups",
  "workbench.backup.list.deleted_one": "{count} backup deleted.",
  "workbench.backup.list.deleted_other": "{count} backups deleted.",
  "workbench.backup.list.delete-partly": "{count} deleted; not deleted: {failed}",

  "workbench.backup.restore.title": "Restore",
  "workbench.backup.restore.lead":
    "Restore the backup of {name}: everything the app holds now is replaced by the state of then. Maintenance mode is on meanwhile, and the app may restart afterwards.",
  "workbench.backup.restore.versions": "Versions then and now",
  "workbench.backup.restore.what": "What",
  "workbench.backup.restore.then": "In the backup",
  "workbench.backup.restore.now": "Now",
  "workbench.backup.restore.key": "Key from the emergency sheet",
  "workbench.backup.restore.key-lead":
    "This backup was made with another key. Enter the key from the emergency sheet of that time; spaces don't count.",
  "workbench.backup.restore.key-check": "Check the key",
  "workbench.backup.restore.backup-first": "Back up the current state first (recommended)",
  "workbench.backup.restore.confirm": "I know that the current state will be replaced.",
  "workbench.backup.restore.button": "Restore now",
  "workbench.backup.restore.without-before": "Restore without a backup beforehand",
  "workbench.backup.restore.running": "Restoring …",
  "workbench.backup.restore.done": "Restored",
  "workbench.backup.restore.failed": "Restore failed",
  "workbench.backup.restore.of": "Backup {name}, started {time}",
  "workbench.backup.restore.done-lead":
    "The backup is in place. If the app restarts, sign in again with the credentials from the time of the backup.",

  "workbench.backup.step.before": "Back up the current state",
  "workbench.backup.step.checksum": "Compare the checksum",
  "workbench.backup.step.decrypt": "Decrypt and unpack",
  "workbench.backup.step.verify": "Check every part",
  "workbench.backup.step.switch": "Put in place",
  "workbench.backup.step.cleanUp": "Clean up",
  "workbench.backup.step.status.open": "open",
  "workbench.backup.step.status.running": "running",
  "workbench.backup.step.status.ok": "done",
  "workbench.backup.step.status.failed": "failed",
  "workbench.backup.step.status.note": "note",
  "workbench.backup.step.status.skipped": "skipped",

  "workbench.backup.test.title": "Test restore",
  "workbench.backup.test.lead":
    "A backup is only good if it can be restored. The app restores the newest one as a trial into a temporary folder, checks it and cleans up; the running app stays untouched.",
  "workbench.backup.test.light.green": "in order",
  "workbench.backup.test.light.yellow": "too old or not yet",
  "workbench.backup.test.light.red": "failed",
  "workbench.backup.test.last-ok": "Last test {time}: successful. {info}",
  "workbench.backup.test.last-failed": "Last test {time}: failed. {info}",
  "workbench.backup.test.never": "No test restore yet.",
  "workbench.backup.test.now": "Test restore now",
  "workbench.backup.test.active": "Test every week",

  "workbench.backup.plan.title": "Schedule and retention",
  "workbench.backup.plan.lead":
    "If the app was off at the set time, it backs up as soon as it runs again on the same day. Backups made by hand stay until someone deletes them.",
  "workbench.backup.plan.sheet-first":
    "Automatic backups can only be switched on once the emergency sheet has been downloaded.",
  "workbench.backup.plan.active": "Back up automatically",
  "workbench.backup.plan.frequency": "How often",
  "workbench.backup.plan.daily": "daily",
  "workbench.backup.plan.weekly": "weekly",
  "workbench.backup.plan.weekday": "Day",
  "workbench.backup.plan.time": "Time",
  "workbench.backup.plan.keep": "Keep",
  "workbench.backup.plan.keep-daily": "Days",
  "workbench.backup.plan.keep-weekly": "Weeks",
  "workbench.backup.plan.keep-monthly": "Months",
  "workbench.backup.plan.keep-lead":
    "Of the automatic backups the newest per day, per week and per month stays, as many as set.",
  "workbench.backup.plan.only-newest": "Keep only the newest locally",
  "workbench.backup.plan.only-newest-off":
    "Only possible with a copy off site whose last copy succeeded.",
  "workbench.backup.plan.minimum": "Minimum free space (GB)",
  "workbench.backup.plan.projection": "With this retention the backups take about {size}.",

  "workbench.backup.storage.title": "Storage space and location",
  "workbench.backup.storage.low": "getting short",
  "workbench.backup.storage.unknown": "unknown",
  "workbench.backup.storage.data": "Data today",
  "workbench.backup.storage.backups": "Backups",
  "workbench.backup.storage.backups-value_one": "{size} in {count} backup",
  "workbench.backup.storage.backups-value_other": "{size} in {count} backups",
  "workbench.backup.storage.projection": "Expected with the retention",
  "workbench.backup.storage.free": "Free",
  "workbench.backup.storage.free-value": "{free} of {total}",
  "workbench.backup.storage.minimum": "Stays free at least",
  "workbench.backup.storage.folder": "Backup folder",
  "workbench.backup.storage.same-disk": "The backup folder is on the same disk as the data.",
  "workbench.backup.storage.other-disk": "The backup folder is on another disk than the data.",
  "workbench.backup.storage.disk-unknown":
    "Whether the backup folder is on its own disk is not known.",
  "workbench.backup.storage.rule":
    "Stick to the 3-2-1 rule: 3 copies, on 2 different media, 1 off site. The backups are encrypted, so they may go into a cloud; the emergency sheet does not.",
};

export const backupDe: Record<keyof typeof backupEn, string> = {
  "workbench.backup.title": "Sicherung",
  "workbench.backup.lead":
    "Eine Sicherung enthält alle Daten der App zu einem Zeitpunkt, verschlüsselt mit einem Schlüssel, der aus dem Schlüssel der App abgeleitet ist. Ohne diesen Schlüssel lässt sich keine Sicherung lesen: Bewahre ihn auf dem Notfallblatt auf, getrennt von den Sicherungen.",
  "workbench.backup.loading": "Lädt …",
  "workbench.backup.failed": "Die Sicherung ließ sich nicht laden.",
  "workbench.backup.optional": "(freiwillig)",
  "workbench.backup.cancel": "Abbrechen",
  "workbench.backup.save": "Speichern",
  "workbench.backup.saved": "Gespeichert.",
  "workbench.backup.kind.manual": "von Hand",
  "workbench.backup.kind.automatic": "automatisch",
  "workbench.backup.kind.before-restore": "vor einer Wiederherstellung",
  "workbench.backup.kind.caught-up": "nachgeholt",

  "workbench.backup.notice.open": "Zur Sicherung",
  "workbench.backup.notice.no-key":
    "Ohne Schlüssel keine Sicherung: Erzeuge zuerst den Schlüssel der App.",
  "workbench.backup.notice.failed": "Die letzte Sicherung ist fehlgeschlagen.",
  "workbench.backup.notice.failed-at": "Die Sicherung vom {time} ist fehlgeschlagen: {reason}",
  "workbench.backup.notice.old": "Die letzte erfolgreiche Sicherung ist älter als 2 Tage.",
  "workbench.backup.notice.sheet":
    "Das Notfallblatt mit dem aktuellen Schlüssel ist noch nicht heruntergeladen. Ohne es lässt sich eine Sicherung auf einem neuen Gerät nicht öffnen, und der Zeitplan bleibt aus.",
  "workbench.backup.notice.sheet-link": "Notfallblatt herunterladen",
  "workbench.backup.notice.test-failed": "Die letzte Probe-Wiederherstellung ist fehlgeschlagen.",
  "workbench.backup.notice.test-old":
    "In den letzten 8 Tagen gab es keine erfolgreiche Probe-Wiederherstellung.",
  "workbench.backup.notice.space":
    "Der Platz im Sicherungsordner wird knapp: weniger als das Minimum oder als zwei weitere Sicherungen.",
  "workbench.backup.notice.same-disk":
    "Die Sicherungen liegen auf derselben Platte wie die Daten: Fällt sie aus, sind beide weg. Kopiere sie zusätzlich woandershin.",
  "workbench.backup.notice.plan-off": "Die automatische Sicherung ist aus.",

  "workbench.backup.now.title": "Jetzt sichern",
  "workbench.backup.now.last": "Letzte Sicherung: {time}, {kind}.",
  "workbench.backup.now.none": "Noch keine Sicherung.",
  "workbench.backup.now.lead":
    "Alles wird zum selben Zeitpunkt gesichert, die App läuft dabei weiter.",
  "workbench.backup.now.button": "Jetzt sichern",
  "workbench.backup.now.progress":
    "{bytes} geschrieben, seit {time}. Du kannst die Seite verlassen.",
  "workbench.backup.now.progress-of":
    "{bytes} von etwa {total} geschrieben, seit {time}. Du kannst die Seite verlassen.",
  "workbench.backup.now.done": "{title}: fertig {time}.",
  "workbench.backup.now.failed": "{title} fehlgeschlagen: {error}",
  "workbench.backup.reason": "Wozu?",
  "workbench.backup.reason.example": "z. B. Vor dem großen Update",
  "workbench.backup.upload.button": "Sicherung hochladen …",
  "workbench.backup.upload.busy": "Lädt hoch …",
  "workbench.backup.upload.lead":
    "Eine früher heruntergeladene Sicherung (.backup) kommt zurück in die Liste, etwa auf einem neuen Gerät. Von dort spielst du sie zurück.",
  "workbench.backup.upload.done": "{name} steht jetzt in der Liste.",

  "workbench.backup.list.title": "Sicherungen",
  "workbench.backup.list.empty": "Im Ordner liegt noch keine Sicherung.",
  "workbench.backup.list.by": "gestartet von {who}",
  "workbench.backup.list.reason": "„{reason}“",
  "workbench.backup.list.download": "Herunterladen",
  "workbench.backup.list.check": "Prüfen",
  "workbench.backup.list.restore": "Wiederherstellen …",
  "workbench.backup.list.only-file": "nur die Datei",
  "workbench.backup.list.only-file.help":
    "Keine Metadaten daneben (hochgeladen oder hineinkopiert): Versionen und Anzahlen liest die App aus der Sicherung selbst, sobald der Schlüssel passt.",
  "workbench.backup.list.other-key": "anderer Schlüssel",
  "workbench.backup.list.other-key.help":
    "Mit einem anderen Schlüssel erstellt: Zum Wiederherstellen brauchst du das Notfallblatt von damals.",
  "workbench.backup.list.unchanged": "geprüft: unverändert",
  "workbench.backup.list.changed": "geprüft: verändert",
  "workbench.backup.list.test-ok": "Probe in Ordnung",
  "workbench.backup.list.test-failed": "Probe fehlgeschlagen",
  "workbench.backup.list.delete_one": "{count} Sicherung löschen …",
  "workbench.backup.list.delete_other": "{count} Sicherungen löschen …",
  "workbench.backup.list.delete-ask_one":
    "Genau diese {count} Sicherung endgültig löschen? Sie lässt sich nicht zurückholen.",
  "workbench.backup.list.delete-ask_other":
    "Genau diese {count} Sicherungen endgültig löschen? Sie lassen sich nicht zurückholen.",
  "workbench.backup.list.delete-yes_one": "{count} Sicherung löschen",
  "workbench.backup.list.delete-yes_other": "{count} Sicherungen löschen",
  "workbench.backup.list.deleted_one": "{count} Sicherung gelöscht.",
  "workbench.backup.list.deleted_other": "{count} Sicherungen gelöscht.",
  "workbench.backup.list.delete-partly": "{count} gelöscht; nicht gelöscht: {failed}",

  "workbench.backup.restore.title": "Wiederherstellen",
  "workbench.backup.restore.lead":
    "Die Sicherung vom {name} zurückspielen: Alles, was die App jetzt enthält, wird durch den Stand von damals ersetzt. Währenddessen ist der Wartungsmodus an, danach startet die App eventuell neu.",
  "workbench.backup.restore.versions": "Versionen damals und heute",
  "workbench.backup.restore.what": "Was",
  "workbench.backup.restore.then": "In der Sicherung",
  "workbench.backup.restore.now": "Heute",
  "workbench.backup.restore.key": "Schlüssel vom Notfallblatt",
  "workbench.backup.restore.key-lead":
    "Diese Sicherung wurde mit einem anderen Schlüssel erstellt. Gib den Schlüssel vom Notfallblatt von damals ein; Leerzeichen zählen nicht.",
  "workbench.backup.restore.key-check": "Schlüssel prüfen",
  "workbench.backup.restore.backup-first": "Vorher den jetzigen Stand sichern (empfohlen)",
  "workbench.backup.restore.confirm": "Mir ist klar, dass der jetzige Stand ersetzt wird.",
  "workbench.backup.restore.button": "Jetzt wiederherstellen",
  "workbench.backup.restore.without-before": "Ohne Sicherung vorher wiederherstellen",
  "workbench.backup.restore.running": "Wird wiederhergestellt …",
  "workbench.backup.restore.done": "Wiederhergestellt",
  "workbench.backup.restore.failed": "Wiederherstellung fehlgeschlagen",
  "workbench.backup.restore.of": "Sicherung {name}, gestartet {time}",
  "workbench.backup.restore.done-lead":
    "Die Sicherung ist zurückgespielt. Startet die App neu, melde dich mit den Zugangsdaten vom Zeitpunkt der Sicherung an.",

  "workbench.backup.step.before": "Jetzigen Stand sichern",
  "workbench.backup.step.checksum": "Prüfsumme vergleichen",
  "workbench.backup.step.decrypt": "Entschlüsseln und auspacken",
  "workbench.backup.step.verify": "Jeden Teil prüfen",
  "workbench.backup.step.switch": "An seinen Platz bringen",
  "workbench.backup.step.cleanUp": "Aufräumen",
  "workbench.backup.step.status.open": "offen",
  "workbench.backup.step.status.running": "läuft",
  "workbench.backup.step.status.ok": "erledigt",
  "workbench.backup.step.status.failed": "fehlgeschlagen",
  "workbench.backup.step.status.note": "Hinweis",
  "workbench.backup.step.status.skipped": "übersprungen",

  "workbench.backup.test.title": "Probe-Wiederherstellung",
  "workbench.backup.test.lead":
    "Eine Sicherung ist nur gut, wenn sie sich zurückspielen lässt. Die App spielt die neueste zur Probe in einen vorläufigen Ordner, prüft sie und räumt auf; die laufende App bleibt unberührt.",
  "workbench.backup.test.light.green": "in Ordnung",
  "workbench.backup.test.light.yellow": "zu alt oder noch nie",
  "workbench.backup.test.light.red": "fehlgeschlagen",
  "workbench.backup.test.last-ok": "Letzte Probe {time}: erfolgreich. {info}",
  "workbench.backup.test.last-failed": "Letzte Probe {time}: fehlgeschlagen. {info}",
  "workbench.backup.test.never": "Noch keine Probe-Wiederherstellung.",
  "workbench.backup.test.now": "Jetzt zur Probe wiederherstellen",
  "workbench.backup.test.active": "Jede Woche prüfen",

  "workbench.backup.plan.title": "Zeitplan und Aufbewahrung",
  "workbench.backup.plan.lead":
    "War die App zur eingestellten Zeit aus, sichert sie, sobald sie am selben Tag wieder läuft. Von Hand erstellte Sicherungen bleiben, bis jemand sie löscht.",
  "workbench.backup.plan.sheet-first":
    "Die automatische Sicherung lässt sich erst einschalten, wenn das Notfallblatt heruntergeladen ist.",
  "workbench.backup.plan.active": "Automatisch sichern",
  "workbench.backup.plan.frequency": "Wie oft",
  "workbench.backup.plan.daily": "täglich",
  "workbench.backup.plan.weekly": "wöchentlich",
  "workbench.backup.plan.weekday": "Tag",
  "workbench.backup.plan.time": "Uhrzeit",
  "workbench.backup.plan.keep": "Aufbewahren",
  "workbench.backup.plan.keep-daily": "Tage",
  "workbench.backup.plan.keep-weekly": "Wochen",
  "workbench.backup.plan.keep-monthly": "Monate",
  "workbench.backup.plan.keep-lead":
    "Von den automatischen Sicherungen bleibt die neueste je Tag, je Woche und je Monat, so viele wie eingestellt.",
  "workbench.backup.plan.only-newest": "Lokal nur die neueste behalten",
  "workbench.backup.plan.only-newest-off":
    "Nur möglich mit einer Kopie außer Haus, deren letzte Kopie geklappt hat.",
  "workbench.backup.plan.minimum": "Mindestens frei (GB)",
  "workbench.backup.plan.projection":
    "Mit dieser Aufbewahrung belegen die Sicherungen etwa {size}.",

  "workbench.backup.storage.title": "Speicherplatz und Speicherort",
  "workbench.backup.storage.low": "wird knapp",
  "workbench.backup.storage.unknown": "unbekannt",
  "workbench.backup.storage.data": "Daten heute",
  "workbench.backup.storage.backups": "Sicherungen",
  "workbench.backup.storage.backups-value_one": "{size} in {count} Sicherung",
  "workbench.backup.storage.backups-value_other": "{size} in {count} Sicherungen",
  "workbench.backup.storage.projection": "Erwartet mit der Aufbewahrung",
  "workbench.backup.storage.free": "Frei",
  "workbench.backup.storage.free-value": "{free} von {total}",
  "workbench.backup.storage.minimum": "Bleibt mindestens frei",
  "workbench.backup.storage.folder": "Sicherungsordner",
  "workbench.backup.storage.same-disk":
    "Der Sicherungsordner liegt auf derselben Platte wie die Daten.",
  "workbench.backup.storage.other-disk":
    "Der Sicherungsordner liegt auf einer anderen Platte als die Daten.",
  "workbench.backup.storage.disk-unknown":
    "Ob der Sicherungsordner auf einer eigenen Platte liegt, ist nicht bekannt.",
  "workbench.backup.storage.rule":
    "Halte dich an die 3-2-1-Regel: 3 Kopien, auf 2 verschiedenen Medien, 1 außer Haus. Die Sicherungen sind verschlüsselt und dürfen deshalb in eine Cloud, das Notfallblatt nicht.",
};

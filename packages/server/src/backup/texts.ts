// From Ablago (motom001/dms), shared/src/sprachen/{de,en}/meldungen/sicherung.json (keys sicherung.* and wiederherstellung.*).
/** Texts of the backup module in English and German, with identical keys. */

const en = {
  "error.other": "{message}",
  "error.unknown": "unknown error",
  "error.signIn": "Please sign in.",
  "error.adminOnly": "Only an admin may do this.",
  "error.badRequest": "The request could not be read.",
  "error.busy": "Already running. Please wait until it has finished.",
  "error.restoreRunning":
    "A restore or test is running right now. Please wait until it has finished.",
  "error.emergencySheetFirst":
    "Automatic backup can only be switched on once you have downloaded the emergency sheet – because a backup can only be opened with the key on it.",
  "error.keepOnlyNewestWithoutOffsite":
    "“Keep only the newest locally” is only possible once an off-site backup is set up and its last copy succeeded – otherwise there would be no older backup left.",
  "error.numberBetween": "Please enter a number between {min} and {max}.",
  "error.timeFormat": "Please enter the time as HH:MM, e.g. 02:00.",
  "error.frequency": "Frequency: daily or weekly.",
  "error.weekday": "Weekday: 1 (Monday) to 7 (Sunday).",
  "error.invalidName": "Invalid backup name.",
  "error.notFound": "This backup doesn’t exist (any more).",
  "error.metadataMissing": "The metadata for this backup is missing.",
  "error.namesList": "Please choose one or more backups.",
  "error.noKey": "No backup without a key: create the key first.",
  "error.tooLittleSpace":
    "Not enough free space in the backup folder: {free} GB free, at least {minimum} GB set.",
  "error.spaceWillNotLast":
    "There probably isn’t enough space for the next backup: {free} GB free, the backup needs about {estimated} GB, and {minimum} GB should stay free afterwards. The backup was skipped so the disk doesn’t fill up.",
  "error.reasonInvalid": 'Please give "What for?" as a short text of at most {max} characters.',
  "error.uploadName": "Please choose a backup file ending in {extension} or .zip.",
  "error.exists": "A backup with this name is already in the folder.",
  "error.uploadEmpty": "The uploaded file is empty.",
  "error.uploadSpace":
    "Not enough free space for this file: {free} GB free, the file needs {size} GB, and {minimum} GB should stay free.",
  "error.invalidItemPath": "The source {source} handed over an item with an invalid path.",
  "format.notBackup": "This is not a backup file (or an unknown format).",
  "format.headerDamaged": "The header of the backup file is damaged.",
  "format.unknownFormat":
    "The backup has format {format}; this installation knows format {known}. Update the app.",
  "format.truncated": "The backup file ends unexpectedly (incomplete or damaged).",
  "format.wrongKey": "The backup could not be decrypted: wrong key, or the file was changed.",
  "format.damagedEntry": "The backup file is damaged (unknown entry).",
  "format.trailingData": "More data follows the end of the backup – the file is damaged.",
  "format.noManifest":
    "The backup does not begin with its table of contents – the file is damaged.",
  "run.check": "Checksum of {name}",
  "run.manual": "Backup",
  "run.automatic": "Automatic backup",
  "run.before-restore": "Backup before the restore",
  "kind.manual": "by hand",
  "kind.automatic": "automatic",
  "kind.before-restore": "before a restore",
  "kind.caughtUp": "caught up",
  "step.prepare": "Preparing",
  "step.snapshot": "Snapshot: {source}",
  "step.source": "Backing up: {source}",
  "step.finishing": "Finishing",
  "step.finished": "Finished",
  "step.aborted": "Aborted",
  "step.checksum": "Calculate checksum",
  "step.decrypt": "Decrypt",
  "restoreStep.before": "Backup of the current state",
  "restoreStep.checksum": "Checksum of the file",
  "restoreStep.decrypt": "Decrypting and restoring",
  "restoreStep.verify": "Checking the data",
  "restoreStep.switch": "Switching over",
  "restoreStep.cleanUp": "Tidying up",
  "restore.busy": "A backup, check or restore is already running.",
  "restore.keyInvalid":
    "The key entered doesn’t have the right form: 43 characters from A–Z, a–z, 0–9, - and _ (spaces don’t count).",
  "restore.keyMismatch":
    "The key entered has the fingerprint {given}; the backup needs {needed}. Use the emergency sheet for this backup.",
  "restore.keyNeeded":
    "This installation’s key doesn’t match the backup (fingerprint {fingerprint}). Enter the key from the emergency sheet.",
  "restore.fileAndMetadataDiffer": "Backup file and metadata don’t match (different keys).",
  "restore.onlyArchive":
    "There is no metadata (.json) next to this backup – that is normal for a downloaded backup. Version and scope are read from the backup itself with the key.",
  "restore.unknownSource":
    "The backup contains “{source}”, which this installation does not know. Update the app.",
  "restore.sourceNotInBackup": "“{source}” is not in this backup and stays unchanged.",
  "restore.problems": "The backup can’t be restored ({count} problems).",
  "restore.confirm": "Please confirm that the current state will be replaced.",
  "restore.beforeFailed": "The backup of the current state failed: {reason}. Nothing was replaced.",
  "restore.beforeSkipped": "deselected – without a backup of the current state",
  "restore.beforeNoKey": "not possible without a key – the previous state is kept next to the data",
  "restore.beforeMade": "{name}",
  "restore.noChecksum": "no checksum next to it – decrypting checks whether the file is genuine",
  "restore.unchanged": "unchanged",
  "restore.checksumMismatch":
    "The checksum of the backup file doesn’t match the metadata – the file was changed or is damaged.",
  "restore.unsafePath": "Invalid path in the backup (source {source}).",
  "restore.countMismatch": "The count doesn’t match ({source}): {details}.",
  "restore.itemMissing": "The backup holds no data of {source}.",
  "restore.databaseDamaged": "The database {source} in the backup is damaged: {result}",
  "restore.newerDatabase":
    "The backup comes from a newer version of the app ({file} is unknown here). Update the app first.",
  "restore.itemsRead": "{count} items read and decrypted",
  "restore.verified": "{details}",
  "restore.testOk": "Test restore successful",
  "restore.noBackupYet": "There is no backup to check yet.",
  "restore.tooLittleSpace":
    "Not enough space for the backup: {free} GB free, about {need} GB needed.",
  "restore.previousKept": "The previous state of {source} was kept as {where}.",
  "notice.failedSubject": "Backup failed",
  "notice.failedBody":
    "The backup on {at} failed:\n\n{reason}\n\nDetails are in the Workbench under “Backup” and in the log.",
  "notice.tooOldSubject": "The last backup is too old",
  "notice.tooOldBody":
    "The last successful backup is from {at} – older than {days} days.\n\nDetails are in the Workbench under “Backup” and in the log.",
  "notice.neverBody":
    "There is no successful backup yet, although automatic backup is switched on.\n\nDetails are in the Workbench under “Backup” and in the log.",
  "notice.testFailedSubject": "Test restore failed",
  "notice.testFailedBody":
    "The test restore of the backup {name} failed:\n\n{reason}\n\nIn an emergency this backup might not be restorable. Details are in the Workbench under “Backup”.",
  // Restore with the key from the emergency sheet (#202)
  "restoreStep.key": "Key and encrypted values",
  "restore.checkWordWrong":
    "The key has the right fingerprint, but the backup’s check word can’t be read with it. Nothing was changed.",
  "restore.noCheckWord":
    "This backup holds no check word; the key was checked by its fingerprint only.",
  "restore.keyFits": "The key fits this backup (fingerprint {fingerprint}, check word readable).",
  "restore.noKeyToReencrypt":
    "There is no key in place to re-encrypt to. Put the key from the emergency sheet in place instead.",
  "restore.keyChoiceInvalid": "Choose “adopt” or “reencrypt” for the key.",
  "restore.keyKept": "The backup was made with the current key.",
  "restore.keyAdopted":
    "The key from the emergency sheet (fingerprint {fingerprint}) is now this installation’s key.",
  "restore.keyReencrypted":
    "{count} encrypted values were sealed anew with the current key (fingerprint {fingerprint}).",
  "restore.previousKeyKept": "The previous key file lies next to it as {where}.",
  "restore.allReadable": "Every encrypted value can be read.",
  "restore.someUnreadable":
    "{count} encrypted values can’t be read: {kinds}. Enter them again in the Workbench.",
  "restore.keyStepFailed":
    "The data is restored, but the key step failed: {reason}. Open the Workbench page “Encryption”.",
  "error.freshSignIn": "Please sign in again first: this step needs a fresh sign-in.",
  // Several processes, and the ZIP of a download (#512)
  "error.busyElsewhere":
    "A backup, check or restore is already running in another process of this app. Please wait until it has finished.",
  "zip.readmeName": "README.txt",
  "zip.title": "{app} backup of {date}",
  "zip.intro":
    "This ZIP contains a backup of {app}. The backup itself ({file}) is encrypted and unchanged – it can only be opened with the key from the emergency sheet. Only this file and {facts} are readable, both without personal details. The easiest way is to use the ZIP as it is.",
  "zip.kind": "Kind",
  "zip.reason": "What for",
  "zip.version": "Version",
  "zip.fingerprint": "Fingerprint of the key",
  "zip.fingerprintHint":
    "You will find this fingerprint on your emergency sheet. If it matches, that is the right key.",
  "zip.space": "Storage space",
  "zip.spaceArchive": "Size of the backup: {size}",
  "zip.spaceRestore": "To restore, the device needs about {size} of additional free space.",
  "zip.checksum": "Checksum (SHA-256) of {file}:",
  "zip.next": "What to do next",
  "zip.nextInstall": "Install {app}, at least in the version above.",
  "zip.nextFolder":
    "Put this ZIP into the backup folder of the app. It does not need to be unpacked.",
  "zip.nextRestore": "Open {app} in the browser and choose this backup to restore it.",
  "zip.nextKey":
    "Enter the key from the emergency sheet. Before restoring, {app} checks the checksum.",
  "zip.help": "More help",
  "zip.incomplete":
    "The ZIP is incomplete or damaged, e.g. after an interrupted download. Download the backup again.",
  "zip.several":
    "This ZIP contains several backups. Put each one into the backup folder on its own.",
  "zip.packed":
    "In this ZIP, “{file}” has been packed again (compressed or encrypted). Unpack it and put only “{file}” into the backup folder – or use the ZIP as it was downloaded.",
} as const;

export type TextKey = keyof typeof en;
export type Locale = "en" | "de";
export type TextValues = Record<string, string | number>;

const de: Record<TextKey, string> = {
  "error.other": "{message}",
  "error.unknown": "unbekannter Fehler",
  "error.signIn": "Bitte melde dich an.",
  "error.adminOnly": "Das darf nur ein Admin.",
  "error.badRequest": "Die Anfrage ließ sich nicht lesen.",
  "error.busy": "Es läuft bereits etwas. Bitte warten, bis das fertig ist.",
  "error.restoreRunning":
    "Gerade läuft eine Wiederherstellung oder Probe. Bitte warten, bis sie fertig ist.",
  "error.emergencySheetFirst":
    "Die automatische Sicherung lässt sich erst einschalten, wenn du das Notfallblatt heruntergeladen hast – denn nur mit dem Schlüssel darauf lässt sich eine Sicherung öffnen.",
  "error.keepOnlyNewestWithoutOffsite":
    "„Lokal nur die neueste behalten“ geht erst, wenn eine Sicherung außer Haus eingerichtet ist und ihre letzte Kopie erfolgreich war – sonst gäbe es keine ältere Sicherung mehr.",
  "error.numberBetween": "Bitte eine Zahl zwischen {min} und {max} angeben.",
  "error.timeFormat": "Die Uhrzeit bitte als HH:MM angeben, z. B. 02:00.",
  "error.frequency": "Häufigkeit: täglich oder wöchentlich.",
  "error.weekday": "Wochentag: 1 (Montag) bis 7 (Sonntag).",
  "error.invalidName": "Ungültiger Name einer Sicherung.",
  "error.notFound": "Diese Sicherung gibt es nicht (mehr).",
  "error.metadataMissing": "Zu dieser Sicherung fehlen die Metadaten.",
  "error.namesList": "Bitte eine oder mehrere Sicherungen wählen.",
  "error.noKey": "Ohne Schlüssel keine Sicherung: Erzeuge zuerst den Schlüssel.",
  "error.tooLittleSpace":
    "Zu wenig freier Speicherplatz im Sicherungsordner: {free} GB frei, mindestens {minimum} GB eingestellt.",
  "error.spaceWillNotLast":
    "Der Platz reicht für die nächste Sicherung voraussichtlich nicht: frei {free} GB, die Sicherung braucht etwa {estimated} GB, danach sollen noch {minimum} GB frei bleiben. Die Sicherung wurde ausgelassen, damit die Platte nicht vollläuft.",
  "error.reasonInvalid": "„Wozu?“ bitte als kurzen Text, höchstens {max} Zeichen.",
  "error.uploadName": "Bitte eine Sicherungsdatei wählen, die auf {extension} oder .zip endet.",
  "error.exists": "Eine Sicherung mit diesem Namen liegt schon im Ordner.",
  "error.uploadEmpty": "Die hochgeladene Datei ist leer.",
  "error.uploadSpace":
    "Zu wenig freier Speicherplatz für diese Datei: {free} GB frei, die Datei braucht {size} GB, und {minimum} GB sollen frei bleiben.",
  "error.invalidItemPath": "Die Quelle {source} hat einen Eintrag mit ungültigem Pfad geliefert.",
  "format.notBackup": "Das ist keine Sicherungsdatei (oder ein unbekanntes Format).",
  "format.headerDamaged": "Der Kopf der Sicherungsdatei ist beschädigt.",
  "format.unknownFormat":
    "Die Sicherung hat das Format {format}; diese Installation kennt Format {known}. Aktualisiere die App.",
  "format.truncated": "Die Sicherungsdatei endet unerwartet (unvollständig oder beschädigt).",
  "format.wrongKey":
    "Die Sicherung ließ sich nicht entschlüsseln: falscher Schlüssel oder die Datei wurde verändert.",
  "format.damagedEntry": "Die Sicherungsdatei ist beschädigt (unbekannter Eintrag).",
  "format.trailingData":
    "Nach dem Ende der Sicherung folgen noch Daten – die Datei ist beschädigt.",
  "format.noManifest":
    "Die Sicherung beginnt nicht mit der Inhaltsangabe – die Datei ist beschädigt.",
  "run.check": "Prüfsumme von {name}",
  "run.manual": "Sicherung",
  "run.automatic": "Automatische Sicherung",
  "run.before-restore": "Sicherung vor der Wiederherstellung",
  "kind.manual": "von Hand",
  "kind.automatic": "automatisch",
  "kind.before-restore": "vor einer Wiederherstellung",
  "kind.caughtUp": "nachgeholt",
  "step.prepare": "Vorbereiten",
  "step.snapshot": "Schnappschuss: {source}",
  "step.source": "Sichern: {source}",
  "step.finishing": "Abschließen",
  "step.finished": "Fertig",
  "step.aborted": "Abgebrochen",
  "step.checksum": "Prüfsumme berechnen",
  "step.decrypt": "Entschlüsseln",
  "restoreStep.before": "Sicherung des jetzigen Stands",
  "restoreStep.checksum": "Prüfsumme der Datei",
  "restoreStep.decrypt": "Entschlüsseln und Einspielen",
  "restoreStep.verify": "Daten prüfen",
  "restoreStep.switch": "Umschalten",
  "restoreStep.cleanUp": "Aufräumen",
  "restore.busy": "Es läuft bereits eine Sicherung, Prüfung oder Wiederherstellung.",
  "restore.keyInvalid":
    "Der eingegebene Schlüssel hat nicht die richtige Form: 43 Zeichen aus A–Z, a–z, 0–9, - und _ (Leerzeichen zählen nicht).",
  "restore.keyMismatch":
    "Der eingegebene Schlüssel hat den Fingerabdruck {given}; die Sicherung braucht {needed}. Nimm das Notfallblatt zu dieser Sicherung.",
  "restore.keyNeeded":
    "Der Schlüssel dieser Installation passt nicht zur Sicherung (Fingerabdruck {fingerprint}). Gib den Schlüssel vom Notfallblatt ein.",
  "restore.fileAndMetadataDiffer":
    "Sicherungsdatei und Metadaten passen nicht zusammen (verschiedene Schlüssel).",
  "restore.onlyArchive":
    "Neben dieser Sicherung liegen keine Angaben (.json) – das ist bei einer heruntergeladenen Sicherung so. Version und Umfang stehen mit dem Schlüssel in der Sicherung selbst.",
  "restore.unknownSource":
    "Die Sicherung enthält „{source}“, das diese Installation nicht kennt. Aktualisiere die App.",
  "restore.sourceNotInBackup": "„{source}“ ist nicht in dieser Sicherung und bleibt unverändert.",
  "restore.problems": "Die Sicherung lässt sich nicht wiederherstellen ({count} Probleme).",
  "restore.confirm": "Bitte bestätigen, dass der jetzige Stand ersetzt wird.",
  "restore.beforeFailed":
    "Die Sicherung des jetzigen Stands ist fehlgeschlagen: {reason}. Ohne sie wird nichts ersetzt.",
  "restore.beforeSkipped": "abgewählt – ohne Sicherung des jetzigen Stands",
  "restore.beforeNoKey":
    "nicht möglich ohne Schlüssel – der bisherige Stand bleibt neben den Daten liegen",
  "restore.beforeMade": "{name}",
  "restore.noChecksum": "keine Prüfsumme daneben – ob die Datei echt ist, prüft das Entschlüsseln",
  "restore.unchanged": "unverändert",
  "restore.checksumMismatch":
    "Die Prüfsumme der Sicherungsdatei stimmt nicht mit den Metadaten überein – die Datei ist verändert oder beschädigt.",
  "restore.unsafePath": "Ungültiger Pfad in der Sicherung (Quelle {source}).",
  "restore.countMismatch": "Die Anzahl stimmt nicht ({source}): {details}.",
  "restore.itemMissing": "Die Sicherung enthält keine Daten von {source}.",
  "restore.databaseDamaged": "Die Datenbank {source} in der Sicherung ist beschädigt: {result}",
  "restore.newerDatabase":
    "Die Sicherung stammt aus einer neueren Version der App ({file} ist hier unbekannt). Aktualisiere zuerst die App.",
  "restore.itemsRead": "{count} Einträge gelesen und entschlüsselt",
  "restore.verified": "{details}",
  "restore.testOk": "Probe-Wiederherstellung erfolgreich",
  "restore.noBackupYet": "Es gibt noch keine Sicherung zum Prüfen.",
  "restore.tooLittleSpace":
    "Zu wenig Platz für die Sicherung: {free} GB frei, gebraucht etwa {need} GB.",
  "restore.previousKept": "Der bisherige Stand von {source} liegt als {where} daneben.",
  "notice.failedSubject": "Sicherung fehlgeschlagen",
  "notice.failedBody":
    "Die Sicherung am {at} ist fehlgeschlagen:\n\n{reason}\n\nDetails stehen in der Werkbank unter „Sicherung“ und im Protokoll.",
  "notice.tooOldSubject": "Die letzte Sicherung ist zu alt",
  "notice.tooOldBody":
    "Die letzte erfolgreiche Sicherung ist vom {at} – älter als {days} Tage.\n\nDetails stehen in der Werkbank unter „Sicherung“ und im Protokoll.",
  "notice.neverBody":
    "Es gibt noch keine erfolgreiche Sicherung, obwohl die automatische Sicherung eingeschaltet ist.\n\nDetails stehen in der Werkbank unter „Sicherung“ und im Protokoll.",
  "notice.testFailedSubject": "Probe-Wiederherstellung fehlgeschlagen",
  "notice.testFailedBody":
    "Die probeweise Wiederherstellung der Sicherung {name} ist fehlgeschlagen:\n\n{reason}\n\nIm Ernstfall ließe sich diese Sicherung womöglich nicht einspielen. Details stehen in der Werkbank unter „Sicherung“.",
  // Restore with the key from the emergency sheet (#202)
  "restoreStep.key": "Schlüssel und verschlüsselte Werte",
  "restore.checkWordWrong":
    "Der Schlüssel hat den richtigen Fingerabdruck, aber das Prüfwort der Sicherung lässt sich damit nicht lesen. Es wurde nichts verändert.",
  "restore.noCheckWord":
    "Diese Sicherung enthält kein Prüfwort; der Schlüssel wurde nur am Fingerabdruck geprüft.",
  "restore.keyFits":
    "Der Schlüssel passt zu dieser Sicherung (Fingerabdruck {fingerprint}, Prüfwort lesbar).",
  "restore.noKeyToReencrypt":
    "Es ist kein Schlüssel da, auf den umgeschlüsselt werden kann. Übernimm stattdessen den Schlüssel vom Notfallblatt.",
  "restore.keyChoiceInvalid":
    "Wähle für den Schlüssel „übernehmen“ (adopt) oder „umschlüsseln“ (reencrypt).",
  "restore.keyKept": "Die Sicherung wurde mit dem jetzigen Schlüssel gemacht.",
  "restore.keyAdopted":
    "Der Schlüssel vom Notfallblatt (Fingerabdruck {fingerprint}) ist jetzt der Schlüssel dieser Installation.",
  "restore.keyReencrypted":
    "{count} verschlüsselte Werte wurden mit dem jetzigen Schlüssel (Fingerabdruck {fingerprint}) neu verschlüsselt.",
  "restore.previousKeyKept": "Die bisherige Schlüsseldatei liegt als {where} daneben.",
  "restore.allReadable": "Alle verschlüsselten Werte sind lesbar.",
  "restore.someUnreadable":
    "{count} verschlüsselte Werte sind nicht lesbar: {kinds}. Gib sie in der Werkbank neu ein.",
  "restore.keyStepFailed":
    "Die Daten sind wiederhergestellt, aber der Schritt mit dem Schlüssel ist fehlgeschlagen: {reason}. Öffne in der Werkbank die Seite „Verschlüsselung“.",
  "error.freshSignIn":
    "Bitte melde dich zuerst neu an: dieser Schritt braucht eine frische Anmeldung.",
  "error.busyElsewhere":
    "In einem anderen Prozess dieser App läuft schon eine Sicherung, Prüfung oder Wiederherstellung. Bitte warten, bis sie fertig ist.",
  "zip.readmeName": "LIESMICH.txt",
  "zip.title": "Sicherung von {app} vom {date}",
  "zip.intro":
    "Diese ZIP enthält eine Sicherung von {app}. Die Sicherung selbst ({file}) ist verschlüsselt und unverändert – öffnen lässt sie sich nur mit dem Schlüssel vom Notfallblatt. Lesbar sind nur diese Datei und {facts}, beide ohne persönliche Angaben. Am einfachsten nimmst du die ZIP so, wie sie ist.",
  "zip.kind": "Art",
  "zip.reason": "Wozu",
  "zip.version": "Version",
  "zip.fingerprint": "Fingerabdruck des Schlüssels",
  "zip.fingerprintHint":
    "Diesen Fingerabdruck findest du auf deinem Notfallblatt. Stimmt er überein, ist das der passende Schlüssel.",
  "zip.space": "Speicherplatz",
  "zip.spaceArchive": "Größe der Sicherung: {size}",
  "zip.spaceRestore": "Zum Wiederherstellen braucht das Gerät zusätzlich etwa {size} freien Platz.",
  "zip.checksum": "Prüfsumme (SHA-256) von {file}:",
  "zip.next": "So geht es weiter",
  "zip.nextInstall": "{app} installieren, mindestens in der Version von oben.",
  "zip.nextFolder": "Diese ZIP in den Sicherungsordner der App legen. Entpacken ist nicht nötig.",
  "zip.nextRestore": "{app} im Browser öffnen und diese Sicherung zum Wiederherstellen auswählen.",
  "zip.nextKey":
    "Den Schlüssel vom Notfallblatt eingeben. Vor dem Einspielen prüft {app} die Prüfsumme.",
  "zip.help": "Mehr Hilfe",
  "zip.incomplete":
    "Die ZIP ist unvollständig oder beschädigt, z. B. nach einem abgebrochenen Download. Lade die Sicherung noch einmal herunter.",
  "zip.several":
    "In dieser ZIP liegen mehrere Sicherungen. Lege jede für sich in den Sicherungsordner.",
  "zip.packed":
    "In dieser ZIP ist „{file}“ neu gepackt (komprimiert oder verschlüsselt). Entpacke sie und lege nur „{file}“ in den Sicherungsordner – oder nimm die ZIP so, wie sie heruntergeladen wurde.",
};

export const texts: Record<Locale, Record<TextKey, string>> = { en, de };

/** A text in a language (fallback English) with `{name}` placeholders filled. */
export function text(locale: string, key: TextKey, values: TextValues = {}): string {
  const dict = texts[locale as Locale] ?? texts.en;
  const template = dict[key] ?? texts.en[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (all, name: string) =>
    name in values ? String(values[name]) : all,
  );
}

/** The language of a request: German when `Accept-Language` prefers it, else English. */
export function localeOf(acceptLanguage: string | null | undefined): Locale {
  const first = (acceptLanguage ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
  return first.startsWith("de") ? "de" : "en";
}

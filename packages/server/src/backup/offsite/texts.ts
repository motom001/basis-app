// From Ablago (motom001/dms), shared/src/sprachen/{de,en}/meldungen/sicherung.json (keys sicherung.extern.* and sicherung.entfernt.*).
/** Texts of the off-site copy in English and German, with identical keys. */

const en = {
  "error.other": "{message}",
  "error.signIn": "Please sign in.",
  "error.adminOnly": "Only an admin may do this.",
  "error.freshSignIn": "Please sign in again to change the off-site target.",
  "error.badRequest": "The request could not be read.",
  "error.notConfigured": "No off-site target is set up yet.",
  "error.disabled": "The off-site copy is switched off.",
  "error.url":
    "Please enter the address of the WebDAV folder, e.g. https://cloud.example.org/remote.php/dav/files/sam/.",
  "error.https":
    "The address must begin with https:// – http:// is only allowed for a device in the home network.",
  "error.urlCredentials": "Please enter user and password in their own fields, not in the address.",
  "error.folder": "The folder may contain letters, digits, - _ . and / but no “..”.",
  "error.user": "Please enter the user name (at most 200 characters).",
  "error.passwordMissing": "Please enter the password.",
  "error.password": "The password may have at most 500 characters.",
  "error.retention": "Retention off site: whole numbers from 0 to {max}.",
  "error.verify": "Checking: size or checksum.",
  "error.invalidName": "Invalid backup name.",
  "error.localMissing": "This backup is no longer in the backup folder.",
  "error.alreadyLocal": "This backup is already in the backup folder.",
  "error.notAtTarget": "This backup is not at the target.",
  "error.noChecksum":
    "The metadata (.json) with the checksum is missing at the target – the backup can’t be fetched back safely. Download the file from the target by hand.",
  "error.sizeMismatch":
    "The copy at the target has {actual} bytes instead of {expected} – it was not stored completely.",
  "error.checksumMismatch":
    "The checksum of the file does not match – the copy is changed or damaged.",
  "error.busy": "Already running. Please wait until it has finished.",
  "error.tooLittleSpace": "Not enough free space in the backup folder for {size} MB.",
  "target.auth": "The target refused the sign-in (user or password wrong, or no right to write).",
  "target.notFound": "The folder at the target does not exist and could not be created.",
  "target.full": "The storage at the target is full.",
  "target.redirect":
    "The target answered with a redirect – please enter the final address (redirects are not followed).",
  "target.status": "The target answered with HTTP {status}.",
  "target.network": "The target can’t be reached: {message}",
  "target.timeout": "The target did not answer in time.",
  "target.badList": "The target sent a list that could not be read.",
  "state.in-transit": "in transit",
  "state.copied": "copied",
  "state.failed": "failed",
  "state.verified.size": "copied, size confirmed",
  "state.verified.checksum": "copied, checksum confirmed",
  "test.ok": "Connection works: signed in, folder can be written.",
  "packages.status": "status: one of {values}.",
  "packages.verification": "verification: one of {values}.",
  "packages.verifiedHow": "“verified” needs a verification by checksum or sample.",
  "packages.copiedHow": "With a checksum or sample the status is “verified”.",
  "packages.failedWhy": "Please give a reason with “failed”.",
  "packages.notTold": "This package was not told about this backup.",
  "packages.noMetadata": "The metadata of this backup is missing.",
  "packages.offset": "offset: 0 to {max}.",
  "packages.length": "length: 1 to {max} bytes.",
  "packages.notAsked": "This backup was not asked of this package.",
  "packages.nextOffset": "The next chunk starts at {offset}.",
  "packages.tooMuch": "This is more than the backup has ({size} bytes).",
  "packages.unknownError": "The package reports an error without a reason.",
  "packages.gaveUp": "Given up after several attempts: {reason}",
  "packages.gaveUpUnknown": "Given up after several attempts.",
  "packages.unavailable": "Packages can’t be asked right now.",
  "packages.stuck": "The package did not deliver the whole backup.",
  "packages.hideLocal":
    "Only backups that are no longer in the backup folder can be taken off the list.",
  "packages.cannotFetch":
    "This package can’t bring backups back. Download the file from the target by hand.",
  "packages.unreachable": "The target can’t be reached right now.",
  "packages.notAtTarget": "This backup is no longer at the target.",
  "packages.noChecksum":
    "The checksum of this backup is unknown – it can’t be fetched back safely.",
  "packages.different": "The file at the target is not the one that was copied there.",
  "notice.failedSubject": "Off-site copy failed",
  "notice.failedBody":
    "The backup {name} could not be copied to {target}:\n\n{reason}\n\nThe local backup is not affected. Details are in the Workbench under “Backup”.",
  "notice.tooOldSubject": "The last off-site copy is too old",
  "notice.tooOldBody":
    "{last} Newer backups have not arrived at {target} for more than {days} days.{error}\n\nDetails are in the Workbench under “Backup”.",
  "notice.lastCopy": "The last off-site copy is of the backup from {at}.",
  "notice.noCopyYet": "There is no off-site copy yet.",
  "notice.lastError": " Last error: {reason}",
};

export type TextKey = keyof typeof en;
export type Locale = "en" | "de";
export type TextValues = Record<string, string | number>;

const de: Record<TextKey, string> = {
  "error.other": "{message}",
  "error.signIn": "Bitte melde dich an.",
  "error.adminOnly": "Das darf nur ein Admin.",
  "error.freshSignIn": "Bitte melde dich erneut an, um das Ziel außer Haus zu ändern.",
  "error.badRequest": "Die Anfrage konnte nicht gelesen werden.",
  "error.notConfigured": "Es ist noch kein Ziel außer Haus eingerichtet.",
  "error.disabled": "Die Kopie außer Haus ist ausgeschaltet.",
  "error.url":
    "Bitte die Adresse des WebDAV-Ordners eintragen, z. B. https://cloud.example.org/remote.php/dav/files/sam/.",
  "error.https":
    "Die Adresse muss mit https:// beginnen – http:// geht nur für ein Gerät im Heimnetz.",
  "error.urlCredentials":
    "Bitte Benutzer und Passwort in ihre eigenen Felder eintragen, nicht in die Adresse.",
  "error.folder": "Der Ordner darf Buchstaben, Ziffern, - _ . und / enthalten, aber kein „..“.",
  "error.user": "Bitte den Benutzernamen eintragen (höchstens 200 Zeichen).",
  "error.passwordMissing": "Bitte das Passwort eintragen.",
  "error.password": "Das Passwort darf höchstens 500 Zeichen haben.",
  "error.retention": "Aufbewahrung außer Haus: ganze Zahlen von 0 bis {max}.",
  "error.verify": "Prüfen: Größe oder Prüfsumme.",
  "error.invalidName": "Ungültiger Name der Sicherung.",
  "error.localMissing": "Diese Sicherung liegt nicht mehr im Sicherungsordner.",
  "error.alreadyLocal": "Diese Sicherung liegt schon im Sicherungsordner.",
  "error.notAtTarget": "Diese Sicherung liegt nicht am Ziel.",
  "error.noChecksum":
    "Am Ziel fehlen die Metadaten (.json) mit der Prüfsumme – die Sicherung lässt sich nicht sicher zurückholen. Lade die Datei von Hand vom Ziel herunter.",
  "error.sizeMismatch":
    "Die Kopie am Ziel hat {actual} Bytes statt {expected} – sie wurde nicht vollständig abgelegt.",
  "error.checksumMismatch":
    "Die Prüfsumme der Datei stimmt nicht – die Kopie ist verändert oder beschädigt.",
  "error.busy": "Läuft schon. Bitte warte, bis es fertig ist.",
  "error.tooLittleSpace": "Zu wenig Platz im Sicherungsordner für {size} MB.",
  "target.auth":
    "Das Ziel hat die Anmeldung abgelehnt (Benutzer oder Passwort falsch, oder keine Berechtigung zu schreiben).",
  "target.notFound": "Den Ordner am Ziel gibt es nicht, und er ließ sich nicht anlegen.",
  "target.full": "Der Speicher am Ziel ist voll.",
  "target.redirect":
    "Das Ziel hat mit einer Weiterleitung geantwortet – bitte die endgültige Adresse eintragen (Weiterleitungen werden nicht befolgt).",
  "target.status": "Das Ziel hat mit HTTP {status} geantwortet.",
  "target.network": "Das Ziel ist nicht erreichbar: {message}",
  "target.timeout": "Das Ziel hat nicht rechtzeitig geantwortet.",
  "target.badList": "Das Ziel hat eine Liste geschickt, die sich nicht lesen ließ.",
  "state.in-transit": "unterwegs",
  "state.copied": "kopiert",
  "state.failed": "fehlgeschlagen",
  "state.verified.size": "kopiert, Größe bestätigt",
  "state.verified.checksum": "kopiert, Prüfsumme bestätigt",
  "test.ok": "Verbindung klappt: angemeldet, Ordner beschreibbar.",
  "packages.status": "status: eines von {values}.",
  "packages.verification": "verification: eines von {values}.",
  "packages.verifiedHow": "„verified“ braucht eine Prüfung mit Prüfsumme oder Stichprobe.",
  "packages.copiedHow": "Mit Prüfsumme oder Stichprobe ist der Stand „verified“.",
  "packages.failedWhy": "Bitte bei „failed“ einen Grund angeben.",
  "packages.notTold": "Diese Sicherung wurde dem Paket nicht gemeldet.",
  "packages.noMetadata": "Zu dieser Sicherung fehlen die Metadaten.",
  "packages.offset": "offset: 0 bis {max}.",
  "packages.length": "length: 1 bis {max} Bytes.",
  "packages.notAsked": "Diese Sicherung wurde bei diesem Paket nicht angefordert.",
  "packages.nextOffset": "Das nächste Stück beginnt bei {offset}.",
  "packages.tooMuch": "Das ist mehr, als die Sicherung groß ist ({size} Bytes).",
  "packages.unknownError": "Das Paket meldet einen Fehler ohne Grund.",
  "packages.gaveUp": "Nach mehreren Versuchen aufgegeben: {reason}",
  "packages.gaveUpUnknown": "Nach mehreren Versuchen aufgegeben.",
  "packages.unavailable": "Pakete lassen sich gerade nicht fragen.",
  "packages.stuck": "Das Paket hat die Sicherung nicht vollständig geliefert.",
  "packages.hideLocal":
    "Aus der Liste nehmen lassen sich nur Sicherungen, die nicht mehr im Sicherungsordner liegen.",
  "packages.cannotFetch":
    "Dieses Paket kann keine Sicherungen zurückholen. Lade die Datei von Hand vom Ziel herunter.",
  "packages.unreachable": "Das Ziel ist gerade nicht erreichbar.",
  "packages.notAtTarget": "Diese Sicherung liegt nicht mehr am Ziel.",
  "packages.noChecksum":
    "Die Prüfsumme dieser Sicherung ist unbekannt – sie lässt sich nicht sicher zurückholen.",
  "packages.different": "Die Datei am Ziel ist nicht die, die dorthin kopiert wurde.",
  "notice.failedSubject": "Kopie außer Haus fehlgeschlagen",
  "notice.failedBody":
    "Die Sicherung {name} ließ sich nicht nach {target} kopieren:\n\n{reason}\n\nDie lokale Sicherung ist davon nicht betroffen. Details stehen in der Werkbank unter „Sicherung“.",
  "notice.tooOldSubject": "Die letzte Kopie außer Haus ist zu alt",
  "notice.tooOldBody":
    "{last} Neuere Sicherungen sind seit mehr als {days} Tagen nicht bei {target} angekommen.{error}\n\nDetails stehen in der Werkbank unter „Sicherung“.",
  "notice.lastCopy": "Die letzte Kopie außer Haus ist die der Sicherung vom {at}.",
  "notice.noCopyYet": "Es gibt noch keine Kopie außer Haus.",
  "notice.lastError": " Letzter Fehler: {reason}",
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

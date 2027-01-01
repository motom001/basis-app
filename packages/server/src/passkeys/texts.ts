// From Ablago (motom001/dms), shared/src/sprachen/{de,en}/ (anmeldung.json, profil.json, werkbank/einstellungen.json).
/**
 * Every text about passkeys that a person sees, in English and German. Where Ablago named itself, the text
 * takes `{app}`, the name of the installation.
 */

const en = {
  // Refusals (routes answer with these; the reason itself goes to the log only)
  "error.off": "Passkeys are not set up here.",
  "error.https": "Passkeys work as soon as {app} can be reached over HTTPS.",
  "error.too-many":
    "You already have {count} passkeys. Please remove one you no longer need first.",
  "error.too-large": "The device's response is too large.",
  "error.expired": "That took too long. Please try again.",
  "error.invalid": "The device did not confirm the passkey. Please try again.",
  "error.duplicate": "You have already added this passkey.",
  "error.unknown": "This passkey no longer exists.",
  "error.busy": "A lot of people are signing in right now. Please try again in a moment.",
  "error.busy-address":
    "A lot of requests have just come from this address. Please try again in a few minutes.",
  "error.none-here": "There is no passkey for this account here.",
  "error.wrong": "That passkey did not work. Please try again or sign in another way.",
  "error.last": "A passkey is required for you. Add a new one first, then you can remove this one.",
  "error.last-second-factor":
    "Two-factor sign-in is required for you, and this passkey fulfils it. Add a new passkey or set up the code app first, then you can remove this one.",
  "error.requirement-address":
    "Passkeys can only be required once {app} has a fixed public address starting with https://. Otherwise the requirement could be bypassed via another address.",
  "error.other-address":
    "For your account a passkey is needed, and it only works at the address of {app}. Please sign in via {address}.",
  "error.blocked": "Too many attempts. Please try again in {minutes} minutes.",
  "error.blocked-forever": "Too many attempts. An admin has to unlock this sign-in.",
  "error.not-fresh": "Please confirm it is you first.",
  "error.forbidden": "This is not allowed.",
  "error.set-up-first": "Please set up your sign-in first.",
  "error.signed-in-as":
    "Not while you are signed in as another person. Go back to your own account first.",
  "error.foreign": "This request was not sent from this site. Please load the page again.",
  // Answers of the browser
  "error.cancelled": "Cancelled or timed out – nothing was confirmed. Please try again.",
  "error.exists": "There is already a passkey for you on this device.",
  "error.address":
    "Your device refuses the passkey for this address. Open {app} at the address where you created the passkey.",
  "error.unsupported": "This browser cannot use passkeys.",

  // Sign-in
  "signin.title": "Sign in with a passkey",
  "signin.lead":
    "Sign in to {app} with your fingerprint, face or the PIN of your phone or computer – no password needed.",
  "signin.button": "Sign in with a passkey",
  "signin.or-password": "or with a password",
  wait: "Confirm on your device …",

  // Second step after the password
  "second.title": "Confirm with a passkey",
  "second.lead":
    "For your account a passkey is needed after the password. Confirm with your fingerprint, face or your device's PIN.",
  "second.button": "Confirm with a passkey",
  "second.offer": "or confirm with a passkey",

  // Fresh sign-in before a sensitive action
  "fresh.title": "Confirm with a passkey",
  "fresh.lead":
    "Confirm it is you with your fingerprint, face or your device's PIN – instead of password and code.",
  "fresh.button": "Confirm with a passkey",
  "fresh.or-password": "or with password and code",

  // My account → Passkeys
  "account.title": "Passkeys",
  "account.lead":
    "With a passkey you sign in without a password – with your fingerprint, face or the PIN of your phone or computer. A passkey only works for {app}; a fake site cannot use it.",
  "account.none": "No passkeys yet.",
  "account.add": "Add a passkey",
  "account.name": "Name",
  "account.name-hint": "So you recognise it later, e.g. “Phone” or “Laptop”.",
  "account.flow":
    "Your device will ask for your fingerprint, face or PIN in a moment. With a security key, plug it in and touch it.",
  "account.added":
    "“{name}” has been added. Next time, tap “Sign in with a passkey” on the sign-in page.",
  "account.since": "added on {date}",
  "account.used": "last used on {date}",
  "account.never": "not used yet",
  "account.multi-device": "on several devices",
  "account.not-fitting":
    "Created for {old}. {app} can now be reached at {new} – this passkey no longer fits there. Add a new one and remove this one.",
  "account.not-fitting-https":
    "Created for {old}. Passkeys do not work at this address (without HTTPS).",
  "account.rename": "Rename",
  "account.renamed": "Saved.",
  "account.remove": "Remove",
  "account.remove-hint":
    "You can no longer sign in with this passkey afterwards. It stays stored on the device itself – you can delete it there in the settings.",
  "account.removed": "The passkey has been removed.",
  "account.required":
    "A passkey is required for you. You can only remove the last one after adding a new one.",
  "account.lost":
    "Lost a device? Sign in with your password and remove the passkey here. If you cannot get in at all, someone who administers {app} can reset it.",
  "account.missing":
    "A passkey is required for your role. From now on you sign in with your fingerprint, face or your device's PIN. It takes a minute.",
  "name.default": "Passkey {nr}",

  // Requirement (sign-in protection)
  "requirement.title": "Passkeys",
  "requirement.lead":
    "Everyone can add passkeys under My account → Passkeys and sign in without a password. Here you can require them per role: whoever has none yet adds one at the next sign-in before going on.",
  "requirement.admin": "Require for everyone who may administer",
  "requirement.person": "Require for everyone else",
  "requirement.hint":
    "Whoever loses their passkey and has no code app needs you: reset their passkeys under Accounts.",
  "requirement.applies": "The requirement applies to passkeys for {address}.",
  "requirement.no-address":
    "The passkey requirement is on, but {app} has no fixed address starting with https:// any more. It still applies: those affected can only reach their own account.",
};

export type TextKey = keyof typeof en;

const de: Record<TextKey, string> = {
  "error.off": "Passkeys sind hier nicht eingerichtet.",
  "error.https": "Passkeys gehen, sobald {app} über HTTPS erreichbar ist.",
  "error.too-many":
    "Du hast schon {count} Passkeys. Entferne zuerst einen, den du nicht mehr brauchst.",
  "error.too-large": "Die Antwort des Geräts ist zu groß.",
  "error.expired": "Das hat zu lange gedauert. Bitte noch einmal versuchen.",
  "error.invalid": "Das Gerät hat den Passkey nicht bestätigt. Bitte noch einmal versuchen.",
  "error.duplicate": "Diesen Passkey hast du schon hinzugefügt.",
  "error.unknown": "Diesen Passkey gibt es nicht mehr.",
  "error.busy": "Gerade melden sich sehr viele an. Bitte gleich noch einmal versuchen.",
  "error.busy-address":
    "Von dieser Adresse kamen gerade sehr viele Anfragen. Bitte in ein paar Minuten noch einmal versuchen.",
  "error.none-here": "Für dieses Konto gibt es hier keinen Passkey.",
  "error.wrong":
    "Mit diesem Passkey ging es nicht. Bitte noch einmal versuchen oder anders anmelden.",
  "error.last":
    "Für dich ist ein Passkey vorgeschrieben. Füge zuerst einen neuen hinzu, dann kannst du diesen entfernen.",
  "error.last-second-factor":
    "Für dich ist die Zwei-Faktor-Anmeldung vorgeschrieben, und dieser Passkey erfüllt sie. Füge zuerst einen neuen Passkey hinzu oder richte die Code-App ein, dann kannst du diesen entfernen.",
  "error.requirement-address":
    "Passkeys lassen sich erst vorschreiben, wenn {app} eine feste öffentliche Adresse mit https:// hat. Sonst ließe sich die Pflicht über eine andere Adresse umgehen.",
  "error.other-address":
    "Für dein Konto gehört ein Passkey dazu, und der gilt nur unter der Adresse von {app}. Bitte melde dich über {address} an.",
  "error.blocked": "Zu viele Versuche. Bitte versuche es in {minutes} Minuten wieder.",
  "error.blocked-forever": "Zu viele Versuche. Ein Admin muss diese Anmeldung freigeben.",
  "error.not-fresh": "Bitte bestätige zuerst, dass du es bist.",
  "error.forbidden": "Das ist nicht erlaubt.",
  "error.set-up-first": "Bitte richte zuerst deine Anmeldung fertig ein.",
  "error.signed-in-as":
    "Nicht, solange du als eine andere Person angemeldet bist. Geh zuerst zurück zum eigenen Konto.",
  "error.foreign": "Diese Anfrage kam nicht von dieser Seite. Bitte lade die Seite noch einmal.",
  "error.cancelled":
    "Abgebrochen oder abgelaufen – es wurde nichts bestätigt. Bitte noch einmal versuchen.",
  "error.exists": "Auf diesem Gerät gibt es schon einen Passkey für dich.",
  "error.address":
    "Dein Gerät lehnt den Passkey für diese Adresse ab. Öffne {app} unter der Adresse, unter der du den Passkey angelegt hast.",
  "error.unsupported": "Dieser Browser kann keine Passkeys.",

  "signin.title": "Mit Passkey anmelden",
  "signin.lead":
    "Bei {app} mit Fingerabdruck, Gesicht oder der PIN deines Handys oder Rechners anmelden – ohne Passwort.",
  "signin.button": "Mit Passkey anmelden",
  "signin.or-password": "oder mit Passwort",
  wait: "Bestätige auf deinem Gerät …",

  "second.title": "Mit Passkey bestätigen",
  "second.lead":
    "Für dein Konto gehört nach dem Passwort ein Passkey dazu. Bestätige mit Fingerabdruck, Gesicht oder der PIN deines Geräts.",
  "second.button": "Mit Passkey bestätigen",
  "second.offer": "oder mit Passkey bestätigen",

  "fresh.title": "Mit Passkey bestätigen",
  "fresh.lead":
    "Bestätige mit Fingerabdruck, Gesicht oder der PIN deines Geräts, dass du es bist – statt mit Passwort und Code.",
  "fresh.button": "Mit Passkey bestätigen",
  "fresh.or-password": "oder mit Passwort und Code",

  "account.title": "Passkeys",
  "account.lead":
    "Mit einem Passkey meldest du dich ohne Passwort an – mit Fingerabdruck, Gesicht oder der PIN deines Handys oder Rechners. Ein Passkey gilt nur für {app}, eine gefälschte Seite kann ihn nicht benutzen.",
  "account.none": "Noch keine Passkeys.",
  "account.add": "Passkey hinzufügen",
  "account.name": "Name",
  "account.name-hint": "Damit du ihn später wiedererkennst, z. B. „Handy“ oder „Laptop“.",
  "account.flow":
    "Gleich fragt dein Gerät nach Fingerabdruck, Gesicht oder PIN. Mit einem Sicherheitsschlüssel steckst du ihn ein und tippst ihn an.",
  "account.added":
    "„{name}“ ist hinzugefügt. Beim nächsten Mal tippst du auf der Anmeldeseite auf „Mit Passkey anmelden“.",
  "account.since": "hinzugefügt am {date}",
  "account.used": "zuletzt benutzt am {date}",
  "account.never": "noch nicht benutzt",
  "account.multi-device": "auf mehreren Geräten",
  "account.not-fitting":
    "Angelegt für {old}. {app} ist jetzt unter {new} erreichbar – dieser Passkey passt dort nicht mehr. Füge einen neuen hinzu und entferne diesen.",
  "account.not-fitting-https":
    "Angelegt für {old}. Unter dieser Adresse (ohne HTTPS) gehen Passkeys nicht.",
  "account.rename": "Umbenennen",
  "account.renamed": "Gespeichert.",
  "account.remove": "Entfernen",
  "account.remove-hint":
    "Mit diesem Passkey kannst du dich danach nicht mehr anmelden. Auf dem Gerät selbst bleibt er gespeichert – dort kannst du ihn in den Einstellungen löschen.",
  "account.removed": "Der Passkey ist entfernt.",
  "account.required":
    "Für dich ist ein Passkey vorgeschrieben. Den letzten kannst du erst entfernen, wenn du einen neuen hinzugefügt hast.",
  "account.lost":
    "Gerät verloren? Melde dich mit Passwort an und entferne den Passkey hier. Kommst du gar nicht mehr hinein, kann ihn jemand zurücksetzen, der {app} verwaltet.",
  "account.missing":
    "Für deine Rolle ist ein Passkey vorgeschrieben. Damit meldest du dich künftig mit Fingerabdruck, Gesicht oder der PIN deines Geräts an. Es dauert eine Minute.",
  "name.default": "Passkey {nr}",

  "requirement.title": "Passkeys",
  "requirement.lead":
    "Jede Person kann unter Mein Konto → Passkeys Passkeys hinzufügen und sich damit ohne Passwort anmelden. Hier kannst du sie je Rolle vorschreiben: Wer noch keinen hat, fügt bei der nächsten Anmeldung erst einen hinzu.",
  "requirement.admin": "Für alle vorschreiben, die verwalten dürfen",
  "requirement.person": "Für alle anderen vorschreiben",
  "requirement.hint":
    "Wer seinen Passkey verliert und keine Code-App hat, braucht dich: Setze seine Passkeys unter Benutzerkonten zurück.",
  "requirement.applies": "Die Pflicht gilt für Passkeys unter {address}.",
  "requirement.no-address":
    "Die Passkey-Pflicht ist an, aber {app} hat keine feste Adresse mit https:// mehr. Die Pflicht gilt trotzdem weiter: Wer betroffen ist, kommt nur noch in sein eigenes Konto.",
};

export const texts = { en, de } as const;
export type Locale = keyof typeof texts;

export function localeOf(value: string | null | undefined): Locale {
  return value?.trim().toLowerCase().startsWith("de") ? "de" : "en";
}

/** A text in the given language with `{name}` placeholders filled; falls back to English. */
export function text(
  locale: string | null | undefined,
  key: TextKey,
  values: Record<string, string | number> = {},
): string {
  const template = texts[localeOf(locale)][key] ?? texts.en[key];
  return template.replace(/\{(\w+)\}/gu, (all, name: string) =>
    name in values ? String(values[name]) : all,
  );
}

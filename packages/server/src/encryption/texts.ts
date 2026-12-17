// From Ablago (motom001/dms), shared/src/sprachen/{de,en}/ (keys "meldungen.tresor.*", "meldungen.geheimnisse.*",
// "werkbank.notfallblatt.*", "konten.notfall.*", "notfall.seite.*"), with "Ablago" replaced by the app's name.

/** The languages of the encryption texts. German is the first further language after English. */
export type Locale = "en" | "de";

const en = {
  // Errors of the routes
  signInRequired: "Please sign in.",
  adminsOnly: "Only people who may administer can do this.",
  signedInAs: "Not while you are signed in as another person. Go back to your own account first.",
  freshSignIn: "Please confirm your sign-in again first.",
  invalidJson: "The request is not valid JSON.",
  confirmChange: "Please confirm the key change.",
  // Key
  keyExists: "There is already a key. To exchange it there is “Change key”.",
  keyWrong:
    "The key file {file} doesn’t belong to the saved passwords. Put the right file back or remove it to create a new key.",
  keyFileExists:
    "There is already a file under {file}. Reload the page or restart {app} so that it is read.",
  keyWriteFailed: "The key file couldn’t be written ({file}): {message}",
  keyMismatch:
    "The key file doesn’t match the saved passwords. Passwords can only be saved again once that has been cleared up (Workbench → Encryption).",
  noKey:
    "Passwords can only be saved once there is a key. Whoever administers {app} creates it in the Workbench under “Encryption”.",
  changeNeedsKey:
    "Changing only works with a matching key. See the state under Workbench → Encryption.",
  changeRunning: "The key is being changed right now.",
  changeFailed:
    "The key change has been interrupted ({message}). Values already re-encrypted stay readable; start the change again to finish it.",
  // States
  stateReady: "present",
  stateMissing: "missing",
  stateLost: "lost",
  stateWrong: "doesn’t match",
  volumeWarning:
    "The folder {folder} is not a volume of its own. Keep the key apart from the data, or a copy of the data holds the key too, and in a container it may be lost on the next update.",
  // Built-in kinds
  kindSecondFactor: "Two-factor sign-in",
  kindSecondFactorWhere: "reset under “Users”; the user sets it up again",
  kindMail: "Email sending (mail server password)",
  kindMailWhere: "enter again in the Workbench under “Email and address”",
  // Notices
  noticeNoSheet:
    "There is no emergency sheet for the current key yet. Download it under Workbench → Encryption and keep it safe.",
  noticeCodeUsed:
    "The emergency code on the emergency sheet was used. It works only once. Download a new emergency sheet with a new code, print it and destroy the old one.",
  // Emergency sheet
  sheetTitle: "Emergency sheet",
  sheetCreated: "Created on {date} by {name} · {app} {version}",
  sheetIntro:
    "Keep this sheet safe – printed in a safe place or in a password safe, separate from the device running {app}. Whoever has it can read your backups. Without the key no backup can be restored.",
  sheetKey: "Key",
  sheetKeyHint:
    "Upper and lower case count, the spaces between the groups don’t. Below the key it says which of the easily confused characters are meant.",
  sheetConfused: "Easily confused:",
  sheetGroup: "group {n}",
  sheetFingerprint: "Fingerprint",
  sheetFingerprintHint: "{app} uses it when restoring to check whether the key fits.",
  sheetApp: "This installation",
  sheetAddress: "Address",
  sheetAddressNone: "not set yet",
  sheetLockedOut: "Locked out?",
  sheetCodeText:
    "Can’t get in with any account? In the home network, open this address and enter the emergency code.",
  sheetCodeNoAddress:
    "Can’t get in with any account? In the home network, open the address of {app} with {path} at the end.",
  sheetCodeHint:
    "Works once – afterwards you print a new emergency sheet. The key above never belongs in the browser.",
  sheetFooter: "Emergency sheet · {app} · {date}",
  sheetWhom: "Whom to ask?",
  sheetWhomText: "These people know that {app} exists and whom to ask:",
  // Trusted people (#350)
  trustedNameEmpty: "Please enter a name.",
  trustedNameLong: "The name is too long: at most 60 characters.",
  trustedNameLink: "A name must not contain “://”, “www.” or “@”.",
  trustedEmail: "Please enter a valid e-mail address.",
  trustedNoteLong: "The note is too long: at most 120 characters.",
  trustedOwnName:
    "Your name contains “://”, “www.” or “@” and would go into the mail like that. Change it first.",
  trustedAppName:
    "The name of {app} contains “://”, “www.” or “@” and would go into the mail like that.",
  trustedMax: "At most {max} trusted people.",
  trustedUnknown: "This trusted person is no longer there.",
  trustedMailLimit:
    "Today {max} mails to trusted people have gone out already. Please try again tomorrow.",
  trustedBusy: "Someone else is changing the trusted people right now. Please try again.",
  trustedMailHello: "Hello {name},",
  trustedMailAddedSubject: "{by} has named you as a trusted person",
  trustedMailAddedText:
    "{by} has named you as a trusted person for {app}. {app} is a program that {by} uses.",
  trustedMailNoAccess:
    "This gives you no access, and there is nothing to do. If {by} needs help or something has happened, you are the one to ask: then talk to {by} or the family.",
  trustedMailObject: "If you do not want to be named as a trusted person, tell {by}.",
  trustedMailStranger:
    "If you do not know {by}, someone has probably mistyped the address. Then you can ignore this mail.",
  trustedMailRemovedSubject: "You are no longer a trusted person of {by}",
  trustedMailRemovedText:
    "{by} has removed you as a trusted person for {app}. There is nothing to do.",
  charZero: "zero",
  charCapitalO: "capital O",
  charSmallO: "small o",
  charSmallL: "small L",
  charCapitalI: "capital i",
  charOne: "one",
  charMinus: "minus",
  charUnderscore: "underscore",
  // Emergency page
  emergencyTitle: "Emergency access",
  emergencyLead:
    "Locked out? With the emergency code from your emergency sheet you get back in. It is in the box “Locked out?” at the bottom of the sheet.",
  emergencyCode: "Emergency code",
  emergencyNext: "Next",
  emergencyHome:
    "Emergency access only works from the home network. Open this page on a device in the same network as {app}, for example on the Wi-Fi at home.",
  emergencyWait: "Please wait {seconds} seconds, then you can enter it again.",
  emergencyWrong: "The emergency code was wrong.",
  emergencyUsed:
    "This emergency code has just been used – it works only once. Sign in with the new password or use the RESCUE file.",
  emergencyAccount: "The emergency code is correct. For which account do you set a new password?",
  emergencyAccountWrong:
    "This account can’t be chosen here. Only active people who may administer {app} can be chosen.",
  emergencyEffects:
    "All sign-ins of this account end and its two-factor sign-in is reset – set it up again if needed. The emergency code no longer works afterwards.",
  emergencyPassword: "New password",
  emergencyRepeat: "Repeat the new password",
  emergencyMismatch: "The two passwords differ.",
  emergencyWeak:
    "The password is too weak: at least {min} characters, not a common one, not the email address.",
  emergencySubmit: "Set password",
  emergencyDone:
    "The new password for {email} is set. The old emergency code no longer works: after signing in, download a new emergency sheet under Workbench → Encryption.",
  emergencySignIn: "Sign in",
  emergencyForeign: "This form was sent from another page. Please open the page again.",
} as const;

export type TextKey = keyof typeof en;

const de: Record<TextKey, string> = {
  signInRequired: "Bitte melde dich an.",
  adminsOnly: "Das dürfen nur Personen, die verwalten dürfen.",
  signedInAs:
    "Nicht, solange du als eine andere Person angemeldet bist. Geh zuerst zurück zum eigenen Konto.",
  freshSignIn: "Bitte bestätige zuerst deine Anmeldung noch einmal.",
  invalidJson: "Die Anfrage ist kein gültiges JSON.",
  confirmChange: "Bitte bestätige den Schlüsselwechsel.",
  keyExists: "Es gibt schon einen Schlüssel. Zum Austauschen gibt es „Schlüssel wechseln“.",
  keyWrong:
    "Die Schlüsseldatei {file} gehört nicht zu den gespeicherten Passwörtern. Lege die richtige Datei zurück oder entferne sie, um einen neuen Schlüssel zu erzeugen.",
  keyFileExists:
    "Unter {file} liegt schon eine Datei. Lade die Seite neu oder starte {app} neu, damit sie gelesen wird.",
  keyWriteFailed: "Die Schlüsseldatei ließ sich nicht schreiben ({file}): {message}",
  keyMismatch:
    "Die Schlüsseldatei passt nicht zu den gespeicherten Passwörtern. Passwörter lassen sich erst wieder speichern, wenn das geklärt ist (Werkbank → Verschlüsselung).",
  noKey:
    "Passwörter lassen sich erst speichern, wenn es einen Schlüssel gibt. Wer {app} verwaltet, erzeugt ihn in der Werkbank unter „Verschlüsselung“.",
  changeNeedsKey:
    "Wechseln geht nur mit einem passenden Schlüssel. Siehe den Zustand unter Werkbank → Verschlüsselung.",
  changeRunning: "Der Schlüssel wird gerade gewechselt.",
  changeFailed:
    "Der Schlüsselwechsel ist unterbrochen ({message}). Schon neu verschlüsselte Werte bleiben lesbar; starte den Wechsel noch einmal, um ihn abzuschließen.",
  stateReady: "vorhanden",
  stateMissing: "fehlt",
  stateLost: "verloren",
  stateWrong: "passt nicht",
  volumeWarning:
    "Der Ordner {folder} ist kein eigenes Volume. Halte den Schlüssel getrennt von den Daten, sonst steckt er in jeder Kopie der Daten mit drin, und im Container geht er beim nächsten Update womöglich verloren.",
  kindSecondFactor: "Zwei-Faktor-Anmeldung",
  kindSecondFactorWhere: "unter „Benutzer“ zurücksetzen; der Benutzer richtet sie neu ein",
  kindMail: "E-Mail-Versand (Passwort des Mailservers)",
  kindMailWhere: "in der Werkbank unter „E-Mail und Adresse“ neu eingeben",
  noticeNoSheet:
    "Für den aktuellen Schlüssel gibt es noch kein Notfallblatt. Lade es unter Werkbank → Verschlüsselung herunter und bewahre es sicher auf.",
  noticeCodeUsed:
    "Der Notfallcode auf dem Notfallblatt wurde benutzt. Er gilt nur einmal. Lade ein neues Notfallblatt mit neuem Code herunter, druck es aus und vernichte das alte.",
  sheetTitle: "Notfallblatt",
  sheetCreated: "Erstellt am {date} von {name} · {app} {version}",
  sheetIntro:
    "Bewahre dieses Blatt sicher auf – ausgedruckt an einem sicheren Ort oder in einem Passwortsafe, getrennt vom Gerät mit {app}. Wer es hat, kann deine Sicherungen lesen. Ohne den Schlüssel lässt sich keine Sicherung wiederherstellen.",
  sheetKey: "Schlüssel",
  sheetKeyHint:
    "Groß- und Kleinschreibung zählen, die Leerzeichen zwischen den Gruppen nicht. Unter dem Schlüssel steht, welches der leicht verwechselbaren Zeichen gemeint ist.",
  sheetConfused: "Leicht verwechselbar:",
  sheetGroup: "Gruppe {n}",
  sheetFingerprint: "Fingerabdruck",
  sheetFingerprintHint: "Damit prüft {app} beim Wiederherstellen, ob der Schlüssel passt.",
  sheetApp: "Diese Installation",
  sheetAddress: "Adresse",
  sheetAddressNone: "noch nicht eingestellt",
  sheetLockedOut: "Ausgesperrt?",
  sheetCodeText:
    "Mit keinem Konto mehr hinein? Öffne im Heimnetz diese Adresse und gib den Notfallcode ein.",
  sheetCodeNoAddress:
    "Mit keinem Konto mehr hinein? Öffne im Heimnetz die Adresse von {app} mit {path} am Ende.",
  sheetCodeHint:
    "Gilt einmal – danach druckst du ein neues Notfallblatt. Der Schlüssel oben gehört nie in den Browser.",
  sheetFooter: "Notfallblatt · {app} · {date}",
  sheetWhom: "Wen fragen?",
  sheetWhomText: "Diese Personen wissen, dass es {app} gibt und wen man fragen kann:",
  // Vertrauenspersonen (#350)
  trustedNameEmpty: "Bitte gib einen Namen ein.",
  trustedNameLong: "Der Name ist zu lang: höchstens 60 Zeichen.",
  trustedNameLink: "Ein Name darf kein „://“, „www.“ oder „@“ enthalten.",
  trustedEmail: "Bitte gib eine gültige E-Mail-Adresse ein.",
  trustedNoteLong: "Die Notiz ist zu lang: höchstens 120 Zeichen.",
  trustedOwnName:
    "Dein Name enthält „://“, „www.“ oder „@“ und käme so in die Mail. Ändere ihn zuerst.",
  trustedAppName: "Der Name von {app} enthält „://“, „www.“ oder „@“ und käme so in die Mail.",
  trustedMax: "Höchstens {max} Vertrauenspersonen.",
  trustedUnknown: "Diese Vertrauensperson gibt es nicht mehr.",
  trustedMailLimit:
    "Heute sind schon {max} Mails an Vertrauenspersonen verschickt worden. Bitte versuch es morgen wieder.",
  trustedBusy: "Gerade ändert jemand anderes die Vertrauenspersonen. Bitte versuch es noch einmal.",
  trustedMailHello: "Hallo {name},",
  trustedMailAddedSubject: "{by} hat dich als Vertrauensperson eingetragen",
  trustedMailAddedText:
    "{by} hat dich als Vertrauensperson für {app} eingetragen. {app} ist ein Programm, das {by} nutzt.",
  trustedMailNoAccess:
    "Du hast dadurch keinen Zugang und musst nichts tun. Wenn {by} Hilfe braucht oder etwas passiert ist, bist du gemeint: Sprich dann mit {by} oder der Familie.",
  trustedMailObject: "Möchtest du nicht als Vertrauensperson eingetragen sein, sag es {by}.",
  trustedMailStranger:
    "Kennst du {by} nicht, hat sich wohl jemand bei der Adresse vertippt. Dann kannst du diese Mail ignorieren.",
  trustedMailRemovedSubject: "Du bist nicht mehr Vertrauensperson von {by}",
  trustedMailRemovedText:
    "{by} hat dich als Vertrauensperson für {app} ausgetragen. Du musst nichts tun.",
  charZero: "Null",
  charCapitalO: "groß O",
  charSmallO: "klein o",
  charSmallL: "klein L",
  charCapitalI: "groß i",
  charOne: "Eins",
  charMinus: "Minus",
  charUnderscore: "Unterstrich",
  emergencyTitle: "Notfallzugang",
  emergencyLead:
    "Ausgesperrt? Mit dem Notfallcode von deinem Notfallblatt kommst du wieder hinein. Er steht im Kasten „Ausgesperrt?“ unten auf dem Blatt.",
  emergencyCode: "Notfallcode",
  emergencyNext: "Weiter",
  emergencyHome:
    "Der Notfallzugang geht nur aus dem Heimnetz. Öffne diese Seite mit einem Gerät im selben Netz wie {app}, zum Beispiel im WLAN zu Hause.",
  emergencyWait: "Bitte {seconds} Sekunden warten, dann ist eine neue Eingabe möglich.",
  emergencyWrong: "Der Notfallcode war falsch.",
  emergencyUsed:
    "Dieser Notfallcode wurde gerade benutzt – er gilt nur einmal. Melde dich mit dem neuen Passwort an oder nimm den Weg über die RESCUE-Datei.",
  emergencyAccount: "Der Notfallcode stimmt. Für welches Konto legst du ein neues Passwort fest?",
  emergencyAccountWrong:
    "Dieses Konto lässt sich hier nicht wählen. Zur Wahl stehen nur aktive Personen, die {app} verwalten dürfen.",
  emergencyEffects:
    "Alle Anmeldungen dieses Kontos werden beendet und die Zwei-Faktor-Anmeldung zurückgesetzt – du richtest sie bei Bedarf neu ein. Der Notfallcode gilt danach nicht mehr.",
  emergencyPassword: "Neues Passwort",
  emergencyRepeat: "Neues Passwort wiederholen",
  emergencyMismatch: "Die beiden Passwörter sind verschieden.",
  emergencyWeak:
    "Das Passwort ist zu schwach: mindestens {min} Zeichen, kein gängiges, nicht die E-Mail-Adresse.",
  emergencySubmit: "Passwort festlegen",
  emergencyDone:
    "Das neue Passwort für {email} ist gesetzt. Der alte Notfallcode gilt nicht mehr: Lade nach der Anmeldung unter Werkbank → Verschlüsselung ein neues Notfallblatt herunter.",
  emergencySignIn: "Anmelden",
  emergencyForeign:
    "Dieses Formular kam von einer anderen Seite. Bitte öffne die Seite noch einmal.",
};

/** Both dictionaries; they have the same keys (checked by a test). */
export const texts: { en: Record<TextKey, string>; de: Record<TextKey, string> } = { en, de };

/** A text in the given language (fallback English), with `{name}` placeholders filled in. */
export function text(
  locale: string | null | undefined,
  key: TextKey,
  values: Record<string, string | number> = {},
): string {
  const dictionary = locale === "de" ? texts.de : texts.en;
  const template = dictionary[key] ?? texts.en[key];
  return template.replace(/\{(\w+)\}/gu, (whole, name: string) =>
    name in values ? String(values[name]) : whole,
  );
}

/** German when the language starts with `de`, otherwise English. */
export function localeFrom(value: string | null | undefined): Locale {
  return (value ?? "").trim().toLowerCase().startsWith("de") ? "de" : "en";
}

/** The language a request asks for: German when `Accept-Language` prefers it, otherwise English. */
export function localeOf(request: Request | null | undefined): Locale {
  return localeFrom(request?.headers.get("accept-language")?.split(",")[0]);
}

// From Ablago (motom001/dms), shared/src/sprachen/{de,en}/ (werkbank/postfaecher.json, meldungen/einstellungen.json, meldungen/post.json, mail.json).
/**
 * Every text of the mail module that a person sees, in English and German. Where Ablago named itself, the
 * text takes `{app}`, the app name from the options.
 */

const en = {
  // Connection types
  "security.starttls": "STARTTLS (usually port 587)",
  "security.ssl": "SSL/TLS (usually port 465)",
  "security.none": "unencrypted (home network only)",

  // Public address of the installation
  "address.invalid":
    "Please enter a valid address, e.g. http://nas.home.arpa:8080 or https://app.example.org.",
  "address.scheme": "The address must start with http:// or https://.",
  "address.queryOrHash": "The address must not contain parameters (?…) or anchors (#…).",
  "address.localhost":
    "The address is still localhost. Links in emails then only work on this device. Enter the address under which people reach {app}.",
  "address.notSet": "No address maintained yet. Links in emails use {url} until then.",

  // Settings
  "settings.port": "The port must be between 1 and 65535.",
  "settings.host": "The server isn’t a valid host name, e.g. smtp.example.org.",
  "settings.sender":
    "The sender isn’t a valid email address, e.g. app@example.org or “App <app@example.org>”.",
  "settings.enableNeedsServer": "Activating needs a server.",
  "settings.noKey": "Passwords can only be saved once there is a key.",
  "settings.serverFirst": "Please enter the server first.",
  "settings.saved": "Saved – applies immediately.",
  "settings.passwordUnreadable":
    "The saved password was encrypted with a different key that no longer exists and can’t be read. Please enter it again.",

  // OAuth (later step; the rules hold already)
  "oauth.providerMissing": "For signing in via OAuth please choose Microsoft 365 or Google.",
  "oauth.server": "With OAuth, {app} only sends to the provider’s server: {server}.",
  "oauth.encrypted": "OAuth only with encryption (SSL/TLS or STARTTLS).",
  "oauth.user": "With OAuth the user is the account’s email address.",
  "oauth.notSetUp": "Sign-in via OAuth is not set up.",
  "oauth.saveFirst": "Please save “Sign-in via OAuth” first and then sign in with the provider.",

  // Errors of the mail server, in one sentence
  "error.microsoftOauth":
    "Microsoft doesn’t allow sign-in with a password here. Use sign-in via Microsoft (OAuth).",
  "error.appPassword": "Google requires an app password instead of the normal password.",
  "error.password":
    "Wrong password or app password needed. With some providers, sending via SMTP must first be enabled in the settings.",
  "error.oauth":
    "The provider refused the sign-in via OAuth. Sign in again and check whether the app may allow sending (Microsoft: SMTP.Send).",
  "error.signInNeeded": "The server requires a sign-in. Please enter user and password.",
  "error.sender": "The server doesn’t allow this sender. Use the account’s address as the sender.",
  "error.securityType":
    "The connection type doesn’t fit the port: 465 belongs to SSL/TLS, 587 to STARTTLS.",
  "error.certificate":
    "The server’s certificate isn’t trustworthy. Is the server name right? For your own server in the home network, “Allow self-signed certificate” helps.",
  "error.unknownHost": "There is no server with this name. Please check the name.",
  "error.timeout":
    "The server doesn’t answer. Please check server and port; perhaps a firewall blocks the port.",
  "error.connection": "No connection to the server. Please check server, port and connection type.",
  "error.tls":
    "The encrypted connection couldn’t be established. Please check connection type and port.",
  "error.aborted": "The connection broke off. Does the connection type fit the port?",
  "error.other": "The server refused. The response is below.",

  // Check connection and test email
  "test.connected": "Connection to {host}:{port} is established ({ms} ms).",
  "test.connectedAs":
    "Connection to {host}:{port} is established, signed in as {user} successfully ({ms} ms).",
  "test.invalidRecipient": "Please enter a valid email address for the test email.",
  "test.subject": "Test email from {app}",
  "test.body":
    "Hello,\n\nthis test email comes from the Workbench of {app}. Email sending via {host} works.\n",
  "test.sent":
    "Test email sent to {to}. It should arrive within a few minutes (also check the spam folder).",

  // Finding the server
  "discovery.invalidAddress": "Please enter a valid email address, e.g. sam@example.org.",
  "discovery.source.list": "from the list of known providers",
  "discovery.source.dns": "from your domain’s DNS record",
  "discovery.source.mx": "recognised from your domain’s mail server",
  "discovery.source.autoconfig": "from your provider’s settings file",
  "discovery.source.thunderbird": "from the Thunderbird database",
  "discovery.asked": "Asked for this: {who} – only with the domain, without address and password.",
  "discovery.offline": "Without a network call: from the built-in list.",
  "discovery.notFound": "{app} found no server for {domain}.",
  "discovery.notFoundText":
    "Enter server and port under “Advanced”; they are usually in your provider’s help.",
  "discovery.thunderbird": "Only the domain {domain} goes to autoconfig.thunderbird.net (Mozilla).",

  // Notes per provider
  "hint.enable":
    "With {provider} you first have to enable sending via SMTP in the mailbox settings (allow POP3/IMAP and SMTP).",
  "hint.appPassword":
    "{provider} needs an app password, not the normal password. You create it in the account settings of {provider}.",
  "hint.tonline":
    "With T-Online you need the email password from the customer centre, not the password for the login.",
  "hint.microsoft":
    "Microsoft is switching off password sign-in for SMTP (Exchange Online end of December 2026). Use sign-in via Microsoft (OAuth).",
  "hint.help": "Help from {provider}",

  // Sending
  "send.paused": "No email goes out in maintenance mode – skipped.",
  "send.off": "Email sending is not set up.",

  // Letters
  "letter.hello": "Hello {name},",
  "letter.helloAll": "Hello,",
  "letter.notYou":
    "If this wasn’t you, please contact the person who administers {app} right away.",

  // Routes
  "http.forbidden": "Only admins may change email and address.",
  "http.badRequest": "The request could not be read.",
} as const;

export type TextKey = keyof typeof en;

const de: Record<TextKey, string> = {
  "security.starttls": "STARTTLS (meist Port 587)",
  "security.ssl": "SSL/TLS (meist Port 465)",
  "security.none": "unverschlüsselt (nur im Heimnetz)",

  "address.invalid":
    "Bitte eine gültige Adresse angeben, z. B. http://nas.home.arpa:8080 oder https://app.example.org.",
  "address.scheme": "Die Adresse muss mit http:// oder https:// beginnen.",
  "address.queryOrHash": "Die Adresse darf keine Parameter (?…) oder Anker (#…) enthalten.",
  "address.localhost":
    "Die Adresse ist noch localhost. Links in E-Mails funktionieren so nur auf diesem Gerät. Trag die Adresse ein, unter der man {app} erreicht.",
  "address.notSet": "Noch keine Adresse gepflegt. Links in E-Mails nehmen bis dahin {url}.",

  "settings.port": "Der Port muss zwischen 1 und 65535 liegen.",
  "settings.host": "Der Server ist kein gültiger Rechnername, z. B. smtp.example.org.",
  "settings.sender":
    "Der Absender ist keine gültige E-Mail-Adresse, z. B. app@example.org oder „App <app@example.org>“.",
  "settings.enableNeedsServer": "Zum Aktivieren braucht es einen Server.",
  "settings.noKey": "Ein Passwort lässt sich erst speichern, wenn es einen Schlüssel gibt.",
  "settings.serverFirst": "Bitte zuerst den Server angeben.",
  "settings.saved": "Gespeichert – gilt ab sofort.",
  "settings.passwordUnreadable":
    "Das gespeicherte Passwort wurde mit einem anderen, nicht mehr vorhandenen Schlüssel verschlüsselt und ist nicht lesbar. Bitte neu eingeben.",

  "oauth.providerMissing": "Für die Anmeldung über OAuth bitte Microsoft 365 oder Google wählen.",
  "oauth.server": "Mit OAuth schickt {app} nur an den Server des Anbieters: {server}.",
  "oauth.encrypted": "OAuth nur mit Verschlüsselung (SSL/TLS oder STARTTLS).",
  "oauth.user": "Mit OAuth ist der Benutzer die E-Mail-Adresse des Kontos.",
  "oauth.notSetUp": "Die Anmeldung über OAuth ist nicht eingerichtet.",
  "oauth.saveFirst":
    "Bitte zuerst „Anmeldung über OAuth“ speichern und dann beim Anbieter anmelden.",

  "error.microsoftOauth":
    "Microsoft lässt die Anmeldung mit Passwort hier nicht zu. Nimm die Anmeldung über Microsoft (OAuth).",
  "error.appPassword": "Google verlangt ein App-Passwort statt des normalen Passworts.",
  "error.password":
    "Passwort falsch oder App-Passwort nötig. Bei manchen Anbietern muss der Versand per SMTP erst in den Einstellungen freigeschaltet werden.",
  "error.oauth":
    "Der Anbieter hat die Anmeldung über OAuth abgelehnt. Melde dich neu an und prüfe, ob die App das Senden erlauben darf (Microsoft: SMTP.Send).",
  "error.signInNeeded":
    "Der Server verlangt eine Anmeldung. Bitte Benutzer und Passwort eintragen.",
  "error.sender":
    "Der Server lässt diesen Absender nicht zu. Nimm als Absender die Adresse des Kontos.",
  "error.securityType":
    "Die Verbindungsart passt nicht zum Port: 465 gehört zu SSL/TLS, 587 zu STARTTLS.",
  "error.certificate":
    "Das Zertifikat des Servers ist nicht vertrauenswürdig. Stimmt der Servername? Bei einem eigenen Server im Heimnetz hilft „Selbstsigniertes Zertifikat erlauben“.",
  "error.unknownHost": "Einen Server mit diesem Namen gibt es nicht. Bitte den Namen prüfen.",
  "error.timeout":
    "Der Server antwortet nicht. Bitte Server und Port prüfen; vielleicht sperrt eine Firewall den Port.",
  "error.connection": "Keine Verbindung zum Server. Bitte Server, Port und Verbindungsart prüfen.",
  "error.tls":
    "Die verschlüsselte Verbindung kam nicht zustande. Bitte Verbindungsart und Port prüfen.",
  "error.aborted": "Die Verbindung ist abgebrochen. Passt die Verbindungsart zum Port?",
  "error.other": "Der Server hat abgelehnt. Die Antwort steht darunter.",

  "test.connected": "Verbindung zu {host}:{port} steht ({ms} ms).",
  "test.connectedAs":
    "Verbindung zu {host}:{port} steht, Anmeldung als {user} erfolgreich ({ms} ms).",
  "test.invalidRecipient": "Bitte eine gültige E-Mail-Adresse für die Testmail angeben.",
  "test.subject": "Testmail von {app}",
  "test.body":
    "Hallo,\n\ndiese Testmail kommt aus der Werkbank von {app}. Der E-Mail-Versand über {host} funktioniert.\n",
  "test.sent":
    "Testmail an {to} verschickt. Sie sollte in wenigen Minuten ankommen (auch im Spam-Ordner nachsehen).",

  "discovery.invalidAddress": "Bitte eine gültige E-Mail-Adresse angeben, z. B. sam@example.org.",
  "discovery.source.list": "aus der Liste bekannter Anbieter",
  "discovery.source.dns": "aus dem DNS-Eintrag deiner Domain",
  "discovery.source.mx": "erkannt am Mailserver deiner Domain",
  "discovery.source.autoconfig": "aus der Einstellungsdatei deines Anbieters",
  "discovery.source.thunderbird": "aus der Thunderbird-Datenbank",
  "discovery.asked": "Dafür gefragt: {who} – nur mit der Domain, ohne Adresse und Passwort.",
  "discovery.offline": "Ohne Netzaufruf: aus der eingebauten Liste.",
  "discovery.notFound": "Für {domain} hat {app} keinen Server gefunden.",
  "discovery.notFoundText":
    "Trag Server und Port unter „Erweitert“ ein; sie stehen meist in der Hilfe deines Anbieters.",
  "discovery.thunderbird":
    "Dabei geht nur die Domain {domain} an autoconfig.thunderbird.net (Mozilla).",

  "hint.enable":
    "Bei {provider} musst du den Versand per SMTP erst in den Einstellungen des Postfachs freischalten (POP3/IMAP und SMTP erlauben).",
  "hint.appPassword":
    "{provider} braucht ein App-Passwort, nicht das normale Passwort. Du legst es in den Konto-Einstellungen von {provider} an.",
  "hint.tonline":
    "Bei T-Online brauchst du das E-Mail-Passwort aus dem Kundencenter, nicht das Passwort für den Login.",
  "hint.microsoft":
    "Microsoft schaltet die Anmeldung mit Passwort für SMTP aus (Exchange Online Ende Dezember 2026). Nimm die Anmeldung über Microsoft (OAuth).",
  "hint.help": "Hilfe von {provider}",

  "send.paused": "Im Wartungsmodus geht keine E-Mail hinaus – ausgelassen.",
  "send.off": "Der E-Mail-Versand ist nicht eingerichtet.",

  "letter.hello": "Hallo {name},",
  "letter.helloAll": "Hallo,",
  "letter.notYou":
    "Falls du das nicht warst, wende dich bitte sofort an die Person, die {app} verwaltet.",

  "http.forbidden": "E-Mail und Adresse ändern dürfen nur Administratoren.",
  "http.badRequest": "Die Anfrage ließ sich nicht lesen.",
};

export const texts: { en: Record<TextKey, string>; de: Record<TextKey, string> } = { en, de };

export type Locale = keyof typeof texts;

/** The language of a locale such as `de-AT` or `en`; everything else falls back to English. */
export function localeOf(value: string | null | undefined): Locale {
  return value?.trim().toLowerCase().startsWith("de") ? "de" : "en";
}

/** A text in the given language with `{name}` placeholders filled; unknown placeholders stay. */
export function text(
  locale: string | null | undefined,
  key: TextKey,
  values: Record<string, string | number> = {},
): string {
  const template = texts[localeOf(locale)][key] ?? texts.en[key];
  return template.replace(/\{(\w+)\}/g, (all, name: string) =>
    name in values ? String(values[name]) : all,
  );
}

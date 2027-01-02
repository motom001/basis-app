/**
 * Texts of the server's own pages, complete in English and German (AGENTS.md: every text a person sees exists in
 * German too). Keys are flat; `{name}` is replaced by `text()`.
 */
const en = {
  "signin.title": "Sign in",
  "signin.lead": "Sign in to {app}.",
  "signin.email": "E-mail address",
  "signin.password": "Password",
  "signin.submit": "Sign in",
  "signin.refused": "The e-mail address or the password is not right.",
  "signin.username": "User name or e-mail address",
  "signin.refused-username": "The user name or the password is not right.",
  "signin.refused-password": "The password is not right.",
  "signin.blocked": "Too many attempts. Please try again in {minutes} minutes.",
  "signin.blocked-forever": "Too many attempts. An admin has to unlock this sign-in.",
  "signin.busy": "Many sign-ins at once. Please try again in a moment.",
  "signin.code.title": "Second factor",
  "signin.code.lead": "Enter the code from your authenticator app, or one of your recovery codes.",
  "signin.code": "Code",
  "signin.code.submit": "Confirm",
  "signin.code.refused":
    "This code is not right, or the sign-in took too long. Please start again.",
  "required.title": "One more step for your sign-in",
  "required.passkey":
    "{app} requires a passkey for your account. You sign in with your fingerprint, your face or your device's PIN. It takes a minute, then you can go on.",
  "required.passkey.no-address":
    "{app} requires a passkey for your account, but a passkey only counts once the app has a fixed address starting with https://. Until then nobody can set one up.",
  "required.factor":
    "{app} requires a second step at sign-in for your account: a passkey (fingerprint, face or your device's PIN) or a code from an authenticator app. It takes a minute, then you can go on.",
  "required.factor.app-only":
    "{app} requires a second step at sign-in for your account: a code from an authenticator app. It takes a minute, then you can go on.",
  "required.add-passkey": "Add a passkey",
  "required.add-app": "Set up an authenticator app",
  "required.later": "Later",
  "required.continue": "Continue",
  "required.back": "Back",
  "required.ask":
    "If you cannot set it up, ask whoever looks after the sign-in protection of this app.",
  "required.release.lead":
    "You look after the sign-in protection. If this does not work right now, switch the requirement off for everyone who may administer.",
  "required.release": "Switch the requirement off",
  "signin.foreign": "This form was not sent from this site. Please load the page again.",
  "signin.provider-only":
    "This account signs in through the sign-in provider only. Please use the button below the form.",
  "signin.or": "or",
  "signout.submit": "Sign out",
  "fresh.title": "Confirm it is you",
  "fresh.lead":
    "This step changes how your account is protected. Please enter your password again.",
  "fresh.lead-code":
    "This step changes how your account is protected. Please enter your password and a code from your authenticator app again.",
  "fresh.submit": "Confirm",
  "fresh.refused": "The password or the code is not right.",
  "fresh.lead-provider":
    "This step changes how your account is protected. Please sign in again where you usually sign in.",
  "fresh.done.title": "Confirmed",
  "fresh.done.lead": "You can close this window. The page you came from goes on by itself.",
  "fresh.provider-only": "This account signs in through its provider. Please confirm there.",
  "fresh.none": "This account has no way to confirm here. Please ask an admin for a password link.",
  "consent.title": "Connect an app",
  "consent.lead": "{app} wants to use {site} on your behalf, signed in as {name}.",
  "consent.owner":
    "It will belong to {name}: it never gets more than {name} may do, and only {name} is asked and notified about what it wants to do.",
  "consent.other": "Not {name}?",
  "consent.other-submit": "Use another account",
  "consent.host": "It takes your answer back to {host}.",
  "consent.loopback": "It takes your answer back to a program on this computer.",
  "consent.fixed": "An admin set up this app.",
  "consent.registered": "This app registered itself. Connect it only if you started this.",
  "consent.scopes": "The app may",
  "consent.none": "Your account may not give this app any right.",
  "consent.allow": "Allow",
  "consent.deny": "Do not allow",
  "consent.paused":
    "New AI assistants are not accepted right now. An admin opens pairing in the Workbench under AI assistants, for two minutes. Then reload this page and allow it.",
  "consent.reload": "Reload",
  "consent.gone": "This request is no longer open. Please start the connection in the app again.",
  "apps.title": "Connected apps",
  "apps.lead": "These apps can use {site} on your behalf. Disconnect an app and it stops at once.",
  "apps.none": "No app is connected.",
  "apps.since": "Connected on {date}",
  "apps.used": "last used on {date}",
  "apps.never": "not used yet",
  "apps.disconnect": "Disconnect",
  "apps.done": "{app} is disconnected.",
  "apps.account": "My account",
  "rescue.title": "Emergency access",
  "rescue.lead-new":
    "Set a password for the new admin account {email}. Then sign in with this address.",
  "rescue.lead-existing":
    "Set a new password for {name} ({email}). All sessions of this account end and its second factor is removed.",
  "rescue.password": "New password",
  "rescue.repeat": "Repeat the password",
  "rescue.submit": "Set password",
  "rescue.mismatch": "The two passwords are not the same.",
  "rescue.gone":
    "This link is not valid any more. Links from the emergency access work once and for 15 minutes.",
  "rescue.done": "The password is set. You can now sign in as {email}.",
  "rescue.done-new":
    "Afterwards give this account your own name and address, or create your own admin account and lock this one.",
  "rescue.signin": "Go to sign-in",
  "link.title": "Set your password",
  "link.lead": "Set a password for {name} ({email}). Then sign in with this address.",
  "link.gone":
    "This link is not valid any more: it was used, replaced by a newer one, or it ran out. Please ask an admin for a new one.",
  "link.notice.title": "A password link was shown",
  "link.notice": "{by} was shown a password link for your account on {at}.",
  "link.notice.lead":
    "Whoever used such a link could sign in as you. If you did not ask for it, set a new password and tell an admin.",
  "link.notice.ok": "Understood",
  "as.bar": "Signed in as {name}",
  "as.back": "Back to my own account",
  "as.refused": "Signing in as this person did not work.",
  "as.notice.title": "An admin was signed in as you",
  "as.notice": "{by} was signed in as you on {at}.",
  "as.notice.lead":
    "An admin can sign in as you for up to an hour to see and fix what you see, without your password. Everything done then is in the log with both names. If this surprises you, ask your admin.",
  "api.sign-in-as-admin": "Signing in as another admin is not possible.",
  "password.too-short": "The password is too short. Use at least {min} characters.",
  "password.too-long": "The password is too long.",
  "password.common": "This password is too common. Please choose another one.",
  "password.is-email": "The password must not be the e-mail address.",
  "api.sign-in": "Please sign in.",
  "api.json-only": "Changes are accepted only as JSON.",
  "api.invalid": "This input does not fit.",
  "api.exceptions":
    "Please enter IP addresses or networks such as 192.168.0.0/16, separated by commas.",
  "api.not-found": "This does not exist (any more).",
  "api.forbidden": "You may not do this.",
  "api.signed-in-as":
    "Not while you are signed in as another person. Go back to your own account first.",
  "api.not-fresh": "Please confirm it is you first.",
  "api.current": "The current password is not right.",
  "api.required": "The second factor is required for your account and cannot be removed.",
  "api.code": "This code is not right.",
  "api.setup-expired": "The setup took too long. Please start again.",
  "api.provider-only": "This account signs in through its provider and has no password.",
  "api.locked": "This account is locked.",
  "api.full-admin": "Only an admin with full administration may do this.",
  "api.not-admin": "This account has no admin rights.",
  "api.picture-type": "Please choose a picture as PNG, JPEG or WebP.",
  "api.picture-size": "The picture is too large: at most 512 KB and 1024 pixels on each side.",
  "api.absence": "The absence does not fit: check the days and the deputy.",
  "api.conflict": "This e-mail address is already used by another account.",
  "api.last-admin": "There must always be one active admin.",
  "api.needs-changed":
    "The package says something else by now. Look at what it needs again, then accept it.",
  "api.rights-changed":
    "These rights were changed again since, so this can no longer be taken back.",
  "api.self": "You cannot do this with your own account.",
  "api.in-use": "This account has already been used. Lock it instead.",
  "signin.off.lead":
    "The password of {app} is switched off: anyone who reaches this page is signed in as {name}.",
  "signin.off.submit": "Continue as {name}",
  "signin.hint": "Your password hint: {hint}",
  "fresh.off.lead": "The password is switched off. Confirm with one click that you want to go on.",
  "api.one-account": "The password can only be switched off while you are the only active account.",
  "api.password-off":
    "The password is switched off. Switch it on again first, then add another account.",
  "api.hint": "The password hint is too long: one short sentence, at most 120 characters.",
  "api.hint-reveals": "The password hint must not contain the password.",
  "api.understood": "Please confirm that you have read the warning.",
  "error.title": "Something went wrong",
  "error.notfound": "This page does not exist.",
} as const;

export type TextKey = keyof typeof en;

const de: Record<TextKey, string> = {
  "signin.title": "Anmelden",
  "signin.lead": "Bei {app} anmelden.",
  "signin.email": "E-Mail-Adresse",
  "signin.password": "Passwort",
  "signin.submit": "Anmelden",
  "signin.refused": "Die E-Mail-Adresse oder das Passwort stimmt nicht.",
  "signin.username": "Benutzername oder E-Mail-Adresse",
  "signin.refused-username": "Der Benutzername oder das Passwort stimmt nicht.",
  "signin.refused-password": "Das Passwort stimmt nicht.",
  "signin.blocked": "Zu viele Versuche. Bitte versuche es in {minutes} Minuten wieder.",
  "signin.blocked-forever": "Zu viele Versuche. Ein Admin muss diese Anmeldung freigeben.",
  "signin.busy": "Gerade melden sich viele an. Bitte versuche es gleich noch einmal.",
  "required.title": "Noch ein Schritt für deine Anmeldung",
  "required.passkey":
    "{app} verlangt für dein Konto einen Passkey. Damit meldest du dich mit Fingerabdruck, Gesicht oder der PIN deines Geräts an. Es dauert eine Minute, dann geht es weiter.",
  "required.passkey.no-address":
    "{app} verlangt für dein Konto einen Passkey. Ein Passkey zählt aber erst, wenn die App eine feste Adresse hat, die mit https:// beginnt. Bis dahin kann niemand einen einrichten.",
  "required.factor":
    "{app} verlangt für dein Konto einen zweiten Schritt bei der Anmeldung: einen Passkey (Fingerabdruck, Gesicht oder die PIN deines Geräts) oder einen Code aus einer Authenticator-App. Es dauert eine Minute, dann geht es weiter.",
  "required.factor.app-only":
    "{app} verlangt für dein Konto einen zweiten Schritt bei der Anmeldung: einen Code aus einer Authenticator-App. Es dauert eine Minute, dann geht es weiter.",
  "required.add-passkey": "Passkey hinzufügen",
  "required.add-app": "Authenticator-App einrichten",
  "required.later": "Später",
  "required.continue": "Weiter",
  "required.back": "Zurück",
  "required.ask":
    "Wenn du es nicht einrichten kannst, frag die Person, die sich um den Anmeldeschutz dieser App kümmert.",
  "required.release.lead":
    "Du kümmerst dich um den Anmeldeschutz. Wenn es gerade nicht geht, schalte die Pflicht für alle aus, die verwalten dürfen.",
  "required.release": "Pflicht ausschalten",
  "signin.code.title": "Zweiter Faktor",
  "signin.code.lead":
    "Gib den Code aus deiner Authenticator-App ein oder einen deiner Wiederherstellungscodes.",
  "signin.code": "Code",
  "signin.code.submit": "Bestätigen",
  "signin.code.refused":
    "Dieser Code stimmt nicht, oder die Anmeldung hat zu lange gedauert. Bitte fang neu an.",
  "signin.foreign": "Dieses Formular kam nicht von dieser Seite. Bitte lade die Seite neu.",
  "signin.provider-only":
    "Dieses Konto meldet sich nur über den Anbieter für die Anmeldung an. Bitte nutze den Knopf unter dem Formular.",
  "signin.or": "oder",
  "signout.submit": "Abmelden",
  "fresh.title": "Bestätige, dass du es bist",
  "fresh.lead":
    "Dieser Schritt ändert, wie dein Konto geschützt ist. Bitte gib dein Passwort noch einmal ein.",
  "fresh.lead-code":
    "Dieser Schritt ändert, wie dein Konto geschützt ist. Bitte gib dein Passwort und einen Code aus deiner Authenticator-App noch einmal ein.",
  "fresh.submit": "Bestätigen",
  "fresh.refused": "Das Passwort oder der Code stimmt nicht.",
  "fresh.lead-provider":
    "Dieser Schritt ändert, wie dein Konto geschützt ist. Bitte melde dich noch einmal dort an, wo du dich sonst anmeldest.",
  "fresh.done.title": "Bestätigt",
  "fresh.done.lead":
    "Du kannst dieses Fenster schließen. Die Seite, von der du kommst, macht von selbst weiter.",
  "fresh.provider-only": "Dieses Konto meldet sich über seinen Anbieter an. Bitte bestätige dort.",
  "fresh.none":
    "Dieses Konto kann hier nicht bestätigen. Bitte frag einen Admin nach einem Passwort-Link.",
  "consent.title": "KI-Assistent zulassen",
  "consent.lead": "{app} möchte {site} in deinem Namen nutzen, angemeldet als {name}.",
  "consent.owner":
    "Er gehört dann zu {name}: Er bekommt nie mehr, als {name} darf, und nur {name} bekommt seine Rückfragen und Mitteilungen.",
  "consent.other": "Nicht {name}?",
  "consent.other-submit": "Anderes Konto verwenden",
  "consent.host": "Deine Antwort geht zurück an {host}.",
  "consent.loopback": "Deine Antwort geht zurück an ein Programm auf diesem Computer.",
  "consent.fixed": "Diesen KI-Assistenten hat ein Admin eingerichtet.",
  "consent.registered":
    "Dieser KI-Assistent hat sich selbst angemeldet. Lass ihn nur zu, wenn du das gerade begonnen hast.",
  "consent.scopes": "Der KI-Assistent darf",
  "consent.none": "Dein Konto darf diesem KI-Assistenten keine Berechtigung geben.",
  "consent.allow": "Erlauben",
  "consent.deny": "Nicht erlauben",
  "consent.paused":
    "Neue KI-Assistenten werden gerade nicht angenommen. Ein Admin öffnet das Anlernen in der Werkbank unter KI-Assistenten, für zwei Minuten. Lade danach diese Seite neu und erlaube ihn.",
  "consent.reload": "Neu laden",
  "consent.gone":
    "Diese Anfrage ist nicht mehr offen. Bitte starte die Verbindung im KI-Assistenten neu.",
  "apps.title": "Zugelassene KI-Assistenten",
  "apps.lead":
    "Diese KI-Assistenten können {site} in deinem Namen nutzen. Trennst du einen, hört er sofort auf.",
  "apps.none": "Keine App ist verbunden.",
  "apps.since": "Verbunden am {date}",
  "apps.used": "zuletzt genutzt am {date}",
  "apps.never": "noch nicht genutzt",
  "apps.disconnect": "Trennen",
  "apps.done": "{app} ist getrennt.",
  "apps.account": "Mein Konto",
  "rescue.title": "Notfallzugang",
  "rescue.lead-new":
    "Lege ein Passwort für das neue Admin-Konto {email} fest. Danach meldest du dich mit dieser Adresse an.",
  "rescue.lead-existing":
    "Lege ein neues Passwort für {name} ({email}) fest. Alle Sitzungen dieses Kontos enden, und sein zweiter Faktor wird entfernt.",
  "rescue.password": "Neues Passwort",
  "rescue.repeat": "Passwort wiederholen",
  "rescue.submit": "Passwort festlegen",
  "rescue.mismatch": "Die beiden Passwörter sind nicht gleich.",
  "rescue.gone":
    "Dieser Link gilt nicht mehr. Links aus dem Notfallzugang gelten einmal und 15 Minuten lang.",
  "rescue.done": "Das Passwort ist festgelegt. Du kannst dich jetzt als {email} anmelden.",
  "rescue.done-new":
    "Gib diesem Konto danach deinen eigenen Namen und deine Adresse, oder lege dein eigenes Admin-Konto an und sperre dieses.",
  "rescue.signin": "Zur Anmeldung",
  "link.title": "Passwort festlegen",
  "link.lead":
    "Lege ein Passwort für {name} ({email}) fest. Danach meldest du dich mit dieser Adresse an.",
  "link.gone":
    "Dieser Link gilt nicht mehr: Er wurde benutzt, durch einen neueren ersetzt oder ist abgelaufen. Bitte frag einen Admin nach einem neuen.",
  "link.notice.title": "Ein Passwort-Link wurde angezeigt",
  "link.notice": "{by} wurde am {at} ein Passwort-Link für dein Konto angezeigt.",
  "link.notice.lead":
    "Wer so einen Link benutzt, kann sich als du anmelden. Wenn du ihn nicht angefragt hast, leg ein neues Passwort fest und sag einem Admin Bescheid.",
  "link.notice.ok": "Verstanden",
  "as.bar": "Angemeldet als {name}",
  "as.back": "Zurück zum eigenen Konto",
  "as.refused": "Als diese Person anmelden hat nicht geklappt.",
  "as.notice.title": "Ein Admin war als du angemeldet",
  "as.notice": "{by} war am {at} als du angemeldet.",
  "as.notice.lead":
    "Ein Admin kann sich bis zu einer Stunde als du anmelden, um zu sehen und zu beheben, was du siehst, ohne dein Passwort. Alles, was dabei geschieht, steht mit beiden Namen im Protokoll. Wenn dich das überrascht, frag deinen Admin.",
  "api.sign-in-as-admin": "Als ein anderer Admin anmelden geht nicht.",
  "password.too-short": "Das Passwort ist zu kurz. Nimm mindestens {min} Zeichen.",
  "password.too-long": "Das Passwort ist zu lang.",
  "password.common": "Dieses Passwort ist zu verbreitet. Bitte wähle ein anderes.",
  "password.is-email": "Das Passwort darf nicht die E-Mail-Adresse sein.",
  "api.sign-in": "Bitte melde dich an.",
  "api.json-only": "Änderungen werden nur als JSON angenommen.",
  "api.invalid": "Diese Eingabe passt nicht.",
  "api.exceptions":
    "Bitte gib IP-Adressen oder Netze wie 192.168.0.0/16 ein, getrennt durch Kommas.",
  "api.not-found": "Das gibt es nicht (mehr).",
  "api.forbidden": "Das darfst du nicht.",
  "api.signed-in-as":
    "Nicht, solange du als eine andere Person angemeldet bist. Geh zuerst zurück zum eigenen Konto.",
  "api.not-fresh": "Bitte bestätige zuerst, dass du es bist.",
  "api.current": "Das aktuelle Passwort stimmt nicht.",
  "api.required": "Für dein Konto ist der zweite Faktor Pflicht und kann nicht entfernt werden.",
  "api.code": "Dieser Code stimmt nicht.",
  "api.setup-expired": "Die Einrichtung hat zu lange gedauert. Bitte fang neu an.",
  "api.provider-only": "Dieses Konto meldet sich über seinen Anbieter an und hat kein Passwort.",
  "api.locked": "Dieses Konto ist gesperrt.",
  "api.full-admin": "Das darf nur, wer die gesamte Verwaltung hat.",
  "api.not-admin": "Dieses Konto hat keine Verwaltungsrechte.",
  "api.picture-type": "Bitte wähle ein Bild als PNG, JPEG oder WebP.",
  "api.picture-size": "Das Bild ist zu groß: höchstens 512 KB und 1024 Pixel je Seite.",
  "api.absence": "Die Abwesenheit passt nicht: Prüfe die Tage und die Vertretung.",
  "api.conflict": "Diese E-Mail-Adresse hat schon ein anderes Konto.",
  "api.last-admin": "Es muss immer einen aktiven Admin geben.",
  "api.needs-changed":
    "Das Paket sagt inzwischen etwas anderes. Sieh dir noch einmal an, was es braucht, und übernimm es dann.",
  "api.rights-changed":
    "Diese Rechte wurden inzwischen noch einmal geändert, das lässt sich nicht mehr zurücknehmen.",
  "api.self": "Das geht nicht mit deinem eigenen Konto.",
  "api.in-use": "Dieses Konto wurde schon benutzt. Sperre es stattdessen.",
  "signin.off.lead":
    "Das Passwort von {app} ist abgeschaltet: Wer diese Seite erreicht, ist als {name} angemeldet.",
  "signin.off.submit": "Weiter als {name}",
  "signin.hint": "Dein Passworthinweis: {hint}",
  "fresh.off.lead":
    "Das Passwort ist abgeschaltet. Bestätige mit einem Klick, dass du weitermachen willst.",
  "api.one-account":
    "Das Passwort lässt sich nur abschalten, solange du das einzige aktive Konto bist.",
  "api.password-off":
    "Das Passwort ist abgeschaltet. Schalte es zuerst wieder ein, dann lege ein weiteres Konto an.",
  "api.hint": "Der Passworthinweis ist zu lang: ein kurzer Satz, höchstens 120 Zeichen.",
  "api.hint-reveals": "Der Passworthinweis darf das Passwort nicht enthalten.",
  "api.understood": "Bitte bestätige, dass du die Warnung gelesen hast.",
  "error.title": "Etwas ist schiefgegangen",
  "error.notfound": "Diese Seite gibt es nicht.",
};

export const LOCALES = { en, de } as const;
export type Locale = keyof typeof LOCALES;

/** The account's language, else the first supported one the browser asks for, else English. */
export function pickLocale(
  accountLocale: string | null | undefined,
  acceptLanguage: string | null,
): Locale {
  const wanted = [
    accountLocale ?? "",
    ...(acceptLanguage ?? "")
      .split(",")
      .map((part) => {
        const [tag = "", q] = part.trim().split(";q=");
        return { tag, q: q === undefined ? 1 : Number(q) };
      })
      .filter((x) => x.tag && x.q > 0)
      .sort((a, b) => b.q - a.q)
      .map((x) => x.tag),
  ];
  for (const tag of wanted) {
    const base = tag.toLowerCase().split("-")[0];
    if (base === "de" || base === "en") return base;
  }
  return "en";
}

export function text(
  locale: Locale,
  key: TextKey,
  vars: Record<string, string | number> = {},
): string {
  return LOCALES[locale][key].replace(/\{(\w+)\}/gu, (_, name: string) =>
    String(vars[name] ?? `{${name}}`),
  );
}

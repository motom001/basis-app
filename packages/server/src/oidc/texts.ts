// From Ablago (motom001/dms), shared/src/sprachen/{de,en}/meldungen/anmeldung.json (keys "oidc.*"),
// anmeldung.json ("anbieterfehler.*", "fehler.anbieter*") and werkbank/anmeldeschutz.json.

/** The languages of the provider sign-in texts. German is the first further language after English. */
export type Locale = "en" | "de";

const en = {
  // Settings
  buttonDefault: "Sign in with company account",
  issuerInvalid: "The provider’s address isn’t a valid URL.",
  issuerHttps: "The provider must be reachable via https (http only in your own network).",
  issuerQuery: "The provider’s address must not have ? or # parts.",
  switchOnIncomplete: "To switch on, please enter the provider’s address and client ID.",
  issuerFirst: "Please enter the provider’s address first.",
  secretUnreadable:
    "The client secret can’t be read with the current key. Please enter it again in the Workbench.",
  testWorks: "Connection works: {issuer}, {keys} key(s){logout}.",
  testLogout: ", signing out at the provider possible",
  testNoLogout: ", without signing out at the provider",
  // Labels for the app's settings page
  title: "Sign-in through a provider",
  lead: "Sign in with the account of an identity provider via OpenID Connect – e.g. Microsoft Entra ID (Microsoft 365), Google Workspace, Keycloak, Authentik or Authelia. Matching is by email address.",
  redirectHint:
    "Enter at the provider as the redirect URI: {redirect}. After signing out back to: {postLogout}",
  labelIssuer: "Provider’s address",
  hintIssuer: "Issuer, e.g. https://login.microsoftonline.com/<Tenant>/v2.0",
  labelClientId: "Client ID",
  labelClientSecret: "Client secret",
  hintSecretSaved: "saved – leave empty to keep it",
  hintSecretEmpty: "empty for public clients",
  labelButton: "Button label",
  labelCreate: "Create unknown addresses as new users",
  hintCreate: "otherwise only accounts that already exist",
  labelNewRole: "Role of new accounts",
  labelAdminGroup: "Group for the admin role",
  hintAdminGroup: "empty: grant the admin role only in the app",
  labelGroupsClaim: "Claim with the groups",
  hintGroupsClaim: "usually groups",
  labelPasswordOnlyAdmins: "Password sign-in only for people with admin rights",
  hintPasswordOnlyAdmins: "as an emergency route in case the provider fails",
  labelLogoutAtProvider: "When signing out, also sign out at the provider",
  labelEnabled: "Sign-in with this provider",
  hintEnabled: "On: the sign-in page shows a button for it.",
  labelTest: "Check connection",
  labelDeleteSecret: "Delete secret",
  deleteSecretQuestion: "Delete client secret?",
  deleteSecretText:
    "The app forgets the stored client secret. Signing in with this provider only works again once you enter a new one.",
  secretDeleted: "Client secret deleted.",
  // Presets
  presetEntra:
    "Register an app under Entra ID → App registrations, type Web. Tenant ID from the overview. For groups add the “groups” claim to the ID token (token configuration); the group is then named by its object ID.",
  presetGoogle:
    "Create an OAuth client of type “Web application” in the Google Cloud console (APIs & Services → Credentials). Google sends no groups: leave the admin group empty and grant the admin role in the app.",
  presetKeycloak:
    "Create a client in the realm (OpenID Connect, client authentication on for a secret). For groups add a “Group Membership” mapper with the claim name groups and “Full group path” off.",
  presetAuthentik:
    "Create an OAuth2/OpenID provider and an application; the issuer ends with the application’s slug and a slash. Groups come in the claim groups with the scope profile.",
  presetAuthelia:
    "Add a client under identity_providers.oidc.clients with the redirect URI; groups come in the claim groups with the scope groups.",
  presetOther:
    "Any other OpenID Connect provider: enter the address its discovery document is under.",
  // Errors while checking the provider
  tokenInvalid: "Invalid ID token.",
  none: "(none)",
  tokenAlgorithm: "ID token with a method that isn’t allowed: {alg}.",
  tokenSignature: "The ID token’s signature doesn’t match.",
  tokenIssuer: "The ID token comes from a different issuer.",
  tokenAudience: "The ID token was issued for a different application.",
  tokenExpired: "The ID token has expired. Check the time on the server and the provider.",
  tokenFuture:
    "The ID token was issued in the future. Check the time on the server and the provider.",
  tokenNonce: "The ID token doesn’t belong to this sign-in.",
  tokenSubject: "The ID token names no user.",
  tokenNoKey: "No key of the provider matches the ID token.",
  emailUnverified: "The provider hasn’t confirmed the email address.",
  emailMissing:
    "The provider delivers no email address. Please allow the scope “email” at the provider.",
  unreachable: "The provider can’t be reached ({host}): {message}",
  discoveryMissing:
    "The provider delivers no OpenID configuration (HTTP {status}). Is the address right?",
  discoveryIncomplete: "The provider’s OpenID configuration is incomplete.",
  discoveryIssuer: "The provider calls itself {issuer} – please enter exactly this address.",
  keysMissing: "The provider’s keys can’t be retrieved (HTTP {status}).",
  keysUnreadable: "The provider’s keys can’t be read.",
  notOn: "Sign-in through a provider isn’t switched on.",
  tooMany: "Too many open sign-ins. Please try again in a moment.",
  expired: "The sign-in has expired. Please start again.",
  otherBrowser: "The sign-in was started in a different browser. Please start again.",
  providerRefused: "The provider refused the sign-in: {value}",
  noCode: "The provider delivered no code.",
  http: "HTTP {status}",
  codeNotRedeemed: "The provider didn’t redeem the code: {value}",
  unknownAccount:
    "There is no account for {email}. Ask the person who administers {app} to create one for you.",
  locked: "This account is deactivated.",
  passwordProviderOnly: "Please sign in with “{button}”.",
  // The page after a failed sign-in (fixed sentences only, details in the log)
  failedTitle: "Sign-in did not work",
  backToSignIn: "Back to sign-in",
  "failure.not-set-up":
    "Sign-in with a provider is not set up or switched off. Please sign in with your password.",
  "failure.unreachable":
    "The sign-in provider cannot be reached right now. Please try again later.",
  "failure.expired": "The sign-in with the provider has expired. Please start again.",
  "failure.other-browser":
    "The sign-in was started in another browser. Please start again in this browser.",
  "failure.refused": "The provider did not confirm the sign-in.",
  "failure.token-invalid": "The provider’s answer could not be verified. Please try again.",
  "failure.email-missing": "The provider did not supply a confirmed email address.",
  "failure.no-account":
    "There is no account in {app} for this provider account. Ask the person who administers {app} to create one for you.",
  "failure.locked": "This account is deactivated.",
  "failure.unknown":
    "Sign-in with the provider did not work. Details are in the log for administrators.",
  // JSON routes
  signInRequired: "Please sign in.",
  adminsOnly: "Only people with admin rights can do this.",
  fullAdminOnly: "Only an admin with full administration may do this.",
  notFresh: "Please confirm it is you first: sign in again and try once more.",
  invalidJson: "The request is not valid JSON.",
} as const;

export type TextKey = keyof typeof en;

const de: Record<TextKey, string> = {
  buttonDefault: "Mit Firmenkonto anmelden",
  issuerInvalid: "Die Adresse des Anbieters ist keine gültige URL.",
  issuerHttps: "Der Anbieter muss über https erreichbar sein (http nur im eigenen Netz).",
  issuerQuery: "Die Adresse des Anbieters darf keine ?- oder #-Teile haben.",
  switchOnIncomplete: "Zum Einschalten bitte Adresse des Anbieters und Client-ID eintragen.",
  issuerFirst: "Bitte zuerst die Adresse des Anbieters eintragen.",
  secretUnreadable:
    "Das Client-Secret ist mit dem aktuellen Schlüssel nicht lesbar. Bitte in der Werkbank neu eintragen.",
  testWorks: "Verbindung klappt: {issuer}, {keys} Schlüssel{logout}.",
  testLogout: ", Abmelden beim Anbieter möglich",
  testNoLogout: ", ohne Abmelden beim Anbieter",
  title: "Anmeldung über einen Anbieter",
  lead: "Anmelden mit dem Konto eines Identitätsanbieters per OpenID Connect – z. B. Microsoft Entra ID (Microsoft 365), Google Workspace, Keycloak, Authentik oder Authelia. Zugeordnet wird über die E-Mail-Adresse.",
  redirectHint:
    "Beim Anbieter als Weiterleitungs-URI eintragen: {redirect}. Nach dem Abmelden zurück zu: {postLogout}",
  labelIssuer: "Adresse des Anbieters",
  hintIssuer: "Issuer, z. B. https://login.microsoftonline.com/<Tenant>/v2.0",
  labelClientId: "Client-ID",
  labelClientSecret: "Client-Secret",
  hintSecretSaved: "gespeichert – leer lassen, um es zu behalten",
  hintSecretEmpty: "leer für öffentliche Clients",
  labelButton: "Beschriftung des Knopfes",
  labelCreate: "Unbekannte Adressen als neue Benutzer anlegen",
  hintCreate: "sonst nur Benutzerkonten, die es schon gibt",
  labelNewRole: "Rolle neuer Benutzerkonten",
  labelAdminGroup: "Gruppe für die Rolle Admin",
  hintAdminGroup: "leer: die Rolle Admin nur in der App vergeben",
  labelGroupsClaim: "Claim mit den Gruppen",
  hintGroupsClaim: "meist groups",
  labelPasswordOnlyAdmins: "Passwort-Anmeldung nur noch für Personen mit Admin-Berechtigungen",
  hintPasswordOnlyAdmins: "als Notzugang, falls der Anbieter ausfällt",
  labelLogoutAtProvider: "Beim Abmelden auch beim Anbieter abmelden",
  labelEnabled: "Anmeldung über diesen Anbieter",
  hintEnabled: "An: Auf der Anmeldeseite steht ein Knopf dafür.",
  labelTest: "Verbindung prüfen",
  labelDeleteSecret: "Secret löschen",
  deleteSecretQuestion: "Client-Secret löschen?",
  deleteSecretText:
    "Die App vergisst das gespeicherte Client-Secret. Die Anmeldung über diesen Anbieter geht erst wieder, wenn du ein neues einträgst.",
  secretDeleted: "Client-Secret gelöscht.",
  presetEntra:
    "Unter Entra ID → App-Registrierungen eine App vom Typ Web anlegen. Die Tenant-ID steht in der Übersicht. Für Gruppen in der Tokenkonfiguration den Claim „groups“ zum ID-Token hinzufügen; die Gruppe heißt dann nach ihrer Objekt-ID.",
  presetGoogle:
    "In der Google Cloud Console (APIs & Dienste → Anmeldedaten) einen OAuth-Client vom Typ „Webanwendung“ anlegen. Google liefert keine Gruppen: Admin-Gruppe leer lassen und die Rolle Admin in der App vergeben.",
  presetKeycloak:
    "Im Realm einen Client anlegen (OpenID Connect, Client-Authentifizierung an für ein Secret). Für Gruppen einen Mapper „Group Membership“ mit dem Claim-Namen groups anlegen, „Full group path“ aus.",
  presetAuthentik:
    "Einen OAuth2/OpenID-Provider und eine Anwendung anlegen; der Issuer endet auf den Slug der Anwendung und einen Schrägstrich. Gruppen kommen im Claim groups mit dem Scope profile.",
  presetAuthelia:
    "Unter identity_providers.oidc.clients einen Client mit der Weiterleitungs-URI eintragen; Gruppen kommen im Claim groups mit dem Scope groups.",
  presetOther:
    "Jeder andere OpenID-Connect-Anbieter: die Adresse eintragen, unter der sein Discovery-Dokument liegt.",
  tokenInvalid: "Ungültiges ID-Token.",
  none: "(keins)",
  tokenAlgorithm: "ID-Token mit nicht erlaubtem Verfahren {alg}.",
  tokenSignature: "Die Signatur des ID-Tokens stimmt nicht.",
  tokenIssuer: "Das ID-Token stammt von einem anderen Aussteller.",
  tokenAudience: "Das ID-Token ist für eine andere Anwendung ausgestellt.",
  tokenExpired: "Das ID-Token ist abgelaufen. Uhrzeit von Server und Anbieter prüfen.",
  tokenFuture:
    "Das ID-Token ist in der Zukunft ausgestellt. Uhrzeit von Server und Anbieter prüfen.",
  tokenNonce: "Das ID-Token gehört nicht zu dieser Anmeldung.",
  tokenSubject: "Das ID-Token nennt keinen Benutzer.",
  tokenNoKey: "Zum ID-Token passt kein Schlüssel des Anbieters.",
  emailUnverified: "Der Anbieter hat die E-Mail-Adresse nicht bestätigt.",
  emailMissing:
    "Der Anbieter liefert keine E-Mail-Adresse. Bitte beim Anbieter den Scope „email“ freigeben.",
  unreachable: "Der Anbieter ist nicht erreichbar ({host}): {message}",
  discoveryMissing:
    "Der Anbieter liefert keine OpenID-Konfiguration (HTTP {status}). Stimmt die Adresse?",
  discoveryIncomplete: "Die OpenID-Konfiguration des Anbieters ist unvollständig.",
  discoveryIssuer: "Der Anbieter nennt sich {issuer} – bitte genau diese Adresse eintragen.",
  keysMissing: "Die Schlüssel des Anbieters sind nicht abrufbar (HTTP {status}).",
  keysUnreadable: "Die Schlüssel des Anbieters sind unlesbar.",
  notOn: "Die Anmeldung über einen Anbieter ist nicht eingeschaltet.",
  tooMany: "Zu viele offene Anmeldungen. Bitte gleich noch einmal.",
  expired: "Die Anmeldung ist abgelaufen. Bitte noch einmal beginnen.",
  otherBrowser:
    "Die Anmeldung wurde in einem anderen Browser begonnen. Bitte noch einmal beginnen.",
  providerRefused: "Der Anbieter hat die Anmeldung abgelehnt: {value}",
  noCode: "Der Anbieter hat keinen Code geliefert.",
  http: "HTTP {status}",
  codeNotRedeemed: "Der Anbieter hat den Code nicht eingelöst: {value}",
  unknownAccount:
    "Für {email} gibt es keinen Zugang. Bitte die Person, die {app} verwaltet, dich anzulegen.",
  locked: "Dieser Zugang ist deaktiviert.",
  passwordProviderOnly: "Bitte über „{button}“ anmelden.",
  failedTitle: "Anmeldung hat nicht geklappt",
  backToSignIn: "Zurück zur Anmeldung",
  "failure.not-set-up":
    "Die Anmeldung über einen Anbieter ist nicht eingerichtet oder ausgeschaltet. Bitte melde dich mit Passwort an.",
  "failure.unreachable":
    "Der Anbieter für die Anmeldung ist gerade nicht erreichbar. Bitte versuche es später noch einmal.",
  "failure.expired": "Die Anmeldung beim Anbieter ist abgelaufen. Bitte beginne sie noch einmal.",
  "failure.other-browser":
    "Die Anmeldung wurde in einem anderen Browser begonnen. Bitte beginne sie in diesem Browser noch einmal.",
  "failure.refused": "Der Anbieter hat die Anmeldung nicht bestätigt.",
  "failure.token-invalid":
    "Die Antwort des Anbieters ließ sich nicht prüfen. Bitte versuche es noch einmal.",
  "failure.email-missing": "Der Anbieter hat keine bestätigte E-Mail-Adresse geliefert.",
  "failure.no-account":
    "Für dieses Konto beim Anbieter gibt es in {app} keinen Zugang. Bitte die Person, die {app} verwaltet, dich anzulegen.",
  "failure.locked": "Dieser Zugang ist deaktiviert.",
  "failure.unknown":
    "Die Anmeldung über den Anbieter hat nicht geklappt. Einzelheiten stehen im Protokoll für die Verwaltung.",
  signInRequired: "Bitte melde dich an.",
  adminsOnly: "Das dürfen nur Personen mit Admin-Berechtigungen.",
  fullAdminOnly: "Das darf nur, wer die gesamte Verwaltung hat.",
  notFresh:
    "Bitte bestätige zuerst, dass du es bist: Melde dich neu an und versuche es noch einmal.",
  invalidJson: "Die Anfrage ist kein gültiges JSON.",
};

export const texts = { en, de } as const;

/** The text in the language, placeholders `{name}` filled in; unknown languages fall back to English. */
export function text(
  locale: string | null | undefined,
  key: TextKey,
  values: Record<string, string | number> = {},
): string {
  const dictionary: Record<TextKey, string> = locale === "de" ? texts.de : texts.en;
  return dictionary[key].replace(/\{(\w+)\}/gu, (whole, name: string) =>
    name in values ? String(values[name]) : whole,
  );
}

/** The language from `Accept-Language`: German when it comes before English, else English. */
export function localeOf(request: Request | null | undefined): Locale {
  const header = request?.headers.get("accept-language") ?? "";
  for (const part of header.split(",")) {
    const tag = part.split(";")[0]?.trim().toLowerCase() ?? "";
    if (tag.startsWith("de")) return "de";
    if (tag.startsWith("en")) return "en";
  }
  return "en";
}

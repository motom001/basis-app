# Anmeldung über einen Anbieter (OpenID Connect)

[English](oidc.md) · **Deutsch**

Statt mit Passwort melden sich Personen mit dem Konto eines Identitätsanbieters an – etwa **Microsoft Entra ID** (Microsoft 365), **Google Workspace**, **Keycloak**, **Authentik** oder **Authelia**. Auf der Anmeldeseite erscheint dann ein Knopf wie **Mit Firmenkonto anmelden**. So behält der Haushalt oder das Büro ein Passwort und einen zweiten Faktor für alle Apps. Der Anbieter sieht dabei jede Anmeldung (wer, wann) – deine Daten sieht er nicht. Die Funktion kommt aus Ablago; `@basis-app/server` enthält Logik und Routen, die App zeigt die Einstellungen in ihrer Werkbank.

## Beim Anbieter

Lege beim Anbieter eine Anwendung (Client) vom Typ _Web_ an:

- **Weiterleitungs-URI** (Redirect URI): steht in den Einstellungen, z. B. `https://app.example.org/signin/provider/callback`. Sie folgt aus der Adresse der App.
- **Abmelde-Adresse** (Post-Logout Redirect URI): die Adresse der App mit `/` am Ende.
- **Scopes:** `openid`, `email`, `profile`.
- Notiere **Client-ID** und **Client-Secret**.

| Anbieter           | Adresse des Anbieters (Issuer)                       | Hinweise                                                                                        |
| ------------------ | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Microsoft Entra ID | `https://login.microsoftonline.com/<Tenant-ID>/v2.0` | Für Gruppen den Claim `groups` zum ID-Token hinzufügen; eine Gruppe heißt nach ihrer Objekt-ID. |
| Google Workspace   | `https://accounts.google.com`                        | Google liefert keine Gruppen: Admin-Gruppe leer lassen.                                         |
| Keycloak           | `https://<server>/realms/<realm>`                    | Für Gruppen einen Mapper „Group Membership“ mit dem Claim-Namen `groups` anlegen.               |
| Authentik          | `https://<server>/application/o/<anwendung>/`        | Gruppen kommen im Claim `groups`.                                                               |
| Authelia           | `https://<server>`                                   | Gruppen kommen im Claim `groups` mit dem Scope `groups`.                                        |

Jeder andere OpenID-Connect-Anbieter geht mit der Adresse, unter der sein Discovery-Dokument (`/.well-known/openid-configuration`) liegt. Die Einstellungen bieten diese Vorlagen mit je einer kurzen Anleitung an.

## In der App

Unter **Werkbank → Anmeldeschutz → Anmeldung über einen Anbieter** trägt jemand mit der gesamten Verwaltung nach einer frischen Anmeldung ein:

- **Adresse des Anbieters** (Issuer),
- **Client-ID**,
- **Client-Secret** – leer lassen bei öffentlichen Clients, die kein Secret haben; dann schützt PKCE allein den Austausch. Ist schon eines gespeichert, lässt ein leeres Feld es unverändert; **Secret löschen** entfernt es,
- **Text des Knopfes** auf der Anmeldeseite.

Schalte **Anmeldung über diesen Anbieter anbieten** ein, speichere und klicke auf **Verbindung prüfen**: Die App holt das Discovery-Dokument und die Schlüssel des Anbieters. Das Client-Secret liegt mit dem Schlüssel des Servers verschlüsselt.

- **Zuordnung:** über die E-Mail-Adresse – nur eine, die der Anbieter **bestätigt** hat (`email_verified`). Hat kein Konto sie, lehnt die App ab – außer **Für Personen ohne Konto eines anlegen** ist an; dann entsteht ein Konto so, wie es unter **Neue Konten** gewählt ist. Microsoft Entra ID bestätigt keine Adresse; mit seiner Vorlage dient der Anmeldename (UPN) als Adresse.
- **Gruppe, die verwalten darf** und **Feld mit den Gruppen** (meist `groups`): Ist eine Gruppe gesetzt, folgt die Rolle Admin bei jeder Anmeldung der Gruppe: Wer in der Gruppe ist, bekommt sie, wer nicht mehr dazugehört, verliert sie. Die letzte aktive Person mit Admin-Berechtigungen behält sie. Leer: Die Rolle Admin wird nur in der App vergeben.
- **Nur wer verwalten darf, meldet sich noch mit Passwort an:** Alle anderen melden sich nur noch über den Anbieter an. Admins behalten ihr Passwort als Notzugang, falls der Anbieter einmal nicht erreichbar ist.
- **Abmelden hier meldet auch beim Anbieter ab:** Wer sich über den Anbieter angemeldet hat, wird beim Abmelden auch dort abgemeldet (wenn der Anbieter das anbietet).
- **Zweiter Faktor:** Ein in der App eingerichteter zweiter Faktor wird auch nach dem Anbieter abgefragt, und eine Pflicht der App (Zwei-Faktor-Anmeldung oder Passkey) gilt für diese Anmeldungen ebenso. Verlangt schon der Anbieter einen zweiten Faktor, schreibe ihn in der App für dieselben Personen nicht zusätzlich vor.

Jede Anmeldung und Ablehnung steht im Protokoll (`signin.provider`), neue Konten und Rollenwechsel ebenso. Schlägt eine Anmeldung fehl, zeigt die Seite den Grund als festen Satz (z. B. „Der Anbieter für die Anmeldung ist gerade nicht erreichbar“ oder „Für dieses Konto beim Anbieter gibt es keinen Zugang“); die Einzelheiten, etwa die Meldung des Anbieters, stehen nur im Protokoll.

Gibt jemand, der sich nur über den Anbieter anmelden darf, das richtige Passwort ein, sagt die Anmeldeseite das („Dieses Konto meldet sich nur über den Anbieter für die Anmeldung an“) und bietet den Knopf an; ein falsches Passwort bekommt die übliche Antwort, die Seite verrät also nie, ob es ein Konto gibt.

## Für Entwickler

```ts
import { Oidc, oidcRoutes, pageRoutes, serverKeySecrets } from "@basis-app/server";

const oidc = new Oidc({
  settings: store.settings,
  short: store.short,
  secrets: serverKeySecrets(serverKey),
  accounts,
  findAccount: (email) => store.accounts.findByEmail(email),
  sessions,
  log,
});
const routes = chain(
  oidcRoutes(oidc, { site, authenticate, adminAreas, session, signOut }),
  pageRoutes({ site, flow, sessions, provider: oidc }),
);
```

Mit `provider` zeigen die Anmeldeseiten des Servers den Knopf (Verweis auf `/signin/provider`), lehnen das Passwort ab, wo **Nur wer verwalten darf, meldet sich noch mit Passwort an** eingeschaltet ist (`SignInFlow.withPassword` mit `passwordAllowed`), und `/signout` meldet auch beim Anbieter ab, wenn diese Einstellung an ist. Die Seiten senden `Referrer-Policy: same-origin`. Ohne `provider` verhalten sich die Seiten wie bisher.

## Was geprüft wird

Die App nutzt den Authorization Code Flow mit **PKCE** (S256), `state` und `nonce`; eine offene Anmeldung gilt 10 Minuten, nur einmal und nur in dem Browser, der sie begonnen hat. Das **ID-Token** prüft sie selbst: die Signatur mit den Schlüsseln des Anbieters (RS, PS, ES und EdDSA; nie `none` oder gemeinsame Geheimnisse), den Aussteller, die Anwendung (und `azp` bei mehreren), den Ablauf mit einer Minute Toleranz und die `nonce`. Discovery-Dokument und Schlüssel hält sie eine Stunde vor; ein unbekannter Schlüssel lässt sie die Schlüssel einmal neu holen (höchstens einmal je Minute).

!!! tip "Im eigenen Netz"
Läuft der Anbieter im Heimnetz (z. B. Keycloak auf dem NAS), geht auch `http://` – aber nur für Adressen im eigenen Netz: `localhost` und Namen ohne Punkt, private IP-Adressen (`10.x`, `172.16–31.x`, `192.168.x`, `127.x`, `::1`, `fc…`/`fd…`, `fe80…`) und Namen mit den Endungen `.local`, `.lan`, `.internal` oder `.home.arpa`. Alles andere braucht `https://`.

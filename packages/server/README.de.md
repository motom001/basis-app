# @basis-app/server

[English](README.de.md) · **Deutsch**

Konten, Anmeldung, Berechtigungen, Anschluss für KI-Assistenten und Sicherung, gemeinsam für alle Apps der Familie. Ohne Framework: Eine App behält ihren eigenen Server ([ADR 0001](../../docs/adr/0001-server-technology.de.md)).

## Was steckt drin?

- **Konten und Anmeldung:** Passwort, Passkeys, zweiter Faktor, Anmeldung über einen Anbieter, Einladungen und Rollen.
- **Berechtigungen und Protokoll:** wer was darf und wer was getan hat.
- **Zugang für Programme:** KI-Assistenten über MCP, API-Schlüssel und eine REST-API, mit Rückfrage, bevor sich etwas ändert.
- **Betrieb:** verschlüsselte Sicherung und Wiederherstellung, Wartungsmodus, Papierkorb, Fassungen, E-Mail, der erste Start mit Einrichtungscode.
- **Speicher:** eine einzige SQLite-Datei, ohne Datenbankserver.

## Wofür ist es?

Anmeldung, Verschlüsselung und Sicherung sind die Teile, in denen ein Fehler am meisten kostet. Hier sind sie einmal gebaut und getestet. Das Paket ist kein Framework: Jeder Teil nimmt einen Web-`Request` und gibt eine `Response` zurück, deine App behält also ihren eigenen Server.

## Wann brauchst du es?

- **Sobald sich Menschen bei deiner App anmelden** oder sie Daten hält, die eine Sicherung wert sind.
- **Sobald ein KI-Assistent oder ein Skript deine App nutzen soll.**
- **Nicht,** wenn alles im Browser läuft und sich niemand anmeldet.

Du kannst einzelne Teile nehmen, etwa die Sicherung ohne die Konten. Braucht deine App PostgreSQL, kommt [`@basis-app/postgres`](../postgres/README.de.md) dazu.

## Speicher

```ts
import { sqliteStore } from "@basis-app/server";

const store = sqliteStore({ path: "/data/accounts.db" });
```

`sqliteStore` hält alles in einer SQLite-Datei über `node:sqlite` (Node ab 22.13, nichts zu kompilieren) und führt beim Öffnen fehlende Migrationen aus. `memoryStore()` ist für Tests. Eine andere Datenbank passt hinter die Schnittstelle `Store`. Mit einer Sicherung öffnest du sie über `reopenableStore`, damit eine Wiederherstellung die Datei austauschen kann, während die App läuft ([Handbuch](../../docs/manual/backup.de.md#für-app-entwickler)).

## Fassungen der Einträge einer App

`Versions` merkt sich, wer wann was geändert hat, vergleicht zwei Fassungen und stellt eine wieder her, für jede Art von Eintrag, die die App anmeldet; `versionsRoutes` antwortet unter `/api/versions`. Wie man es benutzt: [Handbuch, „Fassungen eines Eintrags“](../../website/handbook/pages/versions.de.md).

## Zugelassene KI-Assistenten (OAuth 2.1 für MCP)

Mit `OAuthServer` lässt sich die Installation in einer App wie Claude allein über ihre Adresse als eigener Connector hinzufügen. `oauthRoutes(oauth)` beantwortet die Metadaten (RFC 9728, RFC 8414), die Registrierung (RFC 7591), `/oauth/authorize` mit PKCE, `/oauth/token` und `/oauth/revoke` als Funktion von Web-`Request` zu `Response`. Admins können auch eine App mit fester Client-ID und festem Geheimnis einrichten, die erlaubten Rücksprungadressen begrenzen und Client-ID-Metadatendokumente einschalten. Refresh-Tokens werden bei jeder Benutzung ersetzt; ein wiederverwendetes Token oder ein zweimal benutzter Code beendet die Zulassung. Verbinde `accounts.onAccessEnded((id) => oauth.endAccount(id))`, damit gesperrte oder gelöschte Konten ihre Zulassungen verlieren. Am MCP-Endpunkt liefert `oauth.authenticate(bearerOf(req))` das Konto, die geltenden Scopes und den Handelnden für das Protokoll; ohne sie antwortest du mit `unauthorized(oauth)`.

## MCP-Werkzeuge

`McpTools` hält die Werkzeuge der App (Name, Titel auf Englisch und Deutsch, Art, JSON-Schema der Eingabe, `run` und für ändernde Werkzeuge `preview`) und meldet sie bei `Rights` an; Werkzeuge kommen und gehen, während der Server läuft. `mcpRoutes({ oauth, rights, confirmations, log, tools, server })` bietet sie über MCP Streamable HTTP an: Aufgelistet werden nur die Werkzeuge, die Mensch und Assistent benutzen dürfen, die Eingabe wird geprüft, ändernde Werkzeuge gehen durch `Confirmations`, und jeder Aufruf wird protokolliert (Anleitung Abschnitt 5). Mit `Approvals` fragt die App den Menschen selbst, bevor ein KI-Assistent oder ein API-Schlüssel etwas ändert, auch mit Mitteilungen aufs Gerät (`WebPush`, Anleitung Abschnitt 7a).

## Einmal anmelden für alle Apps (eine App als Anbieter)

Mit `IdentityProvider` meldet eine Installation Menschen auch bei den anderen Apps im Haus an: Steht `OPENID_SCOPE` bei den OAuth-Scopes und ersetzt `ssoRoutes(idp, { oauth, oauthRoutes: oauthRoutes(oauth), authenticate })` das `oauthRoutes(oauth)`, spricht der Server auch OpenID Connect (Discovery, ES256-Schlüssel, ID-Tokens, `userinfo`), für fest eingerichtete Apps, die ein Admin als „App dieses Zuhauses“ markiert hat. Siehe [docs/manual/sso.md](../../docs/manual/sso.de.md).

## Anleitung

Wie du das Paket in eine App einbaust, mit `node:http` und Fastify: [Anleitung zum Server](../../docs/guides/server.de.md).

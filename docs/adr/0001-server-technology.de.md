# ADR 0001: Technik von @basis-app/server

[English](0001-server-technology.md) · **Deutsch**

- **Status:** vorgeschlagen
- **Datum:** 12.12.2026
- **Issue:** #12, Meilenstein „server: accounts and OAuth for MCP“

## Ausgangslage

`@basis-app/server` bringt Konten, Anmeldung mit zweitem Faktor, Anmeldeschutz, Notzugang, Sitzungen, einen OAuth-2.1-Autorisierungsserver für MCP-Konnektoren, Rechte je Person und Werkzeug mit Bestätigung und ein Protokoll in jede App der Familie. Die Apps unterscheiden sich:

- **DomusVox** liefert alles über einfaches `node:http` aus und hält seine Daten in versiegelten JSON-Dateien. Es hat schon ein eigenes OAuth für KI-Apps (`packages/hub/src/oauth.ts`).
- **Ablago** läuft auf Fastify mit PostgreSQL und hat die vollständigsten Konten (scrypt-Hashes, TOTP, Anmeldeschutz, Notfallblatt und RESCUE-Datei, API-Schlüssel).
- **laserlog** und **CustosHome** sind kleiner und fangen neu an.

Das Paket darf also weder Framework noch Datenbank der App festlegen (Persona Dana), muss ab Werk sicher sein (Sam, Lea) und der MCP-Autorisierungsspezifikation folgen, damit sich Claude und andere Clients allein über die Adresse verbinden (der KI-Assistent). Kosten bleiben bei null (Mo).

## Entscheidungen

### 0. Quelle: Ablagos Code, übernommen und angepasst

Thomas hat am 12.12.2026 entschieden: Ablagos Code für Konten und Anmeldung ist die Grundlage, weil er weiter und im Einsatz geprüft ist. Modul für Modul kommt er mit seinen Regeln, Grenzen und Tests nach `@basis-app/server`, ins Englische übertragen und durch die Entscheidungen unten von Fastify und PostgreSQL gelöst. Gespeicherte Daten bleiben verträglich, wo es zählt (Ablagos scrypt-Passwort-Hashes gelten weiter und werden neu gespeichert). Ablago selbst wird hier nur gelesen; sein eigener Koordinator stellt es auf das Paket um. Für OAuth, das Ablago nicht hat, ist der OAuth-Code von DomusVox die Quelle.

### 1. HTTP-Anbindung: Web-`Request` → `Response`, mit Adapter für `node:http`

Die Routen des Pakets sind eine Funktion `handle(request: Request): Promise<Response | undefined>` auf den Web-Fetch-Typen, die Node ≥ 22 eingebaut hat; `undefined` heißt „nicht meins“, dann macht die App mit ihren eigenen Routen weiter. Ein kleiner Adapter `toNodeHandler()` macht daraus `(req, res, next)` für `node:http`, Express-artige Server und Fastify (`reply.hijack()` in einer Sammelroute).

| Möglichkeit                            | Dafür                                                                                | Dagegen                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| **Web-`Request`/`Response`** (gewählt) | Standard, keine Abhängigkeit, passt in jedes Node-Framework und in Tests ohne Server | braucht einen Adapter für `node:http` (etwa 60 Zeilen) |
| Fastify-Plugin                         | Ablago nutzt Fastify                                                                 | DomusVox müsste seinen Server umbauen                  |
| Hono / ein anderer Router              | schönes Routing                                                                      | eine Framework-Entscheidung für jede App               |

Geschützte Routen der App nutzen `authenticate(request)` und `authorize(...)` direkt, ohne Router.

### 2. Speicherung: eine Schnittstelle `Store`; zuerst SQLite über `node:sqlite`

Alles, was das Paket speichert, läuft über eine Schnittstelle `Store` (Konten, Zugangsdaten, Sitzungen, Zähler des Anmeldeschutzes, OAuth-Clients, Codes und Tokens, Rechte, Bestätigungen, Protokoll). Zwei Umsetzungen kommen mit: im Arbeitsspeicher (Tests) und SQLite über das eingebaute `node:sqlite` (Node ≥ 22.13: kein nativer Build, eine Datei im Datenordner). Migrationen sind nummerierte SQL-Dateien. Jede Umsetzung läuft durch dieselben Tests. Ein PostgreSQL-Speicher für Ablago kann hinter derselben Schnittstelle folgen.

`better-sqlite3` wurde erwogen und verworfen: nativer Build je Plattform (NAS, ARM), während `node:sqlite` mit Node kommt.

**Braucht jede App eine Datenbank?** Keinen Datenbankserver. Das Paket braucht ein paar Dinge, die einfache Dateien schlecht können: eine eindeutige E-Mail-Adresse, „diesen Code nur einmal“ auch bei zwei gleichzeitigen Anfragen, Zähler der Fehlanmeldungen für alle Prozesse und ein Protokoll, das nur wächst. SQLite bietet das alles in einer Datei neben den übrigen Daten der App, ohne dass etwas zusätzlich laufen muss, und eine Sicherung ist eine Kopie dieser Datei (mit dem Serverschlüssel). Das trägt einen Haushalt oder ein kleines Büro mühelos. PostgreSQL lohnt nur, wo eine App es schon betreibt (Ablago) oder mehrere Server auf einer Datenbank laufen; dann nutzt die App einen PostgreSQL-Speicher hinter derselben Schnittstelle. Apps, die ihre Daten in Dateien halten (DomusVox), bleiben bei Dateien und bekommen für die Konten eine SQLite-Datei dazu.

| Speicher                         | Dafür                                                     | Dagegen                                                                                |
| -------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| **SQLite-Datei** (Standard)      | nichts zu betreiben, atomar, eine Datei zu sichern        | nur ein Rechner                                                                        |
| PostgreSQL (optionaler Speicher) | mehrere Prozesse und Rechner, das, was Ablago heute nutzt | ein zweiter Container zum Betreiben und Sichern                                        |
| JSON-Dateien                     | keine Abhängigkeit                                        | kein atomares „nur einmal“, keine gemeinsamen Zähler, jede App bräuchte eigene Sperren |

### 3. Passwörter: Argon2id

Argon2id mit OWASP-Werten (m = 19 MiB, t = 2, p = 1), im PHC-Format (`$argon2id$v=19$m=…,t=…,p=…$salz$hash`), damit die Werte später steigen können; schwächere Hashes werden nach der nächsten erfolgreichen Anmeldung neu gespeichert. Umsetzung: das in Node eingebaute `crypto.argon2` (ab 24.7), sonst `@node-rs/argon2` (fertig gebaute Binärdateien, rechnet außerhalb des Haupt-Threads) als optionale Abhängigkeit. Eine reine WASM-Fassung wurde verworfen, weil sie bei jeder Prüfung die Ereignisschleife blockiert. Wie in Ablago laufen je Prozess nur wenige Hash-Prüfungen gleichzeitig; ist die Warteschlange voll, kommt `503` mit `Retry-After`.

### 4. Zweiter Faktor: TOTP im Paket

RFC 6238 sind etwa 40 Zeilen auf `node:crypto` (HMAC-SHA1, 6 Ziffern, 30 s, ±1 Schritt, jeder Schritt nur einmal), geprüft gegen die Testwerte des RFC. Keine Abhängigkeit. Das Geheimnis wird mit dem Serverschlüssel per AES-256-GCM verschlüsselt; Wiederherstellungscodes nur als Hash. Den QR-Code zeichnet der Server als SVG, mit einem kleinen Kodierer ohne Abhängigkeiten oder, falls der zu groß wird, mit einem kleinen, gepflegten Paket; das entscheidet der Pull Request dazu. Passkeys (WebAuthn) sind ein späteres Issue.

### 5. Tokens: undurchsichtig, als Hash gespeichert, kein JWT

Sitzungs-Cookies, Autorisierungscodes, Access- und Refresh-Tokens, Bestätigungs-Tokens und Einmal-Links sind zufällige Zeichenketten (≥ 256 Bit) mit lesbarem Präfix (`bas_at_`, `bas_rt_` …). Gespeichert wird nur ihr SHA-256-Hash. Der MCP-Endpunkt läuft in derselben App wie der Autorisierungsserver und schlägt Tokens direkt nach; ein Widerruf wirkt sofort. JWTs wurden verworfen: Sie bräuchten Schlüsselwechsel und für den sofortigen Widerruf trotzdem ein Nachschlagen.

### 6. OAuth 2.1 nach der MCP-Spezifikation

Nach MCP-Autorisierung 2025-11-25 und 2026-07-28 und den Anforderungen von Claude an Konnektoren:

- Metadaten: RFC 9728 (`/.well-known/oauth-protected-resource[/<pfad>]`) und RFC 8414 (`/.well-known/oauth-authorization-server`); `401` mit `WWW-Authenticate: Bearer resource_metadata="…", scope="…"`, `403 insufficient_scope` bei fehlenden Rechten.
- Authorization Code nur mit PKCE `S256`, `resource` (RFC 8707) als Zielgruppe im Token, `iss` in der Antwort (RFC 9207).
- Client-Registrierung: Client ID Metadata Documents (von der Spezifikation 2026 bevorzugt), Dynamic Client Registration (RFC 7591, von Claude als Rückfall genutzt) und feste Client-ID mit Secret, angelegt von einem Admin. Callback-Adressen müssen erlaubt sein; voreingestellt sind `https://claude.ai/api/mcp/auth_callback` und Loopback auf beliebigem Port.
- Refresh-Tokens erneuern sich bei jeder Nutzung, eine Wiederverwendung beendet die Verbindung, Widerruf nach RFC 7009. Der Token-Endpunkt nimmt formularkodierte Anfragen.

Das Paket setzt MCP selbst nicht um. Die Demo-App nutzt das offizielle MCP-TypeScript-SDK und stellt `authenticate` und `authorize` davor.

### 7. Rechte, Bestätigung und Protokoll sind allgemein

Rechte sind Stufen je Werkzeug oder Aktion (`none`, `read`, `confirm`, `write`) je Rolle mit Abweichungen je Person, beschnitten auf das, was der Verbindung erlaubt wurde. Eine Funktion antwortet mit erlauben, bestätigen oder ablehnen, für MCP-Werkzeuge ebenso wie für Web-Routen. Eine Antwort `confirm` bringt einen Vorschauschritt und ein Einmal-Token, gebunden an Konto, Verbindung, Werkzeug und einen Hash der Argumente. Das Protokoll ist über die Schnittstelle nur erweiterbar, per Hash verkettet und für normale Konten nicht löschbar.

### 8. Seiten: HTML vom Server mit den Styles von `@basis-app/ui`

Anmeldung, zweiter Faktor, Zustimmung, Sitzungen, verbundene Apps und Kontenverwaltung sind HTML, das der Server aus kleinen Vorlagenfunktionen erzeugt, gestaltet mit `@basis-app/ui` (`tokens.css`, `parts.css`, `web.css`) und ohne Skript lauffähig. Sie müssen in einem einfachen Browserfenster funktionieren, das ein KI-Client öffnet, unabhängig vom Frontend der App und von React oder Preact. Texte sind Wörterbücher auf Englisch und Deutsch; die Sprache folgt dem Konto, dann `Accept-Language`. Später kann die Werkbank dieselben Daten über die JSON-Schnittstelle mit React-Bausteinen zeigen.

### 9. Notzugang nur lokal

Ein Befehl im Container (`basis-server rescue`) oder eine Datei `RESCUE` im Datenordner erzeugt einen Einmal-Link, der 15 Minuten gilt; kein Passwort landet auf der Platte, ohne diesen Link ist nichts über das Netz erreichbar. Wer in den Container schreiben kann, hat die Daten ohnehin, es entsteht also keine neue Tür (wie in Ablago).

### 10. Single Sign-on später, aber nicht verbaut

Konten haben feste, zufällige IDs, jede Installation hat eine Aussteller-Adresse (Issuer), und der Autorisierungsserver ist ein eigenes Modul. Zwei Wege bleiben offen, keiner davon in der ersten Stufe:

- **Anmeldung über einen OpenID-Connect-Anbieter** (#39), wie Ablago es heute kann: Alle Apps eines Hauses vertrauen demselben Anbieter (Authentik, Keycloak, Entra ID …), Konten werden über die E-Mail-Adresse zugeordnet, eine Admin-Gruppe kommt aus einem Claim, und die Passwort-Anmeldung kann für Admins als Notzugang bleiben. Das ist der günstigere Weg zu einer Anmeldung für mehrere Apps, weil es den Anbieter in vielen Haushalten schon gibt.
- **Eine App als Anbieter für die anderen**: Der Autorisierungsserver stellt den anderen Apps ID-Tokens aus (OpenID Connect).

Der Anmeldeschritt ist deshalb ein Modul mit mehreren Verfahren (jetzt Passwort und zweiter Faktor, später Anbieter), und der Kontenspeicher geht nicht davon aus, dass jedes Konto ein Passwort hat.

## Folgen

- Apps binden das Paket ein, ohne ihr Framework zu wechseln; DomusVox und Ablago ziehen Schritt für Schritt um (#31).
- Node ≥ 22.13 ist nötig (`node:sqlite`); Node 24 wird empfohlen (eingebautes Argon2).
- Eine optionale native Abhängigkeit (`@node-rs/argon2`) unter Node 22; keine unter Node 24.
- Das Paket trägt sicherheitskritischen Code selbst (TOTP, OAuth). Er bleibt klein, wird gegen die Testwerte der RFCs geprüft und in jedem Pull Request aus Sicht der Sicherheit begutachtet.

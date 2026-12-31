# ADR 0001: Technik von @basis-app/server

[English](0001-server-technology.md) · **Deutsch**

Anmeldung, Berechtigungen, der Anschluss für KI-Assistenten und das Protokoll sind einmal gebaut und passen in jede App, egal, auf welchem Server sie läuft.

![Browser, KI-Assistent und Skript erreichen deine App, sie reicht die Anfrage an das Paket weiter, das Paket hält seine Daten in einer SQLite-Datei](pictures/0001.de.svg)

## Zielbild

- **Eine App behält ihren eigenen Server.** Ablago läuft auf Fastify, DomusVox auf einfachem `node:http`; das Paket bestimmt weder Framework noch Oberfläche.
- **Sicher, ohne Fachmann zu sein.** Was man leicht falsch macht (Passwörter, Tokens, zweiter Faktor), ist hier gelöst, mit sicheren Vorgaben.
- **Ein KI-Assistent verbindet sich allein über die Adresse,** nach der offenen Spezifikation von MCP.
- **Nichts zusätzlich zu betreiben und nichts zu bezahlen.** Kein Datenbankserver, kein Dienst im Internet.

## Entscheidungen

### 1. HTTP-Anbindung: Web-`Request` → `Response`

Jede Route ist eine Funktion auf den Web-Typen, die Node mitbringt; `undefined` heißt „nicht meins“, dann macht die App mit ihren eigenen Routen weiter. `nodeListener` macht daraus einen Listener für `node:http`, Fastify und andere.

**Warum:** Es ist ein Standard, braucht keine Abhängigkeit und funktioniert in jedem Framework und in Tests ohne Server. Ein Fastify-Plugin hätte den anderen einen neuen Server aufgezwungen, ein Router wie Hono allen ein Framework.

### 2. Speicher: eine Schnittstelle `Store`, SQLite zuerst

Alles, was das Paket behält, geht durch `Store`. Zwei Umsetzungen kommen mit: im Arbeitsspeicher für Tests und eine SQLite-Datei über `node:sqlite`, das in Node steckt. Beide bestehen dieselben Tests.

**Warum überhaupt eine Datenbank:** Manches können einfache Dateien schlecht: eine E-Mail-Adresse nur einmal, „diesen Code nur einmal benutzen“, wenn zwei Anfragen zugleich kommen, Zähler für alle Prozesse, ein Protokoll, das nur wächst. **Warum SQLite:** Es kann das alles in einer Datei, ohne dass etwas zu betreiben ist, und trägt einen Haushalt oder ein kleines Büro mühelos.

| Speicher                   | Dafür                                              | Dagegen                                                                                          |
| -------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| **SQLite-Datei** (Vorgabe) | nichts zu betreiben, atomar, eine Datei zu sichern | nur ein Rechner                                                                                  |
| PostgreSQL                 | mehrere Rechner, Volltextsuche                     | ein zweiter Container zu betreiben und zu sichern; siehe [ADR 0007](0007-postgres-package.de.md) |
| JSON-Dateien               | keine Abhängigkeit                                 | kein atomares „nur einmal“, jede App müsste eigene Sperren bauen                                 |

`better-sqlite3` bleibt draußen: Es müsste für jede Plattform eigens übersetzt werden.

### 3. Passwörter: Argon2id

Mit den Werten, die OWASP empfiehlt (19 MiB, zwei Durchläufe, eine Spur). Jeder Hash trägt seine Werte bei sich, sie können also später steigen; ein schwächerer entsteht bei der nächsten Anmeldung neu. Es läuft `crypto.argon2` aus Node, wenn es da ist (ab 24.7), sonst `@node-rs/argon2`. Je Prozess laufen nur zwei gleichzeitig, und eine volle Schlange antwortet mit 503.

**Warum:** Argon2id macht das Raten auch mit Grafikkarten teuer. Die Grenze verhindert, dass viele Anmeldungen auf einmal den Speicher aufbrauchen. Eine Fassung in reinem WebAssembly bleibt draußen, weil sie bei jeder Prüfung den ganzen Server anhielte. Ablagos scrypt-Hashes werden angenommen, damit niemand ein neues Passwort braucht.

### 4. Zweiter Faktor im Paket

Codes aus einer Authenticator-App (RFC 6238) werden mit `node:crypto` berechnet, jeder gilt einmal; das Geheimnis ist verschlüsselt, Wiederherstellungscodes liegen nur als Hash da. Passkeys stehen daneben.

**Warum:** Die Rechnung hat rund 40 Zeilen und ist gegen die offiziellen Beispiele getestet. Eine Abhängigkeit wäre mehr Risiko als Hilfe.

### 5. Tokens: zufällig, als Hash gespeichert, kein JWT

Sitzungen, Codes, Zugangs- und Refresh-Tokens sind zufällige Zeichenketten mit lesbarem Anfang (`bas_at_` …). Gespeichert wird nur ihr SHA-256-Hash.

**Warum:** Der MCP-Endpunkt lebt in derselben App und kann ein Token nachschlagen. So wirkt es sofort, wenn ein Recht wegfällt. Ein JWT gilt, bis es abläuft, oder braucht doch dasselbe Nachschlagen. Und wer die Datenbank liest, hat noch kein Token.

### 6. OAuth 2.1 nach der MCP-Spezifikation

Auffinden (RFC 9728, RFC 8414), Code-Ablauf mit PKCE, Tokens an ihre Ressource gebunden (RFC 8707), Refresh-Tokens, die sich bei jeder Benutzung ändern. Ein Client registriert sich selbst, bringt ein Metadatendokument mit oder wird von einem Admin mit fester ID eingerichtet.

**Warum:** Claude und andere finden so alles über die Adresse. Ein zweimal benutztes Refresh-Token beendet die Zulassung, denn dann hat jemand eine Kopie.

### 7. Eine Prüfung für Berechtigungen, Bestätigung und Protokoll

Eine Funktion antwortet mit erlauben, bestätigen oder ablehnen, für KI-Assistenten, Skripte und Menschen gleichermaßen. Eine Änderung wird mit einer Vorschau bestätigt, gebunden an genau diesen Aufruf. Das Protokoll wächst nur, und jeder Eintrag trägt den Hash des vorigen.

**Warum:** Was an einer Stelle geprüft wird, kann an keiner anderen vergessen werden. Die Kette zeigt, wenn jemand einen Eintrag nachträglich geändert hat. Wie Berechtigungen gesetzt werden, steht in [ADR 0006](0006-one-table-of-rights.de.md).

### 8. Seiten ohne Skript

Anmeldung, zweiter Faktor und Zustimmung sind HTML vom Server, im Aussehen von `@basis-app/ui`. Nur Passkeys brauchen ein Skript.

**Warum:** Ein KI-Assistent öffnet diese Seiten in einem nackten Browserfenster. Dort müssen sie funktionieren, unabhängig von der Oberfläche der App.

### 9. Der Notfallzugang ist lokal

Wer in den Datenordner schreiben kann, legt dort eine Datei `RESCUE` ab und bekommt für 15 Minuten einen einmaligen Link.

**Warum:** Wer dort schreiben kann, hat die Daten ohnehin, es geht also keine neue Tür auf. Über das Netz ist nichts zu finden, und kein Passwort liegt auf der Platte.

### 10. Einmal anmelden für mehrere Apps

Zwei Wege, einer je Zuhause: Jede App vertraut demselben Anbieter (Authentik, Keycloak …), oder eine App ist der Anbieter für die anderen. Beide erklärt das Handbuch ([Einmal anmelden](../manual/sso.de.md)).

**Warum:** In vielen Haushalten gibt es schon einen Anbieter; die anderen sollen keinen betreiben müssen. Was jemand darf, entscheidet weiterhin jede App selbst.

## Was daraus folgt

- Eine App braucht Node 22.13 oder neuer; ab Node 24.7 ganz ohne übersetzte Zusatzpakete.
- Das Paket enthält Code, an dem die Sicherheit hängt. Es bleibt klein, ist gegen die offiziellen Beispiele getestet, und jede Änderung wird auf Sicherheit geprüft.

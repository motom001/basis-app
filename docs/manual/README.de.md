# Handbuch

[English](README.md) · **Deutsch**

Das Handbuch für die Menschen einer App (Personas Sam und Lea): was eine Funktion tut, wie man sie benutzt und was passiert, wenn etwas schiefgeht. Die meisten Seiten stammen aus dem Handbuch von Ablago, gekürzt auf das, was `@basis-app/server` kann; jede App verlinkt sie aus ihrem eigenen Handbuch und entscheidet, wo die Seiten in ihrer Werkbank erscheinen. Die meisten Seiten enden mit einem kurzen Teil **Für Entwickler** (oder **Für die App**).

## Anmelden und Konten

| Seite                                                        | Kurz gesagt                                                                                                                                                                                                                                     |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Passkeys](passkeys.de.md)                                   | Anmelden ohne Passwort per Fingerabdruck, Gesicht oder PIN, sicher gegen gefälschte Anmeldeseiten. Ein Passkey dient als eigener Weg, als zweiter Faktor und für eine frische Anmeldung; nur über HTTPS; Admins können ihn verlangen.           |
| [Anmeldung über einen Anbieter (OpenID Connect)](oidc.de.md) | Anmelden mit dem Konto von Entra ID, Google Workspace, Keycloak, Authentik oder Authelia: was beim Anbieter einzurichten ist, was in der App, und was die App prüft.                                                                            |
| [Einmal anmelden für mehrere Apps](sso.de.md)                | Einmaliges Anmelden für mehrere Apps der Familie in einem Zuhause: Entweder vertrauen alle Apps demselben Anbieter, oder eine App ist Anbieter für die anderen. Die Rechte entscheidet weiter jede App selbst.                                  |
| [Verwaltungsmodus](admin-mode.de.md)                         | Auch Admins arbeiten im Alltag ohne Verwaltungsrechte und wechseln bewusst in die Verwaltung: erneut anmelden, eine ruhige Zeile zählt herunter, nach 15 Minuten ohne Aktivität endet der Modus. Wer sonst gerade verwaltet, und das Protokoll. |
| [API-Schlüssel](api-keys.de.md)                              | Schlüssel für Scanner, Skripte und Hausautomatisierung, erzeugt unter **Mein Konto**: nur lesen, lesen und schreiben oder nur ein Werkzeug; nie Verwaltungsrechte; optionales Ablaufdatum; der erste Aufruf.                                    |
| [Systemkonten](service-accounts.de.md)                       | Jedes Paket mit Code und jedes selbst handelnde Programm arbeitet unter einem eigenen Konto, sichtbar im Protokoll, nie von Menschen nutzbar. Getrennt aufgeführt unter **Benutzer**, lässt sich anhalten.                                      |

## Daten und Sicherheit

| Seite                                                | Kurz gesagt                                                                                                                                                                                                                                              |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Sicherung und Wiederherstellen](backup.de.md)       | Die App sichert Datenbank und Dateien zum selben Zeitpunkt, verschlüsselt, während weitergearbeitet wird. Jetzt sichern, Zeitplan und Aufbewahrung, Speicherplatz, Hinweise, Probe-Wiederherstellung, Wiederherstellen.                                  |
| [Sicherung außer Haus](backup-offsite.de.md)         | Eine Kopie an einem anderen Ort gegen Feuer, Diebstahl oder einen Plattendefekt (3-2-1-Regel): wie es funktioniert, Zustand je Sicherung, Aufbewahrung, eine Sicherung zurückholen und Löschschutz gegen Erpressungstrojaner.                            |
| [Verschlüsselung und Notfallblatt](encryption.de.md) | Geheimnisse in der Datenbank sind mit einem Schlüssel aus einer eigenen Datei verschlüsselt. Die Zustände des Schlüssels, ihn wechseln, eine Sicherung mit anderem Schlüssel wiederherstellen, das Notfallblatt und mit seinem Code wieder hineinkommen. |
| [Papierkorb](recycle-bin.de.md)                      | Was jemand löscht, kommt in den Papierkorb und wird nach der Aufbewahrung endgültig gelöscht. Jede Person sieht das Eigene; Admins sehen alles unter **Werkbank → Papierkorb**.                                                                          |

## Die App betreiben

| Seite                                                   | Kurz gesagt                                                                                                                                                                                                |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [E-Mail und Adresse](mail.de.md)                        | Die öffentliche Adresse der Installation (für Links und als OAuth-Aussteller) und das Versenden von E-Mails: der einfache Weg, Hinweise je Anbieter, was tun, wenn der Versand scheitert.                  |
| [Protokoll und Log-Server](logging.de.md)               | Wie viel die App in ihr Protokoll schreibt, im Arbeitsspeicher oder auf dem Datenträger und wie lange, und es per Syslog an einen Log-Server senden.                                                       |
| [Wartungsmodus](maintenance.de.md)                      | Vor einem Update oder einer Wiederherstellung: Wartung mit Text und Beginn ankündigen (Stufe 1), dann werden alle anderen abgemeldet (Stufe 2). Sofort sperren, das Signal an andere Systeme, Ausschalten. |
| [Wenn die App nicht starten kann](start-problems.de.md) | Die Seite unter der Adresse der App sagt, was den Start verhindert: Datenordner nicht beschreibbar, kein Recht, root abzugeben, Speicher voll, Datenbank nicht erreichbar; mit den Schritten, die helfen.  |
| [Rundgänge und Tipps](tours-and-tips.de.md)             | Rundgänge zeigen Schritt für Schritt, wo was ist; Tipps sagen in einem Satz, was du noch tun kannst, einer davon ist der Tipp des Tages. **Entdecken** listet alle; Admins pflegen sie in der Werkbank.    |

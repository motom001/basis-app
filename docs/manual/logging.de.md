# Protokoll und Log-Server

[English](logging.md) · **Deutsch**

Das Protokoll sagt, was die App getan hat, Schritt für Schritt: Start und Ende, Anmeldungen, Änderungen, Pakete, Sicherungen, Warnungen und Fehler. Du brauchst es, wenn etwas nicht geklappt hat und du wissen willst, was davor war. Du liest es in der Werkbank unter **Wartung → Protokoll**; wie es aufgehoben wird, wählst du unter **Einstellungen → Protokollierung**.

![Protokollierung in der Werkbank](../screenshots/workbench/logging-de.png)

## Wie viel geschrieben wird

- **Alles, was passiert** ist voreingestellt und die beste Wahl: Nach einer Störung siehst du auch den normalen Ablauf davor.
- **Nur Warnungen und Fehler** oder **nur Fehler** machen das Protokoll ruhig, aber es sagt dann nicht mehr, wie es zu einer Störung kam.
- **Du suchst einen Fehler?** Schalte im Protokoll den Debug-Modus ein. Die App schreibt dann 24 Stunden lang auch die einzelnen Schritte mit, etwa jede gelesene Seite, und hört von selbst damit auf.

Passwörter, Token und Schlüssel stehen nie im Protokoll.

Die Seite zeigt die Zeilen in deiner Sprache, und die Suche findet sie so. Die Ausgabe des Containers, der Log-Server und „Eintrag kopieren“ nehmen immer die englische Zeile; so helfen dieselben Wörter allen, die einen Fehler suchen.

## Im Arbeitsspeicher oder auf dem Datenträger

- **Nur im Arbeitsspeicher (RAM):** die neuesten Einträge, höchstens 10.000. Nach einem Neustart sind sie weg. In den Datenordner der App wird nichts geschrieben; das schont Speicherkarten und lässt Festplatten schlafen.
- **Auf dem Datenträger:** Das Protokoll bleibt nach einem Neustart erhalten, im Ordner `log` bei den Daten der App. Du wählst, wie lange es bleibt und wie viel Platz es braucht; ist eines davon erreicht, gehen die ältesten Einträge. Wählst du wieder Arbeitsspeicher, werden diese Dateien gelöscht.

**Aufheben für** gilt für beides. Die Einträge nennen Benutzerkonten und was sie getan haben; heb sie also nur so lange auf, wie du sie brauchst.

In einem Container schreibt die App jeden Eintrag auch in ihre Ausgabe, die Docker auf seine Weise aufhebt. `docker logs` zeigt sie, und ihre Grenzen stellst du in Docker ein, nicht hier.

## An einen Log-Server senden

Ein Log-Server sammelt die Protokolle vieler Geräte und Apps an einer Stelle. Viele NAS-Systeme bringen einen mit; die App spricht den Standard **Syslog (RFC 5424)**.

1. Schalte auf dem Log-Server den Empfang ein und notiere Adresse, Port und Weg.
2. Trage unter **Log-Server** dasselbe ein. Üblich sind Port 514 für UDP und TCP und 6514 für TLS.
3. **Testzeile senden** und auf dem Log-Server nach „Test line of the log“ suchen.
4. **Speichern.**

| Weg | Gut für                                                                                               |
| --- | ----------------------------------------------------------------------------------------------------- |
| UDP | Der einfachste, im eigenen Netz. Geht eine Zeile verloren, merkt es niemand.                          |
| TCP | Im eigenen Netz, wenn keine Zeile verloren gehen soll.                                                |
| TLS | Überall sonst: verschlüsselt. Der Log-Server braucht ein Zertifikat, dem das System der App vertraut. |

Ist der Log-Server nicht erreichbar, läuft die App weiter und versucht es immer wieder. Bis zu 1000 Einträge warten auf ihn; danach werden die ältesten nicht mehr gesendet, und die Seite sagt, wie viele.

## Für Entwickler

Was eine App dafür verbindet, steht in der [README der Werkbank](../../packages/workbench/README.de.md#protokoll), und was ins Protokoll gehört, in der [Anleitung](../guides/build-an-app.de.md#was-ins-protokoll-gehört).

# Sicherung außer Haus

[English](backup-offsite.md) · **Deutsch**

Aus dem Handbuch von Ablago (`sicherung-ausser-haus.md`), gekürzt auf das, was `@basis-app/server` kann. Wo die Einstellungen erscheinen (Werkbank → Sicherung → Außer Haus), entscheidet die App.

Eine Sicherung im eigenen Sicherungsordner schützt vor versehentlichem Löschen und vor einem kaputten Update. Gegen **Brand, Diebstahl oder einen Plattenausfall** hilft nur eine Kopie an einem anderen Ort. Halte dich an die **3-2-1-Regel**:

- **3** Kopien deiner Daten (die Daten selbst und zwei Sicherungen),
- auf **2** verschiedenen Medien (zum Beispiel das Gerät und ein NAS),
- **1** davon außer Haus (ein Cloud-Ordner, ein NAS bei Freunden oder im Büro).

Die App bringt jede Sicherung auf Wunsch **selbst** außer Haus, über **WebDAV** – das bieten Nextcloud, viele NAS und viele Hoster.

## So läuft es ab

1. **Zuerst lokal:** Die App sichert wie immer in den Sicherungsordner – schnell und unabhängig vom Netz. Ein langsames oder fehlendes Netz verhindert keine Sicherung.
2. **Danach im Hintergrund:** Die **verschlüsselte** Sicherungsdatei geht zum Ziel, daneben eine **schlanke Metadaten-Datei** (`.json`): Dateiname, Größe, Prüfsumme (SHA-256), Zeitpunkt, Art und Fingerabdruck des Schlüssels – ohne Namen, Versionen, Zähler oder wer sie gestartet hat.
3. **Prüfen:** Die App fragt das Ziel nach der Größe der Kopie. Mit **Prüfen: Prüfsumme** liest sie die ganze Kopie zurück und vergleicht ihre SHA-256 – sicherer, aber doppelter Datenverkehr.
4. **Wiederholungen:** Scheitert eine Kopie, versucht es die App nach 1, 5 und 30 Minuten, 2 und 6 Stunden erneut. Die lokale Sicherung bleibt davon unberührt.

Der Schlüssel geht **nie** zum Ziel. Wer nur die Kopie hat, kann sie weder lesen noch unbemerkt verändern (AES-256-GCM).

## Stand je Sicherung

| Stand          | Bedeutung                                                                                                         |
| -------------- | ----------------------------------------------------------------------------------------------------------------- |
| unterwegs      | Die Kopie wartet oder läuft, oder sie ist einmal gescheitert und der nächste Versuch ist geplant (mit Grund).     |
| kopiert        | Am Ziel angekommen; Größe bestätigt, oder Prüfsumme bestätigt, wenn die Kopie zurückgelesen wurde.                |
| fehlgeschlagen | Alle Versuche gescheitert, oder eine Wiederholung hilft nicht (Anmeldung abgelehnt, Prüfsumme falsch). Mit Grund. |

**Erneut kopieren** startet eine gescheiterte Kopie neu.

## Hinweise

Alle Admins bekommen **eine E-Mail je Vorfall**, wenn

- eine Kopie **endgültig fehlgeschlagen** ist oder
- eine neuere Sicherung seit mehr als **2 Tagen** auf ihre Kopie wartet.

Die E-Mail nennt nur das Ziel, nie Benutzer oder Passwort. Ein einzelner Fehlversuch, den die nächste Wiederholung behebt, steht nur in der Werkbank.

## Aufbewahrung

**Lokal wird nichts gelöscht, weil die Kopie angekommen ist.** Lokal heißt schnelle Wiederherstellung, außer Haus heißt Schutz bei Verlust des Geräts. Ist der Platz knapp, wähle im Zeitplan der Sicherung **Lokal nur die neueste behalten**: Das geht nur, solange die letzte Kopie erfolgreich war, seitdem keine gescheitert ist und keine länger als 2 Tage wartet. Eine Sicherung, deren Kopie noch unterwegs ist, bleibt lokal stehen, bis sie angekommen ist (höchstens 2 Tage).

Am Ziel löscht die App von sich aus **nichts**. **Alte Sicherungen am Ziel löschen** wendet dort dieselbe Regel wie lokal an (standardmäßig 7 tägliche, 4 wöchentliche, 3 monatliche), für automatische Sicherungen; von Hand gemachte bleiben. Dann braucht der Zugang aber die Berechtigung zu löschen – und wer die App übernimmt, könnte die Kopien ebenfalls löschen (siehe unten).

## Sicherungen am Ziel und zurückholen

**Sicherungen am Ziel** listet, was das Ziel führt, mit Vermerk, wenn sie auch im lokalen Sicherungsordner liegt. **Zurückholen** kopiert eine Sicherung in den Sicherungsordner: Die App prüft **Größe und Prüfsumme** gegen die Metadaten am Ziel und legt sie erst dann ab. Danach gehen **Prüfen**, **Herunterladen** und **Wiederherstellen** wie bei jeder lokalen Sicherung (siehe [Sicherung und Wiederherstellung](backup.de.md)). Fehlt am Ziel die `.json`, lehnt die App ab: Lade die Datei dann von Hand vom Ziel herunter.

Platz brauchst du im Sicherungsordner so viel, wie die Sicherung groß ist.

## Einrichten

1. Trage die **Adresse** des WebDAV-Ordners ein (bei Nextcloud `https://cloud.example.org/remote.php/dav/files/sam/`), einen **Ordner** darunter (wird angelegt, falls er fehlt, z. B. `backups/app`), **Benutzer** und **Passwort**, und speichere. Ändern oder Entfernen des Ziels braucht eine **frische Anmeldung**.
2. Die Adresse muss mit `https://` beginnen. `http://` geht nur für ein Gerät im Heimnetz (private Adressen, `.local`, `.lan`, Namen ohne Punkt). Benutzer und Passwort gehören in ihre eigenen Felder, nie in die Adresse. Weiterleitungen werden nicht befolgt.
3. Das Passwort speichert die App **verschlüsselt** mit dem Schlüssel der App und zeigt es nicht mehr an. Lass das Feld leer, um es zu behalten.
4. **Verbindung testen** meldet sich mit den gespeicherten Angaben an, legt bei Bedarf den Ordner an und schreibt und löscht eine kleine Testdatei.
5. **Jetzt sichern** und zusehen, wie die Kopie ankommt.

## Löschschutz gegen Erpressersoftware

Übernimmt jemand die App, kennt er auch die gespeicherten Zugangsdaten des Ziels. Damit er die Kopien **nicht löschen oder überschreiben** kann, gib der App so wenig Berechtigungen wie möglich:

- Nimm einen **eigenen Benutzer** nur für die Sicherungen, mit Zugriff nur auf diesen Ordner.
- Schalte am Ziel **Versionierung oder Schnappschüsse** ein, die dieser Benutzer nicht löschen kann (Schnappschüsse des NAS, Snapshots beim Hoster).
- Lass **Alte Sicherungen am Ziel löschen** aus und stelle die Aufbewahrung am Ziel selbst ein (Aufräum-Regel des NAS), oder räume ab und zu von Hand auf.

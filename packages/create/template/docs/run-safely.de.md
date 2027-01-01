# {{name}} sicher betreiben

[English](run-safely.md) · **Deutsch**

Für den Admin. Diese Seite sagt, was {{name}} darf und was mit den Daten geschieht, damit du entscheiden kannst, wie du sie schützt. _Kursive_ Zeilen sind noch auszufüllen.

## Was {{name}} darf

_Was die App liest, ändert und löscht, und in welchen anderen Systemen. Eine Zeile je Werkzeug oder Paket, mit den Rechten, die es braucht._

## Welche Daten darin liegen

Konten, Einstellungen, Inhalte und gemeldete Fehler (mit ihren Bildern) liegen im Datenordner (`{{prefix}}_DATA_DIR`), zusammen mit dem Serverschlüssel. Wer diesen Ordner hat, hat alles.

_Welche Daten Menschen eingeben und was davon vertraulich ist._

Das Protokoll nennt Benutzerkonten und was sie getan haben. Es bleibt im Arbeitsspeicher, außer du wählst in der Werkbank unter **Einstellungen → Protokollierung** den Datenträger; dann liegt es im Ordner `log` des Datenordners. Ist dort ein Log-Server eingetragen, geht jeder Eintrag auch an diesen Rechner: über UDP und TCP unverschlüsselt, über TLS verschlüsselt.

## Wie sie verarbeitet werden und wohin sie gehen

_Was mit den Daten geschieht und wer sie bekommt: Dienste im Internet, KI-Assistenten, E-Mail. Verlässt nichts die App, steht das hier._

## Worum du dich kümmern kannst

- **Erster Start.** Solange niemand {{name}} eingerichtet hat, wird Admin, wer die App zuerst öffnet. Richte sie direkt nach dem Start ein, bevor du sie ins Internet öffnest. War jemand schneller, halte sie an, lösche den Datenordner und starte sie neu: Es liegt noch nichts darin.
- **Zugriff von außen.** {{name}} kann nicht sicher feststellen, ob jemand aus deinem eigenen Netz kommt. Behandle deshalb jeden Zugang als öffentlich. Ein Reverse Proxy mit HTTPS oder ein VPN schützt den Weg zur App; eine Portfreigabe im Router direkt auf die App überträgt Passwörter unverschlüsselt.
- **Anmeldung.** Ein zweiter Faktor oder ein Passkey schützt ein Konto auch dann, wenn andere das Passwort kennen.
- **Datensicherung.** Sichere den ganzen Datenordner und bewahre eine Kopie an einem separaten Ort auf. Probiere einmal aus, ob du sie zurückspielen kannst. Auch die Kopie enthält den Serverschlüssel, bewahre sie also so sorgfältig auf wie die App selbst.
- **Updates.** Sicherheitskorrekturen gibt es nur in der neuesten Version.

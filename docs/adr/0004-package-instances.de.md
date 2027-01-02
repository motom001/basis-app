# ADR 0004: Ein Paket, mehrere Verbindungen

[English](0004-package-instances.md) · **Deutsch**

Ein Paket wird einmal installiert und verbindet sich mit so vielen Geräten oder Diensten, wie jemand hat. Jedes hat eigenen Namen, eigene Einstellungen und eigene Berechtigungen. In der Oberfläche heißt so eine Instanz **Verbindung**, im Code `instance`.

![Ein KI-Assistent ruft wallbox.status mit instance garage auf; das Paket erreicht die Wallbox in der Garage mit eigener Adresse und eigenem Geheimnis](pictures/0004.de.svg)

![Die Verbindungen eines Wallbox-Pakets in der Werkbank](../screenshots/workbench/instances-de.png)

## Zielbild

- **Zwei Wallboxen, drei Drucker, ein Fernseher in jedem Zimmer:** einmal installieren, oft verbinden.
- **Sagen, welches gemeint ist.** Ein KI-Assistent kann von „der Wallbox in der Garage“ sprechen, und eine Berechtigung kann nur für diese gelten.
- **Getrennt halten, was getrennt gehört.** Das Passwort eines Geräts erreicht nie ein anderes.

## Entscheidungen

### 1. Das Paket sagt, ob es mehr als eine kann

`code.instances` im Manifest ist `one`, `many` oder `user`. Eine Verbindung hat einen freien Namen („Garage“) und einen Kurznamen (`garage`), der sich nie ändert. Höchstens 50 je Paket.

**Warum:** Manches gibt es nur einmal, etwa das Docker eines Rechners. Der feste Kurzname sorgt dafür, dass Berechtigungen und Protokoll weiter stimmen, wenn jemand die Verbindung umbenennt.

### 2. Einstellungen gehören zur Verbindung

Adresse, Zugangsdaten und bestätigte Zertifikate liegen je Verbindung, Geheimnisse versiegelt. Ein Aufruf erreicht nur die Adressen seiner eigenen Verbindung.

**Warum:** Nummerierte Felder wie `address_2` enden irgendwann und mischen Geräte in einem Formular. Getrennt bleibt ein Fehler an einem Gerät bei diesem Gerät.

### 3. Das Paket erfährt bei jedem Aufruf, welche Verbindung gemeint ist

Der Aufruf bringt die Einstellungen der Verbindung, ihren Kurznamen und ihren Namen mit.

**Warum:** Ein Paket braucht keine eigene Liste von Geräten, und eines, das nichts von Verbindungen weiß, funktioniert unverändert.

### 4. Ein Werkzeug, mit einem Parameter für die Verbindung

Ein KI-Assistent sieht `wallbox.status` einmal, mit der Eingabe `instance`, deren Auswahl die Verbindungen sind, die er benutzen darf. Gibt es nur eine, darf er die Eingabe weglassen.

**Warum:** Ein Werkzeug je Gerät ergäbe bei zwanzig Werkzeugen und fünf Geräten hundert Einträge. Das füllt das Gedächtnis des Assistenten, und jedes neue Gerät würde die Liste für alle ändern.

### 5. In Berechtigungen und Protokoll ist die Verbindung ein Teil des Pfads

`wallbox.@garage.status` ist ein Werkzeug einer Verbindung, `wallbox.@garage` die ganze Verbindung, `wallbox` alle. Eine Verbindung, die jemand nicht benutzen darf, steht nicht zur Auswahl.

**Warum:** Die Tabelle der Berechtigungen ([ADR 0006](0006-one-table-of-rights.de.md)) braucht dann nichts Zusätzliches: Was an einer Zeile steht, gilt für alles darunter.

### 6. Alle Verbindungen an einem Ort

Der Bereich **Verbindungen** der Werkbank listet sie über alle Pakete hinweg: zuerst, was etwas braucht, mit dem Grund, dann, was läuft, dann, was deaktiviert ist.

- **Ein Zeichen sagt, wie es steht:** läuft, offen, Fehler, deaktiviert. Es ergibt sich aus den Einstellungen und dem letzten Aufruf.
- **Verbindung testen** ruft ein Werkzeug auf, das nur liest.
- **Testen** ruft ein beliebiges Werkzeug der Verbindung auf ihrer Seite auf und zeigt, was zurückkommt; eine Änderung zeigt zuerst ihre Vorschau.
- **Der Schalter „Aktiv“** legt eine Verbindung beiseite: Nichts erreicht das Gerät, aber Einstellungen, Berechtigungen und Verlauf bleiben.
- **Da steht nichts, was niemand angelegt hat.** Ein Paket, das Einstellungen braucht, hat keine Verbindung, bis jemand eine hinzufügt, und auch die letzte lässt sich entfernen. Ein Paket, das ohne Einstellungen arbeitet, hat seine eine Verbindung von Anfang an.

**Warum:** Wer einen Fehler sucht, fragt „Was funktioniert nicht?“ und nicht „Welches Paket war das?“. Eine Verbindung, die niemand angelegt hat, mit dem Zeichen „läuft“, wäre gelogen.

### 7. Gefundenes ist ein Vorschlag

Findet die App ein Gerät im Netz, bietet sie an, es hinzuzufügen, mit ausgefülltem Formular. Gespeichert wird nichts, bis ein Mensch es tut.

**Warum:** Ein Gerät im Netz kann einem Gast gehören. Womit sich die App verbindet, entscheidet ein Mensch.

### 8. Jeder Teil macht seinen Anteil

`@basis-app/packages` hält die Verbindungen und gibt sie dem Aufruf mit, `@basis-app/server` prüft den Pfad, `@basis-app/workbench` zeigt sie. Keines weiß, was eine Wallbox ist.

**Warum:** Dasselbe dient mehreren Postfächern in Ablago und mehreren Geräten in CustosHome.

### 9. Verbindungen, die einer Person gehören

Mit `code.instances: "user"` verbindet jede Person ihren eigenen Dienst, etwa einen Kalender.

- **Nur diese Person** sieht und ändert sie. Der Admin sieht, wer seit wann verbunden ist, aber keine Adresse. In Berechtigungen und Protokoll steht ein Hash statt des Namens.
- **Die Adresse muss öffentlich sein** und HTTPS nutzen. Das prüft die App bei jedem Verbinden, nicht nur beim Speichern. Weiterleitungen gehen nur innerhalb derselben Domain. Der Admin kann einzelne Hosts im Heimnetz erlauben.
- **Aufrufe werden gebündelt:** frühestens zwei Minuten nach der letzten Änderung, höchstens alle zehn Minuten.
- KI-Assistenten bekommen die Werkzeuge solcher Pakete nicht.

**Warum:** Sonst könnte sich jeder mit einem Konto über die App im Heimnetz umsehen. Die Prüfung bei jedem Verbinden hilft gegen einen Namen, der später auf eine andere Adresse zeigt. Das Bündeln schützt den Dienst vor vielen Aufrufen hintereinander.

## Was daraus folgt

- Pakete müssen sich nicht ändern; wer etwas davon haben will, sagt `many` und lässt nummerierte Felder weg.
- Die Liste der Werkzeuge bleibt kurz, egal, wie viele Geräte es gibt.
- Einstellungen, die für alle Verbindungen eines Pakets gelten, gibt es nicht. Wer überall denselben Abstand braucht, trägt ihn bei jeder ein.

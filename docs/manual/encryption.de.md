# Verschlüsselung und Notfallblatt

[English](encryption.md) · **Deutsch**

Passwörter und andere Geheimnisse, die die App speichert – das Passwort des Mailservers, die Geheimnisse der Zwei-Faktor-Anmeldung, geheime Felder in Paket-Einstellungen – liegen verschlüsselt in der Datenbank. Den Schlüssel dazu hält die App in einer **eigenen Datei**, nie in der Datenbank. Eine gestohlene Datenbank oder Sicherung allein verrät also keine Geheimnisse. Das kommt aus Ablago; `@basis-app/server` enthält Logik und Routen, die App zeigt die Seite **Werkbank → Verschlüsselung**.

## Die Schlüsseldatei

Der Schlüssel liegt in einem eigenen **Geheimnis-Ordner**, am besten einem eigenen Volume, z. B. in der Compose-Datei:

```yaml
- /volume1/docker/app/secrets:/secrets
```

Beim allerersten Start legt die App den Schlüssel dort an (`server.key`, nur für die App lesbar). Eine App kann das stattdessen der Werkbank überlassen: **Werkbank → Verschlüsselung → Schlüssel erzeugen** – ein Neustart ist nicht nötig. Danach zeigt die Seite den Zustand **vorhanden** und den **Fingerabdruck** des Schlüssels (z. B. `5E27-9473-05C5-D6A0`). In der Datenbank steht nur dieser Fingerabdruck – damit erkennt die App, ob der Schlüssel fehlt oder ein anderer ist.

Die Seite warnt, wenn der Geheimnis-Ordner auf demselben Volume liegt wie die Daten: Dann steckt der Schlüssel in jeder Kopie der Daten mit drin, und im Container geht er beim nächsten Update womöglich verloren.

!!! warning "Schlüssel getrennt sichern"
Bewahre das Notfallblatt (unten) oder eine Kopie der Schlüsseldatei an einem sicheren Ort auf, getrennt von den Sicherungen. Ohne den Schlüssel sind die Geheimnisse in einer Sicherung nicht lesbar.

## Was verschlüsselt ist

Der Abschnitt **Was verschlüsselt ist** zählt jede Art verschlüsselter Werte – auch mit 0. Die App und ihre Pakete melden ihre Arten an, zum Beispiel:

| Art                                           | Wo du ihn neu eingibst                                      |
| --------------------------------------------- | ----------------------------------------------------------- |
| **E-Mail-Versand** (Passwort des Mailservers) | Werkbank → E-Mail und Adresse                               |
| **Zwei-Faktor-Anmeldung**                     | unter Benutzer zurücksetzen; die Person richtet sie neu ein |
| **Paket-Einstellungen (Geheimnisse)**         | in den Einstellungen des Pakets                             |

Werte, die sich mit dem vorhandenen Schlüssel nicht lesen lassen, und Werte, die unverschlüsselt gespeichert sind, stehen darunter unter _Nicht lesbare oder unverschlüsselte Werte_ – mit dem Ort, an dem du sie neu eingibst. Sicherungen verschlüsselt die App mit einem Schlüssel, der daraus abgeleitet ist; ein **Prüfwort** zeigt nach einer Wiederherstellung, ob der richtige Schlüssel da ist.

## Zustände

| Zustand         | Bedeutung                                                                                      | Was tun                                                                                                                                |
| --------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **fehlt**       | Es gab noch nie einen Schlüssel.                                                               | Schlüssel erzeugen.                                                                                                                    |
| **vorhanden**   | Alles in Ordnung.                                                                              | –                                                                                                                                      |
| **verloren**    | Es gab einen Schlüssel, aber die Datei fehlt.                                                  | Datei aus deiner Kopie zurücklegen und neu starten. Ist sie verloren, einen neuen Schlüssel erzeugen und die Geheimnisse neu eingeben. |
| **passt nicht** | Im Geheimnis-Ordner liegt ein anderer Schlüssel als der, mit dem die Werte verschlüsselt sind. | Die richtige Datei ablegen und neu starten – oder die falsche entfernen, neu starten und einen neuen Schlüssel erzeugen.               |

## Schlüssel wechseln

Wenn der Schlüssel bekannt geworden sein könnte – etwa weil ein ausgedrucktes Notfallblatt verloren ging – **Werkbank → Verschlüsselung → Schlüssel wechseln**:

1. Die App erzeugt einen neuen Schlüssel neben dem alten,
2. verschlüsselt jeden angemeldeten Wert neu (unverschlüsselt gespeicherte Werte werden dabei verschlüsselt),
3. setzt das Prüfwort neu und
4. ersetzt die Schlüsseldatei. Der alte Schlüssel wird nicht aufbewahrt.

Bricht der Wechsel mittendrin ab (Stromausfall), geht nichts verloren: Jeder Wert ist mit dem alten oder dem neuen Schlüssel lesbar, und der nächste Start oder ein weiteres **Schlüssel wechseln** schließt ihn ab. Werte, die schon vorher nicht lesbar waren, bleiben, wie sie sind; die App sagt, wie viele. Danach ein **neues Notfallblatt** herunterladen und eine neue Sicherung anlegen – ältere Sicherungen brauchen weiter das alte Blatt.

## Eine Sicherung mit einem anderen Schlüssel wiederherstellen

Eine Sicherung, die mit einem anderen Schlüssel gemacht wurde – vor einem Schlüsselwechsel oder auf einem anderen Gerät –, wird mit dem Schlüssel von ihrem Notfallblatt wiederhergestellt. Die Wiederherstellung prüft diesen Schlüssel am Fingerabdruck und am Prüfwort der Sicherung, bevor sie etwas anfasst, und danach **schlüsselt** sie entweder jeden Wert auf den vorhandenen Schlüssel **um** (Vorgabe, wenn dessen Notfallblatt heruntergeladen wurde: Schlüsseldatei und Blatt bleiben gültig) oder **übernimmt den Schlüssel vom Blatt** (auf einem neuen Gerät oder auf Wunsch; die bisherige Schlüsseldatei bleibt als `server.key.before-restore-<Zeit>` liegen). Die Übersicht zeigt danach, ob alle Werte lesbar sind. Einzelheiten: [Sicherung und Wiederherstellung](backup.de.md#mit-einem-anderen-schlüssel-als-dem-vorhandenen).

## Notfallblatt

Schlüssel anlegen, Notfallblatt herunterladen, Schlüssel wechseln und den Notfallcode aus dem Internet erlauben verlangen eine frische Anmeldung: Ist deine älter, bittet die App dich zuerst, sie zu bestätigen.

**Notfallblatt herunterladen** erzeugt ein PDF mit einer Seite A4 in **deiner Sprache** mit:

1. dem **Schlüssel** in Vierergruppen zum Abtippen, mit einer Zeile zu leicht verwechselbaren Zeichen (`0` und `O`, `l`, `I` und `1`, `-` und `_`),
2. seinem **Fingerabdruck**,
3. der **Adresse** der App,
4. **Ausgesperrt?** – dem **Notfallcode**: 28 Zeichen in Vierergruppen und die Adresse mit `/emergency`.
5. **Wen fragen?** – den [Vertrauenspersonen](#vertrauenspersonen), wenn es welche gibt.

**Jedes Blatt hat einen neuen Notfallcode.** Gespeichert ist nur sein Hash; der Code eines früheren Blatts gilt sofort nicht mehr. Bewahre also immer das zuletzt heruntergeladene Blatt auf. Die Seite zeigt, wann und von wem es zuletzt heruntergeladen wurde. Bis ein Blatt zum aktuellen Schlüssel heruntergeladen ist – oder nachdem sein Code benutzt wurde – steht ein Hinweis in der Übersicht, und die automatische Sicherung lässt sich nicht einschalten.

**Aufbewahren:** ausgedruckt an einem sicheren Ort oder als PDF in einem Passwortsafe – getrennt vom Gerät und nicht neben den Sicherungen. Wer das Blatt hat, kann die Sicherungen lesen.

## Vertrauenspersonen

Menschen, denen du vertraust, etwa jemand aus der Familie, sollten wissen, dass es die App gibt und wen sie fragen können, wenn du nicht erreichbar bist. Trag sie als **Vertrauenspersonen** ein (höchstens 10): Sie stehen auf dem Notfallblatt unter **Wen fragen?** mit Name, E-Mail-Adresse und einer freiwilligen Notiz. Sie bekommen **kein Konto, kein Recht und keinen Link**.

![Vertrauenspersonen in der Werkbank](../screenshots/workbench/trusted-people-de.png)

![Das Notfallblatt mit „Wen fragen?“](../screenshots/server/emergency-sheet-trusted.de.png)

- **Eine kurze Mail, ohne Link.** Wer eingetragen wird, bekommt eine Mail als reinen Text: wer sie eingetragen hat, dass es die App gibt, und sich bei dir zu melden, wenn du nicht erreichbar bist. Eine geänderte Adresse bekommt die Mail neu; wer entfernt wird und eine Mail hatte, bekommt eine kurze Mitteilung. Die Notiz steht nie in einer Mail. Ohne E-Mail-Versand wartet die Mail und geht raus, sobald der Versand eingerichtet ist.
- **Höchstens 20 Mails am Tag**, damit sich die Liste nicht zum Verschicken von Mails an Fremde missbrauchen lässt. Entfernen geht immer, über der Grenze ohne Mail.
- Namen und Notizen dürfen nicht wie Links aussehen (`://`, `www.`, `@` im Namen).
- **Änderungen verlangen eine frische Anmeldung** und stehen im Protokoll (`trusted-person.add`, `.change`, `.remove`, `.mail`), nur mit gekürzter Adresse.
- Nach einer Änderung sagt die Seite, dass das **Blatt veraltet** ist, bis du es neu herunterlädst: Druck das neue aus und vernichte das alte.

Für Apps: `new TrustedPeople({ settings, short: store.short, log, clock, app, mailer: () => mail.mailer() })`, an `encryptionRoutes({ …, trustedPeople })` gegeben, bedient `GET`/`POST /api/encryption/trusted-people` und `PUT`/`DELETE …/trusted-people/:id` und setzt sie auf das Blatt. Die Werkbank zeigt sie mit `<TrustedPeople texts={…} />` (`@basis-app/workbench/trusted-people.css`). Ruf `trustedPeople.deliver()` auf, sobald der E-Mail-Versand eingerichtet ist, für die wartenden Mails.

## Mit dem Notfallcode wieder hinein

1. Öffne die Adresse vom Blatt **im Heimnetz**, z. B. `http://nas.home.arpa:8080/emergency`. Aus dem Internet geht das nur, wenn jemand mit Verwaltungsrecht es erlaubt hat (Einstellung unter Anmeldeschutz).
2. Tippe den **Notfallcode** ein. Groß- und Kleinschreibung, Leerzeichen und Bindestriche zählen nicht. **Nicht den Schlüssel** – der gehört nie in den Browser.
3. Tippst du dich vertan, steht dort „Der Notfallcode war falsch“, und die Eingabe ist **30 Sekunden gesperrt** – nur für dein Gerät bzw. deinen Anschluss.
4. Stimmt der Code, wählst du das **Konto**, für das du ein neues Passwort festlegst. Zur Wahl stehen nur aktive Personen mit Verwaltungsrecht.
5. Leg das **neue Passwort** fest. Die App beendet alle Anmeldungen dieses Kontos und setzt die Zwei-Faktor-Anmeldung zurück.
6. **Melde dich an** mit dem neuen Passwort und lade dann ein **neues Notfallblatt** herunter – der alte Code gilt nur einmal.

Wer verwaltet, erfährt es, bevor sich etwas ändert (wenn die App Mails verschickt), viele Fehlversuche werden gebündelt gemeldet, und das Protokoll hält alles fest. Ohne Notfallblatt bleibt die [RESCUE-Datei](../guides/server.de.md) auf dem Gerät als zweiter Weg.

!!! warning "Notfallblatt verloren oder gestohlen?"
Lade sofort ein neues Notfallblatt herunter: Damit gilt der alte Code nicht mehr. Wechsle außerdem den Schlüssel, denn auch er stand auf dem Blatt.

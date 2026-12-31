# ADR 0004: Mehrere Instanzen eines Pakets

[English](0004-package-instances.md) · **Deutsch**

- **Status:** angenommen, gebaut: Werkbank → Aufbauen → Verbindungen (Vorführung)
- **Datum:** 2026-12-13
- **Issue:** #233; Instanzen von Benutzern: #396
- **Baut auf:** #176 (Paket-Einstellungen), #192 (MCP-Werkzeuge eines Pakets), #193 (bestätigte Adressen), ADR 0003 (Rechte aus Regeln)

![Instanzen eines Wallbox-Pakets](../screenshots/workbench/instances-de.png)

## Ausgangslage

Ein Paket wird einmal installiert und hat einen Satz Einstellungen. Ein Zuhause hat aber oft mehrere Geräte derselben Art: zwei Wallboxen, drei Drucker, in jedem Zimmer einen Fernseher, mehrere Kameras. Heute helfen sich Pakete selbst: google_cast und printer bieten `address_2` und `address_3`, Reolink liest mehrere Kameras nur über die Kanäle eines NVR. Bei drei Geräten ist Schluss, die Einstellungen verschiedener Geräte stehen in einem Formular, und Assistent und Rechte können die Geräte nicht unterscheiden.

Thomas möchte ein Paket einmal installieren und dann so viele Anbindungen anlegen, wie er Geräte hat, jede mit Namen, Adresse und eigenem Benutzer und Passwort.

basis-app bleibt schlank: die Änderung ist generisch und klein. Sie hilft Ablago (mehrere Postfächer zum Einlesen) genauso wie CustosHome; nichts darin weiß etwas von Geräten.

## Entscheidung

### 1. Eine Installation hat Instanzen; das Paket sagt, ob es mehr als eine will

- Das Manifest bekommt `code.instances: "one" | "many"` (Standard `"one"`; Pakete ohne Code: `instances` auf oberster Ebene). Ein Docker-Socket bleibt `"one"`, eine Wallbox sagt `"many"`.
- Eine **Instanz** ist `{ id, name, created, by }`. `name` ist freier Text („Garage“); `id` ist ein Kürzel aus dem ersten Namen (`garage`), eindeutig im Paket und **nie geändert**, damit Regeln und Protokoll auch nach einer Umbenennung darauf zeigen.
- Ein installiertes Paket, das ohne Einstellungen läuft, hat mindestens eine Instanz; eines, das Einstellungen braucht, hat keine, bis jemand sie anlegt (§6b). Ein heute installiertes Paket wird zu einer Instanz `default` mit seinen bisherigen Einstellungen: kein Schritt für die Person, der Speicherschlüssel zieht einmal beim Start um. Wurde `default` nie gespeichert, ersetzt die erste Instanz, die ein Admin hinzufügt, sie (#296), damit keine leere Instanz neben der genutzten stehen bleibt.
- Höchstens 50 Instanzen je Paket (eine Grenze im Code, wie `SETTINGS_MAX`).

### 2. Einstellungen gehören zur Instanz

- Die Felder bleiben die aus `code.settings` (#176); die Werte liegen je Instanz unter `packages.settings.<paket>/<instanz>`. Geheimnisse werden je Instanz genauso versiegelt wie heute, und ein leeres Geheimnis behält das gespeicherte.
- `code.addresses` und die bestätigten Zertifikate (#193) gelten ebenfalls je Instanz. Ein Aufruf einer Instanz erreicht nur die Adressen **dieser** Instanz, nicht die ihrer Geschwister.
- Paketweite Einstellungen (dasselbe Abfrageintervall für alle Wallboxen) gehören nicht zu Schritt 1.

### 3. Das Paket bekommt die Instanz bei jedem Aufruf

Der Aufruf behält seine Form und bekommt ein Feld dazu: `{ "action": "tool", "tool": "status", "input": {…}, "settings": {…die der Instanz…}, "instance": { "id": "garage", "name": "Garage" } }`. Pakete, die nichts von Instanzen wissen, laufen unverändert weiter: sie sehen ihre Einstellungen wie bisher. Ein Ereignis (Ablago) geht einmal je Instanz hinaus.

### 4. Ein Werkzeug für den Assistenten, mit Parameter `instance`

- Der MCP-Name bleibt `<paket>.<werkzeug>` (`wallbox.status`). Bei einem Paket mit mehr als einer Instanz ergänzt die App eine Pflichteingabe `instance`, deren `enum` die Kürzel enthält, die die verbundene App lesen darf, und nennt sie in der Beschreibung (`garage: Garage, carport: Carport`). Bei genau einer sichtbaren Instanz ist der Parameter optional.
- So wächst `tools/list` nicht mit der Zahl der Geräte, und der Assistent kann trotzdem „die Wallbox in der Garage“ sagen.
- Die Alternative, ein Werkzeug je Instanz (`wallbox.garage.status`), ist verworfen: zwanzig Werkzeuge je Paket mal fünf Geräte fluten den Kontext des Assistenten, und ein neues Gerät würde die Werkzeugliste jeder verbundenen App ändern.

### 5. Rechte und Regeln: die Instanz ist ein Segment des Pfads

- Für Rechte, Protokoll und Regeln heißt ein Aufruf `<paket>.@<instanz>.<werkzeug>`: `wallbox.@garage.status`, `wallbox.@carport.sessions.list`. Ein Segment mit `@` am Anfang kann nie ein Werkzeug- oder Gruppenname sein (die beginnen mit einem Buchstaben), es gibt also keine Überschneidung.
- Die Regel-Engine aus ADR 0003 braucht nichts Neues: `Werkzeug in wallbox.@garage` greift über den Präfixvergleich, den sie schon hat, `Werkzeug in wallbox` meint weiter alle Instanzen. Regelwerke bleiben je Paket (je System), nicht je Instanz.
- Die Matrix zeigt Instanzen als Gruppe zwischen System und Werkzeugen. Ein Paket mit einer Instanz zeigt keine zusätzliche Zeile.
- `authorize` wird mit dem vollen Pfad gefragt; danach wird das `enum` von `instance` in `tools/list` gefiltert, eine App sieht also nur die Instanzen, die sie lesen darf, und ein Werkzeug ohne sichtbare Instanz steht gar nicht in der Liste.

### 6. Paketseite

Ein Paket mit `"many"` nutzt die drei Spalten der Werkbank: links die Navigation, in der Mitte seine **Instanzen** (Name, Kürzel, Adresse, Zustand des letzten Aufrufs, **+ Instanz** auf der Zeile der Überschrift), rechts die gewählte Instanz: ihre Einstellungen (Name, dann das eigene Formular des Pakets), Test, Entfernen, das Werkzeug, wie der Assistent es sieht, ihre Zeilen der Rechte-Matrix und ihr Protokoll. Ohne gewählte Instanz zeigt die rechte Spalte das Paket mit allen Instanzen. Entfernen löscht nach einer Rückfrage Einstellungen und versiegelte Geheimnisse; Regeln, die sie nennen, bleiben und sind auf der Seite der Leseregeln als „Verbindung entfernt“ markiert.

### 6a. Alle Verbindungen an einem Ort, und ein Test

Nach dem ersten Bau ergänzt, auf Thomas' Wunsch:

- **Verbindungen** zeigt jedes installierte Paket, das sich mit etwas verbindet: die, die mehrere erlauben, und die mit Einstellungen. Ein Paket, das nur eine erlaubt, zeigt dort seine Standard-Instanz, mit denselben Einstellungen wie auf seiner Seite; „+ Verbindung“ sagt bei ihm, dass es nur eine erlaubt, und öffnet diese. Die Liste hat eine Suche (Verbindung, Kürzel, Paket) und ist nach Zustand geordnet: zuerst, was etwas braucht, mit dem Grund, dann was läuft, dann was deaktiviert ist. Die Pakete stehen in der Navigation unter „Verbindungen“ mit der Anzahl ihrer Verbindungen (#656): Eine einzelne öffnet sich direkt, mehrere zeigen die Liste nur mit diesem Paket, ohne Verbindung geht es zu „Neue Verbindung“.
- Das Register **Verbindungen** eines Pakets listet seine Verbindungen und bietet „+ Verbindung“ mit dem Paket vorausgefüllt, wenn die App sagt, wo die Verbindungen liegen (`connectionHref` von `PackagePage`). Es sieht bei jedem Paket mit Einstellungen gleich aus (#408): Eines, das nur eine erlaubt, listet diese eine (`@default`) genauso, ohne „+ Verbindung“, und sein Formular steht auf der Seite der Verbindung. Ohne `connectionHref` behält das Register das Formular.
- **Verbindung testen** unter den gespeicherten Einstellungen, für ein Paket und für jede Verbindung: Das Paket ruft sein erstes Lesewerkzeug ohne Eingabe auf, mit den gespeicherten Einstellungen (`PackageRunner.checkConnection`, `POST …/check`). Lesewerkzeuge ändern nichts; der Aufruf wird wie jeder andere protokolliert. Ein Paket ohne solches Werkzeug sagt das.

- Jede Verbindung in den Listen trägt ein **Zeichen**: ✓ _läuft_ (der letzte Aufruf hat geklappt), ✎ _offen_ (Pflichtangaben fehlen, noch nie aufgerufen oder seit dem letzten Aufruf geändert) und ✕ _Fehler_ (der letzte Aufruf ist fehlgeschlagen). Der Grund steht im Tooltip und wird mit vorgelesen. Der Server ermittelt es je Verbindung aus den Einstellungen und den Aufrufzeilen des Pakets (`connectionState`); Speichern oder Testen auf der Verbindungsseite lädt die Liste neu.
- **Deaktivieren** auf der Seite einer Verbindung (#653) legt sie vorübergehend still, **Wieder aktivieren** holt sie zurück; beides braucht einen Klick und keine Rückfrage. Adresse, Zugang, Name, Regeln und Verlauf bleiben (`PackageInstance.disabled` sagt, seit wann und von wem). Solange bietet der Runner keine Werkzeuge von ihr an, kein Aufruf, Test oder Ereignis erreicht das Gerät, auch nach einem Neustart, und die anderen Verbindungen des Pakets laufen weiter. Ihr Zeichen ist ⏸ _deaktiviert_ in Grau: mit Absicht, anders als ⏻ _abgeschaltet_, was eine Verbindung selbst tut, nachdem ihr Gerät sie immer wieder abgelehnt hat (#325). Eine App, die sich mit den Einstellungen eines Pakets ohne Code selbst verbindet, erfährt von beidem über `onSettings` und lässt eine deaktivierte Verbindung in Ruhe.

### 6b. Keine Verbindung, bis jemand eine anlegt

Ergänzt mit #657, auf Thomas' Wunsch: Ein frisches Paket zeigte eine Verbindung, die niemand angelegt hatte, mit Zustand und Aufrufen „in Ordnung“, und die letzte Verbindung ließ sich nicht entfernen.

- **Braucht Einstellungen** heißt: eine Pflichtangabe ohne Vorgabe (`needsSettings`). Ein solches Paket hat nach dem Installieren keine Instanz; `instances()` ist leer, und `GET …/instances` sagt `needsSettings: true`. Seine Seite sagt das und bietet **+ Verbindung** an, auch bei einem Paket, das nur eine erlaubt.
- Eine Verbindung gibt es, sobald jemand sie angelegt, ihr einen Namen gegeben oder Einstellungen gespeichert hat. Alles bisher Eingerichtete bleibt also, auch halb Eingerichtetes; nur das unberührte `default` erscheint nicht mehr.
- Die letzte Verbindung eines solchen Pakets lässt sich ganz entfernen; das Paket bleibt installiert. Ein Paket, das ohne Einstellungen läuft (ein eingebundener Docker-Socket, Netzwerkprüfungen), behält seine eine Instanz, die sich nur leeren lässt.
- Ohne Verbindung bietet der Runner keine Werkzeuge des Pakets an und ruft nichts auf. Ein Test mit einer Beispieldatei läuft weiter.
- Der Verlauf zählt eine Antwort mit `failed` (ABI) als fehlgeschlagenen Aufruf, wenn das Werkzeug keine Eingabe bekam: Dann liegt es an der Verbindung. Mit Eingabe kann es an ihr liegen (kein Gerät mit diesem Namen); der Aufruf gilt dann nur als nicht geklappt, und die Verbindung behält ihr Zeichen.

### 7. Erkennung und Protokoll

- Ein Fund der Erkennung (Thread „Plan package discovery and network tools“) nennt das Paket und Vorschlagswerte, gekeyt nach den Setting-Keys des Pakets. Funde erscheinen in der Übersicht, nicht in der Instanzliste; **Als neue Instanz anlegen** öffnet das Formular einer neuen Instanz ausgefüllt. Eine Adresse, die schon in einer Instanz steht, gilt als bekannt. Der Link ist der Eintrag `new` der Verbindungen mit `?package=…&name=…&values=<JSON>` (`connectionPresetQuery`); die Werte stehen als ungespeicherter Entwurf im Einstellungsformular, bis der Admin speichert.
- Pakete und Instanzen bleiben getrennt: das Paket sagt, wie eine Geräteart gefunden und behandelt wird, die Instanz, wie man sich mit einem Gerät verbindet.
- Jeder Aufruf und jede Änderung wird mit Paket **und** Instanz protokolliert (`wallbox.@garage.status`); der Reiter Verlauf eines Pakets nennt bei jedem Eintrag die Verbindung und kann nur die einer Verbindung zeigen. Anlegen, Umbenennen und Entfernen einer Instanz sind Einträge im Paketverlauf.

### 8. Wo der Code liegt

- `@basis-app/packages`: Instanzen im Manager (Speicher, Umzug beim Start, Grenzen), das Feld `instance` im Aufruf, Adressen je Instanz, der Parameter `instance` an den Werkzeugen, die er herausgibt.
- `@basis-app/server`: nur dass Werkzeugpfade ein `@`-Segment tragen dürfen: `Rights.register` prüft Namen mit `/^[a-z][a-z0-9_.-]{0,63}$/` und muss `.@` vor einem Segment erlauben. Regelwerke hängen schon am ersten Segment (dem System), und `tool`-Bedingungen vergleichen schon Präfixe des vollen Pfads (#234).
- `@basis-app/workbench`: der Reiter Instanzen und die Instanzgruppe in der Matrix.
- CustosHome: das Gateway reicht den Parameter durch; google_cast und printer lassen `address_2`/`address_3` weg und sagen `instances: many`. Reolink behält seine Kanäle (ein Kanal ist Teil eines Geräts); mehrere NVR werden Instanzen.

### 9. Instanzen von Benutzern

Ergänzt mit #396, übernommen aus Ablago (motom001/dms#2163–#2166, Konzept dort `docs/konzept/529-kalender-caldav-paket.md`), für ein Paket, das einen Dienst einer Person anbindet: Kalender, Musik, Benachrichtigungen.

- `code.instances: "user"`: Jeder Benutzer darf **eine eigene Instanz** haben. Sie entsteht mit seinem ersten Speichern (`saveUserSettings`); eine Standard-Instanz gibt es nicht. Ihr Kurzname ist `u_` und 16 Hex-Ziffern eines Hashs der Benutzer-Id (`userInstanceId`), so landet kein Benutzername in Rechtepfaden, Protokoll oder Verlauf; der Verlauf nennt die Instanz, nie den Benutzer.
- **Nur dieser Benutzer** sieht und ändert sie (`userSettings`, `saveUserSettings`, `disconnectUser`). Die Wege der Verwaltung (`instances`, `settings`, `saveSettings`, `renameInstance`, `removeInstance`) finden sie nie; die Verwaltung sieht nur, wer verbunden ist und seit wann (`connectedUsers`), nie Werte oder Adressen. Die App trennt einen Benutzer, den sie löscht oder der das Paket nicht mehr nutzen darf (`disconnectUser`).
- **Eine Adresse, die der Benutzer einträgt:** eine Einstellung `type: address` mit `scope: "public"`. Nur `https://`, ohne Zugangsdaten, Abfrage und Anker. Ein Aufruf dieser Instanz erreicht den Host mit Port und Hosts derselben **registrierbaren Domain** mit demselben Port (iCloud leitet auf `p42-caldav.icloud.com` weiter), nach einer eingebauten Kopie der Public Suffix List (`scripts/public-suffix.mjs`); nicht bei IP-Adressen und nicht unter einer privaten Endung (`github.io`). Das Ziel muss **öffentlich** sein, geprüft bei jedem Verbinden (`checkingLookup`), so kann ein Name auch später nicht ins Heimnetz zeigen. Nur für Aufrufe dieser Instanz; Dienst-Adressen der Verwaltung (`code.addresses`) sind daneben nicht erlaubt.
- **Ausnahmen fürs Heimnetz je Host:** Die Verwaltung darf für ein Paket Hosts freigeben (höchstens 20, ohne Schema und Port, `setHomeHosts`), etwa einen Kalender auf dem NAS. Dann darf nur der genaue Host einer Benutzer-Adresse im Heimnetz liegen, weiter mit HTTPS und einem Zertifikat einer Zertifizierungsstelle; Metadaten-Adressen von Cloud-Anbietern bleiben zu.
- **Ereignisse und Aufrufe:** Ein Ereignis geht an jede Instanz eines Benutzers, wie an jede Instanz von `many`; ohne ihre Instanz wird keine aufgerufen. **Werkzeuge** eines solchen Pakets bekommen Assistenten noch nicht (nicht jetzt).
- **Gebündelte Aufrufe:** `PackageRunner.request(package, instance, event, reason)` bittet um ein Ereignis für eine Instanz; viele Bitten hintereinander ergeben einen Aufruf, frühestens zwei Minuten nach der letzten Bitte, höchstens einmal in zehn Minuten und spätestens zehn Minuten nach der ersten (Ablagos Zeiten, `BUNDLE_TIMES`, änderbar mit `bundle`). Der Aufruf trägt die Gründe (`reasons`). Nur im Speicher: Nach einem Neustart bittet die App neu (Ablago: nachts).
- **Wo:** `@basis-app/packages` (Manifest, Einstellungen, Verwaltung, Läufer, Netz). Das Kontomenü der Werkbank zeigt den Bereich, den ein Paket beschreibt (#396, zweiter Schritt).

## Folgen

- Eine Paketinstallation, beliebig viele Geräte, jedes mit eigenen versiegelten Zugangsdaten; Assistent und Rechte sehen sie getrennt.
- Die Werkzeugliste bleibt so lang wie heute.
- Pakete müssen nichts ändern, um weiterzulaufen; wer profitieren will, sagt `"many"` und lässt seine nummerierten Einstellungen weg.
- Ein Wort mehr in der Oberfläche: sie sagt **Verbindung**, nicht „Instanz“; „Instanz“ bleibt im Code (`instance`) und in diesem ADR ([Wörterbuch](../glossary.de.md#wort-connection), Entscheidung vom 2026-12-13).

## Nicht jetzt

Paketweite Einstellungen neben denen der Instanz; Instanz kopieren; Instanz in ein anderes Paket verschieben; Instanzen von Paketen ohne Code, die keine Einstellungen mitbringen; Stufen je Instanz außer über Regeln.

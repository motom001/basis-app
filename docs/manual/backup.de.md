# Sicherung und Wiederherstellen

[English](backup.md) · **Deutsch**

Aus dem Handbuch von Ablago (`sicherung.md`, `wiederherstellen.md`), gekürzt auf das, was `@basis-app/server` tut. Wo die Sicherung erscheint (Werkbank → Sicherung) und welche Quellen hineingehören, legt die App fest.

Die App sichert sich selbst: ihre Datenbank und alle ihre Dateien zum **selben Zeitpunkt**, verschlüsselt, ohne dass jemand aufhören muss zu arbeiten.

## Was eine Sicherung enthält

Jede Sicherung besteht aus zwei Dateien im Sicherungsordner, z. B.:

| Datei                              | Inhalt                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `2026-10-29_0200-automatic.backup` | alle Quellen der App (z. B. die SQLite-Datenbank und der Datenordner), gepackt und **verschlüsselt**                                                                                                                                                                                                                                     |
| `2026-10-29_0200-automatic.json`   | Metadaten, lesbar: Versionen (App, Node.js, Plattform, Architektur, die eigenen jeder Quelle, z. B. die SQLite-Version), Art, „Wozu?“, Beginn und Dauer, ob ein Mensch oder der Zeitplan sie gestartet hat, Anzahl je Quelle, Größen, Verschlüsselung mit Fingerabdruck des Schlüssels und die **SHA-256-Prüfsumme** der Sicherungsdatei |

- Verschlüsselt wird mit AES-256-GCM. Der Schlüssel dafür wird (HKDF-SHA256) aus dem Schlüssel der App abgeleitet. **Ohne diesen Schlüssel ist eine Sicherung nicht lesbar.** Er steht nie in der Sicherung, nur in der Schlüsseldatei und auf dem Notfallblatt.
- Die Datenbank wird als ein stimmiger Schnappschuss kopiert, während die App weiterschreibt; die Dateien werden im selben Augenblick aufgelistet.
- Vorn in der Sicherungsdatei stehen unverschlüsselt Verfahren und Fingerabdruck des Schlüssels; verschlüsselt folgen die Inhaltsangabe (Zeit, Art, Versionen, Anzahlen, „Wozu?“) und dann jeder Eintrag jeder Quelle. Die `.json` fasst das lesbar zusammen und ergänzt die Prüfsumme; zum Wiederherstellen ist sie **nicht nötig**.

Ohne Schlüssel lässt sich keine Sicherung anlegen.

## Jetzt sichern

**Jetzt sichern** startet eine Sicherung im Hintergrund, mit Fortschritt. Ist weniger Platz frei als der Mindest-Speicherplatz, beginnt keine Sicherung. Außerdem schätzt die App die Größe der nächsten Sicherung (die letzte vollständige, sonst die Daten heute): Bliebe danach weniger als der Mindest-Speicherplatz frei, lässt sie die Sicherung aus und meldet das – eine volle Platte legte auch die App lahm.

**Wozu?** (freiwillig, höchstens 80 Zeichen) gibt einer Sicherung von Hand einen kurzen Namen, z. B. „Vor dem Entfernen von Rechnungen“. Er steht in den Metadaten und verschlüsselt in der Sicherung selbst und lässt sich nachträglich ändern. Automatische Sicherungen heißen „automatisch“; hat der Zeitplan eine verpasste nachgeholt, „automatisch · nachgeholt“.

Die Liste zeigt alle Sicherungen im Ordner. Jede lässt sich **herunterladen** (die verschlüsselte Datei unverändert, als Strom; ein abgebrochener Download setzt fort), **prüfen** und **löschen**. **Prüfen** rechnet die Prüfsumme nach und vergleicht sie mit den Metadaten, dann entschlüsselt es die ganze Datei einmal mit dem aktuellen Schlüssel – „unverändert“ heißt: Die Datei ist so, wie sie geschrieben wurde, und lesbar. Mehrere Sicherungen lassen sich auswählen und mit einer Bestätigung löschen; gelöscht werden genau die ausgewählten, und was sich nicht löschen ließ, steht mit Grund in der Liste.

Herunterladen verlangt eine **frische Anmeldung**, wie in Ablago: Eine Sicherung enthält alle Daten, deshalb bestätigst du vorher, dass du es bist; die Seite führt dazu zur Anmeldung und zurück.

Jedes Herunterladen, Prüfen, Löschen und Ändern steht im Protokoll der App (wer, wann, welche Sicherung – nie Inhalte).

### Heruntergeladene Sicherung hochladen

**Sicherung hochladen …** neben „Jetzt sichern“ holt eine früher heruntergeladene `.backup`-Datei zurück in die Liste, etwa auf einem neuen Gerät oder nach einer kaputten Platte. Sie steht dort als „nur die Datei“, bis der Schlüssel passt; dann spielst du sie zurück wie jede andere Sicherung. Wurde sie mit einem anderen Schlüssel erstellt, fragt die Wiederherstellung nach dem Schlüssel vom Notfallblatt von damals.

### Heruntergeladene Kopie prüfen

| System               | Befehl                                                              |
| -------------------- | ------------------------------------------------------------------- |
| Windows (PowerShell) | `Get-FileHash .\2026-10-29_0200-automatic.backup -Algorithm SHA256` |
| macOS                | `shasum -a 256 2026-10-29_0200-automatic.backup`                    |
| Linux                | `sha256sum 2026-10-29_0200-automatic.backup`                        |

## Zeitplan und Aufbewahrung

- **Automatische Sicherung** täglich oder wöchentlich zu einer Uhrzeit (z. B. täglich 02:00). Bei einer **Neueinrichtung** ist sie von Anfang an an, Aufbewahrung 7 täglich / 4 wöchentlich / 3 monatlich, und die erste Sicherung entsteht gleich und wird probeweise wiederhergestellt. Bestehende Installationen ohne gespeicherten Zeitplan bleiben aus (Aufbewahrung 7 / 4 / 12).
- Einschalten lässt sie sich erst, wenn das **Notfallblatt** heruntergeladen ist – nur mit dem Schlüssel darauf lässt sich eine Sicherung öffnen.
- War die App zur Uhrzeit aus, sichert sie, sobald sie wieder läuft – aber nur am selben Tag. Mehr als eine automatische Sicherung am Tag gibt es nie. Gab es in den letzten 60 Minuten schon eine Sicherung, entfällt das Nachholen.
- **Aufbewahrung:** Von den automatischen Sicherungen bleibt je Tag, je ISO-Woche und je Monat die neueste, so viele wie eingestellt; ältere werden nach jeder automatischen Sicherung entfernt. Sicherungen von Hand bleiben, bis jemand sie löscht.
- **Lokal nur die neueste behalten:** nur mit einer Kopie außer Haus, deren letzte Kopie erfolgreich war ([Sicherung außer Haus](backup-offsite.de.md)); sonst gilt die normale Aufbewahrung.
- **Mindest-Speicherplatz** (Standard 1 GB): Ist im Sicherungsordner weniger frei, beginnt keine Sicherung.
- Im aktiven **Wartungsmodus** pausieren Zeitplan und Probe-Wiederherstellung.

## Speicherplatz und Speicherort

Die App zeigt, wie groß die Daten heute sind, eine **Hochrechnung** für die gewählte Aufbewahrung (jede Sicherung ist vollständig), wie viel die Sicherungen belegen und wie viel frei ist; sie warnt, wenn weniger frei ist als der Mindest-Speicherplatz oder als zwei weitere Sicherungen.

Liegt der Sicherungsordner auf **derselben Platte** wie die Daten, nimmt eine kaputte Platte beides mit. Die App warnt, wenn sie das erkennt. Halte dich an die **3-2-1-Regel**: 3 Kopien deiner Daten, auf 2 verschiedenen Medien, 1 Kopie außer Haus. Weil die Sicherungen verschlüsselt sind, dürfen sie in eine Cloud; das Notfallblatt nicht.

## Hinweise bei Problemen

Admins bekommen je Vorfall einen Hinweis (z. B. eine E-Mail, wenn die App welche verschickt), wenn eine Sicherung **fehlgeschlagen** ist, wenn die letzte erfolgreiche **älter als 2 Tage** ist, während der Zeitplan an ist, und wenn eine **Probe-Wiederherstellung fehlgeschlagen** ist.

## Probe-Wiederherstellung

Eine Sicherung taugt nur, wenn sie sich zurückspielen lässt. Deshalb stellt die App **sonntags um 04:00** (einstellbar) die neueste Sicherung probeweise in einem vorläufigen Ordner wieder her – die laufende App bleibt unberührt –, prüft sie (Prüfsumme, Entschlüsseln, Anzahlen, die eigene Prüfung jeder Quelle wie die Integritätsprüfung von SQLite) und räumt auf. **Probe jetzt** startet sie sofort.

Das Ergebnis steht je Sicherung und als Ampel: **grün** = letzte Probe erfolgreich und höchstens 8 Tage alt, **gelb** = älter oder nie, **rot** = fehlgeschlagen. Die Probe braucht den aktuellen Schlüssel.

## Wiederherstellen

### So geht die App vor

- Jede Quelle entsteht zuerst in einem **eigenen vorläufigen Ordner**. Erst wenn alles geklappt hat, werden die Quellen nacheinander an ihren Platz gesetzt; scheitert eine, werden die davor zurückgenommen. Bricht vorher etwas ab – Fehler, falscher Schlüssel, zu wenig Platz –, bleibt der bisherige Stand **unverändert**.
- Geprüft werden: die Prüfsumme, das Entschlüsseln (der Prüfwert am Ende der Datei bemerkt jede Änderung), die Anzahl der Einträge je Quelle und die eigene Prüfung jeder Quelle.
- Angaben zu den Sicherungen selbst (letzte automatische Sicherung, Prüfungen, Ergebnisse der Proben) bleiben, wie sie jetzt sind; Zeitplan und Aufbewahrung kommen aus der Sicherung. Direkt nach dem Wiederherstellen wird nichts nachgeholt.

### Auf dem laufenden System

1. Sicherung wählen und den Abgleich ansehen (Versionen damals und heute). Passt der Schlüssel dieser Installation nicht zur Sicherung, den vom passenden Notfallblatt eingeben.
2. Bestätigen, dass der jetzige Stand ersetzt wird.
3. Die App schaltet den **Wartungsmodus** ein, sichert zuerst den **jetzigen Stand** (Art „vor einer Wiederherstellung“) und stellt dann wieder her. Die Sicherung davor lässt sich abwählen; scheitert sie, wird nichts ersetzt und die App fragt, ob ohne sie wiederhergestellt werden soll. Ohne Sicherung davor behält jede Quelle ihren bisherigen Stand daneben (`….before-restore-…`).
4. Danach ist der Wartungsmodus wieder aus, und die App startet gegebenenfalls neu.

### Mit einem anderen Schlüssel als dem vorhandenen

Eine Sicherung hält den Fingerabdruck des Schlüssels fest, mit dem sie gemacht wurde, und das damit verschlüsselte **Prüfwort**. Weicht dieser Fingerabdruck vom Schlüssel dieser Installation ab – nach einem Schlüsselwechsel, auf einem anderen Gerät oder auf einem neuen Gerät ohne Schlüsseldatei –, fragt die Wiederherstellung nach dem Schlüssel vom **Notfallblatt** dieser Sicherung.

1. Den Schlüssel so eingeben, wie er auf dem Blatt steht (43 Zeichen in Vierergruppen; Leerzeichen zählen nicht). **Schlüssel prüfen** vergleicht ihn mit dem Fingerabdruck der Sicherung und liest damit das Prüfwort – bevor irgendetwas angefasst wird. Ein Schlüssel in falscher Form, mit anderem Fingerabdruck oder einer, der das Prüfwort nicht lesen kann, wird abgelehnt, und es ändert sich nichts.
2. Wählen, was danach mit dem Schlüssel geschieht:
   - **Auf den jetzigen Schlüssel umschlüsseln** (Vorgabe, wenn ein Schlüssel da ist und sein Notfallblatt heruntergeladen wurde): Die Schlüsseldatei bleibt, wie sie ist; wenn die Daten an ihrem Platz sind, wird jeder verschlüsselte Wert (Mail-Passwort, zweite Faktoren, Geheimnisse der Pakete …) mit dem jetzigen Schlüssel neu verschlüsselt, genauso wie bei einem Schlüsselwechsel. Das Notfallblatt in deiner Schublade bleibt gültig, und neuere Sicherungen mit dem jetzigen Schlüssel bleiben lesbar. Wird das unterbrochen, beendet der nächste Start es.
   - **Den Schlüssel vom Notfallblatt übernehmen** (Vorgabe auf einem neuen Gerät ohne Schlüsseldatei, oder wenn zum jetzigen Schlüssel kein Notfallblatt heruntergeladen wurde): Dieser Schlüssel wird der Schlüssel dieser Installation. Eine vorhandene Schlüsseldatei wird als `server.key.before-restore-<Zeit>` beiseitegelegt, nie gelöscht.
3. Die Wiederherstellung läuft wie oben. Ihr letzter Schritt, **Schlüssel und verschlüsselte Werte**, zeigt, welcher Schlüssel jetzt da ist und ob alle verschlüsselten Werte lesbar sind; wenn nicht, nennt er die Arten, die es nicht sind, und die Werkbank-Seite „Verschlüsselung“ listet sie mit dem Ort, an dem du sie neu eingibst.

Lade danach ein neues Notfallblatt herunter: Die Wiederherstellung hat den Vermerk zum Blatt aus der Zeit der Sicherung zurückgebracht, deshalb fragt die Übersicht nach einem, und das neue Blatt trägt einen neuen Notfallcode.

### Auf einem neuen Gerät, ohne Internet

Zum Wiederherstellen braucht es **keinen Internetzugang**. Lege an einen sicheren Ort: die Sicherungsdatei (`.backup`), den Schlüssel (Schlüsseldatei oder Notfallblatt), das Abbild oder die Installation der App in derselben oder einer neueren Version und deine Konfiguration.

1. Die App neu installieren und die Sicherungsdatei in den Sicherungsordner bringen: **Sicherung hochladen …** auf der Werkbank-Seite „Sicherung“, oder von Hand hineinkopieren (die `.json` daneben, falls vorhanden; nötig ist sie nicht). Ein Hochladen überschreibt nie eine Sicherung gleichen Namens, muss eine Sicherungsdatei dieses Formats sein und hält den Mindest-Speicherplatz frei; ein abgebrochenes Hochladen hinterlässt nichts.
2. In der Einrichtung der App „aus einer Sicherung wiederherstellen“ wählen und den Schlüssel vom Notfallblatt eingeben (Leerzeichen zählen nicht); er wird wie oben beschrieben geprüft und als Schlüssel dieser Installation übernommen. Ohne `.json` liest die App Versionen und Anzahlen aus der Sicherung selbst, sobald der Schlüssel passt.
3. Wiederherstellen. Danach mit den Zugangsdaten aus der Zeit der Sicherung anmelden.

## Nicht vorgesehen

Einzelne Dateien direkt aus einer Sicherung zurückzuholen geht nicht; stelle sie dafür auf einer zweiten, vorläufigen Installation wieder her. Kopien außer Haus über WebDAV: siehe [Sicherung außer Haus](backup-offsite.de.md).

## Für App-Entwickler

`@basis-app/server/backup` enthält die Sicherung allein (`Backups`, `backupRoutes`, `folderSource`, `sqliteSource`, `fromNode`, `toNode` …) und braucht nur Node.js, sodass eine App sie ohne Konten und Passkeys mitliefern kann. Die Seite dazu ist `BackupPage` in `@basis-app/workbench`.

Eine Wiederherstellung tauscht die Datenbankdatei aus, während die App läuft. Dafür gibt es `reopenableStore` aus `@basis-app/server`: Jeder Teil der App behält denselben Speicher, und seine Aufrufe erreichen danach die neue Datei.

```ts
const path = "/data/app.db";
const { store, close, reopen } = reopenableStore(() => sqliteStore({ path }));
// … Konten, Sitzungen und Einstellungen wie gewohnt auf `store` aufbauen
const source = sqliteSource({ path, countTables: ["accounts"], close, reopen });
```

Während die Datei getauscht wird, scheitert ein Aufruf mit `StoreClosed`; beantworte ihn mit 503, „bitte warten“. Lässt sich die wiederhergestellte Datenbank nicht öffnen, etwa weil sie aus einer neueren Version stammt, kommt die vorherige zurück. Was die App im Arbeitsspeicher hält, kennt noch die alten Daten; starte sie deshalb in `afterRestore` neu.

Eine App kann eigene Teile in die Seite setzen: `routes` (eigene Aufrufe, wenn ihre Routen anders heißen), `fileEnding`, `state` (wenn die App ihn selbst hält), `head`, `section` (zeichnet jeden Bereich, zum Beispiel aufklappbar) mit `top` für eine Sprungleiste, `notices`, `stateBefore` und `stateAfter`, `storageFacts`, `locationFacts`, `restore`, `offsite`, `saving` und `onOff` (eigene Speicherleiste und eigener Schalter für die Zeitpläne) und `list` mit den Spalten „Inhalt“ und „Außer Haus“, weiteren Zeilen, Platz um die Liste und eigenen Worten nach dem Herunterladen.

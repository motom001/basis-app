# Zu basis-app beitragen

[English](contribute.md) · **Deutsch**

Du nutzt eine App der Familie, baust selbst eine oder dir ist einfach etwas aufgefallen: Hilfe ist willkommen, und es muss kein Code sein. Diese Anleitung geht vom kleinsten Beitrag bis zur Änderung in einem Paket.

## Was hilft

| Du …                                | So geht es                                                                                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| hast einen Fehler gefunden          | [Issue öffnen](https://github.com/motom001/basis-app/issues/new): was du getan hast, was passiert ist, was du erwartet hast, welche Version |
| hast eine Sicherheitslücke gefunden | **Nicht** als Issue. [Vertraulich melden](../../SECURITY.de.md)                                                                             |
| vermisst etwas                      | Issue öffnen, das sagt, wer es braucht und wofür. Dabei helfen die [Personas](../personas.de.md)                                            |
| bist über einen Satz gestolpert     | Am Ende jeder Seite im Handbuch steht „Diese Seite auf GitHub verbessern“. Ändere die deutsche Seite (`.de.md`) und die englische           |
| willst Code ändern                  | Lies weiter. Für mehr als eine Kleinigkeit öffne zuerst ein Issue, damit niemand etwas baut, das nicht passt                                |

Echte Namen, Adressen, Gerätekennungen, Schlüssel oder Bilder aus einer Wohnung gehören nie in Issues, Beispiele und Tests. Nur ausgedachte Daten.

## Das Repository einrichten

Du brauchst Git und Node.js 22 oder neuer. Leg auf GitHub einen Fork an, dann:

```sh
git clone https://github.com/<du>/basis-app.git
cd basis-app
npm ci
npm run dev -w examples/showcase    # die Vorführung, jede Änderung sofort sichtbar
```

Die Vorführung läuft mit ausgedachten Daten im Browser und braucht keinen Server. Dort siehst du eine Änderung an einem Bedienelement oder an der Werkbank am besten. Der Teil mit Anmeldung läuft in der Demo: `npm run demo`.

## Wo was liegt

| Ordner               | Was darin ist                                                            |
| -------------------- | ------------------------------------------------------------------------ |
| `packages/ui`        | Farben, Bedienelemente, der Rahmen mit seinen Spalten                    |
| `packages/workbench` | die Werkbank mit ihren Standardbereichen                                 |
| `packages/server`    | Konten, Anmeldung, Rechte, Sicherung, der Anschluss für KI-Assistenten   |
| `packages/packages`  | die Paketverwaltung und die abgeschottete Umgebung, in der Pakete laufen |
| `packages/…`         | `rules`, `postgres`, `tooling` und `create`, der Starter für neue Apps   |
| `examples/`          | die Vorführung und die Demo mit Konten                                   |
| `docs/`              | Anleitungen, Handbuch für Benutzer, Entscheidungen und das Wörterbuch    |
| `website/`           | die Webseite und unter `handbook/` dieses Handbuch mit seinen Beispielen |

**Gehört es überhaupt hierher?** Was mehr als eine App braucht, gehört in basis-app. Was nur eine App braucht, bleibt in dieser App.

## Eine Änderung, Schritt für Schritt

1. **Ein Issue** sagt, was fehlt und für wen. Neue Issues beginnen als Draft; hat der Betreuer eines freigegeben, kann es gebaut werden ([der Weg eines Issues](issue-lifecycle.de.md)).
2. **Ein Branch** beginnt mit der Nummer des Issues und ein paar Wörtern: `123-wider-picker`.
3. **Die Änderung,** mit einem Test, der ohne sie fehlschlagen würde. Texte, die jemand sieht, gibt es auf Deutsch und Englisch, beide vollständig. Für ein neues Wort schau zuerst ins [Wörterbuch](../glossary.de.md): ein Wort je Sache.
4. **Die Prüfungen** auf deinem Rechner, dieselben wie auf GitHub:

   ```sh
   npm run lint
   npm run check    # Format, Typen, Tests und Bauen
   ```

   Während der Arbeit reicht ein einzelner Test: `npx vitest run packages/ui/src/picker`.

5. **Ein Pull Request,** zuerst als Entwurf, mit `Closes #123` im Text. Code, Titel und Beschreibung sind auf Englisch. Der Titel folgt den [Conventional Commits](https://www.conventionalcommits.org/de): `feat(ui): …` für Neues, `fix(server): …` für einen Fehler, `docs: …` für Texte. Daraus entstehen Versionen und Änderungslisten, die fasst du also nicht an. Ändert sich eine Oberfläche, gehören Bilder mit den Demodaten dazu.
6. **Bereit zur Prüfung:** Jetzt laufen die großen Prüfungen. Sind sie grün und ist die Durchsicht fertig, wird die Änderung übernommen. In der Nacht darauf steckt sie in `next`, am Montag in `beta` und frühestens nach sieben Tagen in `latest` ([Releases](ci.de.md#releases)).

## Ein neues Bedienelement

1. **Erst schauen:** Gibt es eines, das es mit einer Einstellung mehr könnte? Der [Überblick der Bedienelemente](../../website/handbook/pages/controls.de.md) und das [README von `@basis-app/ui`](../../packages/ui/README.de.md) nennen alle.
2. **In `packages/ui/src` bauen:** eine React-Komponente ohne eigene Bibliothek, Farben nur aus `tokens.css`, Klassennamen mit `ba-` am Anfang. In `src/index.ts` exportieren.
3. **Es geht ohne Maus:** mit Tab erreichbar, mit der Tastatur bedienbar, mit einem Namen für Bildschirmleser, hell und dunkel lesbar, auf dem Handy mindestens 44 × 44 Pixel zum Antippen ([kleine Bildschirme](../../website/handbook/pages/small-screens.de.md)).
4. **Testen,** direkt neben der Komponente (`….test.tsx`), vor allem die Tastatur.
5. **Zeigen:** im README des Pakets beschreiben (`README.md` und `README.de.md`), in der Vorführung auf die Seite mit den Bausteinen setzen und ein Beispiel in dieses Handbuch legen: eine Datei in `website/handbook/controls/` und die Zeile `<!-- example: name -->` auf einer Seite in `website/handbook/pages/`. Der Code neben dem Beispiel entsteht aus der Datei.

## Das Handbuch ansehen

```sh
node website/build.mjs    # nach website/dist, dann handbuch/index.html öffnen
```

Das Handbuch entsteht aus den Markdown-Dateien dieses Repositorys. Welche Datei wo steht, sagt `website/handbook/contents.mjs`. Ein Link, der ins Leere führt, hält den Bau an.

## Die Regeln im Ganzen

Diese Anleitung ist die Kurzfassung. Die [Arbeitsregeln](../../AGENTS.de.md) der Familie gelten in jedem Repository, auch für Beiträge mit einem KI-Assistenten: Urheber eines Commits ist immer ein Mensch, der Assistent steht als Mitautor dabei. Deine Änderung wird unter der [Apache-Lizenz 2.0](../../LICENSE) veröffentlicht; beim ersten Pull Request stimmst du dem einmalig zu, mit einem Satz als Kommentar ([Bedingungen für Beiträge](../contributor-terms.de.md)).

# Webseite und README

[English](website-and-readme.md) · **Deutsch**

Jede App hat beides, und beide haben verschiedene Aufgaben. Diese Seite sagt, was wohin gehört und woran man Webseite und README unserer Familie wiedererkennt. Du brauchst sie, wenn du eine App beginnst und wenn du nicht sicher bist, wohin ein Text gehört.

## Wer liest was

|                 | Webseite                                                                | README                                                                                        |
| --------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **Für**         | Menschen, die die App kennenlernen, installieren und benutzen wollen    | Menschen, die das Repository öffnen: Entwickler, Admins, die genauer hinsehen, auch Programme |
| **Beantwortet** | Was bringt sie mir? Wie sieht sie aus? Wie bekomme ich sie? Wie geht …? | Was ist dieses Repository? Wie läuft es? Wo ist was? Wie ändere ich etwas?                    |
| **Ton**         | darf verspielt sein: Bilder, Farben, eine Geschichte                    | sachlich und kurz, überall in derselben Reihenfolge                                           |
| **Enthält**     | Vorstellung, Handbuch, Demo, Paketkatalog                               | Schnellstart, Einstellungen, Aufbau, Entwicklung, Lizenz                                      |
| **Ändert sich** | wenn die Leute etwas Neues antreffen                                    | mit jeder Änderung an dem, was sie beschreibt, im selben Pull Request                         |

**Nichts steht an beiden Stellen ausführlich.** Die README verlinkt das Handbuch, statt es zu wiederholen, und die Webseite verlinkt für alles Technische das Repository. Ein Satz, der eine Funktion denen erklärt, die sie benutzen, gehört auf die Webseite.

## Die README

`README.md` ist Englisch und `README.de.md` Deutsch (eine App, die auf Deutsch begonnen hat, darf `README.md` auf Deutsch und `README.en.md` auf Englisch behalten). Beide haben denselben Inhalt und beginnen gleich:

1. **Der Name** und die Zeile zum Umschalten der Sprache: `[English](README.md) · **Deutsch**`.
2. **Die Abzeichen,** siehe unten.
3. **Ein Satz, der sagt, was die App ist und für wen.** Er muss für sich allein stehen können: GitHub, Suchmaschinen, Paketverzeichnisse und KI-Assistenten zeigen oft nur ihn.
4. **Der Weg zur Webseite:** „Bilder, Handbuch und Installation: **Webseite**. Hier ist der technische Teil.“ Die Webseite ist verlinkt, bevor es technisch wird.
5. **Dann der technische Teil:** Stand, Schnellstart, Einstellungen, was wo liegt, Entwicklung, Lizenz.

### Abzeichen

Überall dieselben drei, in dieser Reihenfolge:

| Abzeichen        | Beantwortet                                       | Führt zu             |
| ---------------- | ------------------------------------------------- | -------------------- |
| **Release**      | Wie weit ist es, und lebt das Projekt?            | dem neuesten Release |
| **Lizenz**       | Darf ich es benutzen, und zu welchen Bedingungen? | der Datei `LICENSE`  |
| **Unterstützen** | Wie kann ich etwas zurückgeben?                   | GitHub Sponsors      |

```md
[![Release](https://img.shields.io/github/v/release/OWNER/REPO?label=Release)](https://github.com/OWNER/REPO/releases/latest)
[![Lizenz](https://img.shields.io/badge/Lizenz-Apache--2.0-blue)](LICENSE)
[![Projekt unterstützen](https://img.shields.io/badge/Unterst%C3%BCtzen-GitHub_Sponsors-ea4aaa?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/motom001)
```

- **OpenSSF Scorecard** folgt als viertes, wo das Repository sie eingerichtet hat.
- Ein Repository ohne eigene Releases oder mit mehreren Paketen, die getrennt zählen, lässt **Release** weg.
- **Kein Abzeichen für die Prüfungen.** Sie sehen auf `main`, wo weitergearbeitet wird, und nicht auf das Release: Schlägt heute eine fehl, sähe ein Release kaputt aus, das alle bestanden hat.
- **Auch keines für Handbuch oder Sicherheit.** Das Handbuch ist im Text verlinkt, und die Sicherheitsrichtlinie zeigt GitHub neben der README.

## Die Webseite

Die Gestaltung kommt aus `web.css` von `@basis-app/ui` ([Klassen](../../packages/ui/README.de.md)); das Vorbild ist [basis-app.de](https://basis-app.de/).

**Kopfzeile, Fußzeile und Handbuch gibt es fertig:** `@basis-app/tooling/website` baut sie aus den Markdown-Dateien der App und hält an, wenn ein Link ins Leere führt ([so geht es](../../packages/tooling/README.de.md#webseite-mit-handbuch)). Nur die Startseite gehört der App allein.

### Kopfzeile

- **Links das Logo mit dem Namen der App,** als Link zur Startseite. Zeigt die Seite nur einen Teil davon, sagt ein Chip hinter dem Namen, welchen, damit man weiß, wo man ist: „Handbuch“, „Pakete“, „Lizenzen“ (`ba-site-brand`, `ba-site-brand__part`).
- **Rechts die Navigation,** auf jeder Seite dieselbe, mit Kennzeichnung der aktuellen Seite und in jeder App in dieser Reihenfolge: **Webseite**, **Handbuch**, **Videos**, **Pakete**, **Demo**, **Quellcode**. Webseite, Handbuch und Quellcode stehen immer darin, die anderen, wenn die App sie hat; eine Demo ist gewünscht, aber keine Pflicht.
- **Eine Unternavigation** sieht dort, wo eine Seite lang ist oder Teile hat, aus wie die unter „Webseite“ auf basis-app.de.
- **Am Ende, neben der Navigation, `DE | EN`** (`ba-site-language`): Die aktuelle Sprache ist hervorgehoben, die andere führt zur selben Seite, nicht zur Startseite.

#### Nebenseiten ohne eigene App

**Eine Nebenseite ohne eigene App,** etwa apt.basis-app.de, gilt als Teil von basis-app.de: Logo, „Webseite“, „Handbuch“ und „Vorführung“ führen dorthin, „Quellcode“ zum eigenen Repository. Der Chip nennt den Teil, ihre eigenen Seiten und Abschnitte stehen in der Unternavigation. Im Fuß steht „Diese Seite gehört zur Basis-App-Familie“. Nur basis-app.de selbst zählt im Fuß die Apps der Familie auf. `website()` baut beides mit `part`.

### Handbuch

Wer das Handbuch einer App kennt, findet sich im nächsten zurecht. `buildManual` macht das alles; die App sagt nur, welche Seite zu welchem Bereich gehört.

![Eine Seite des Handbuchs](../screenshots/website/manual-de.png)

![Die Startseite eines Handbuchs](../screenshots/website/manual-start-de.png)

- **Es heißt Handbuch,** auf Englisch „Manual“, an jeder Stelle. Nicht „Hilfe“, und nicht in der Navigation anders als auf der Seite.
- **Die Bereiche heißen überall gleich,** in dieser Reihenfolge: **Kennenlernen**, **Installieren**, **Benutzen**, **Verwalten**, **Wenn etwas klemmt**, **Mitmachen**. Eine App lässt weg, wofür sie keine Seite hat, und fügt keine eigenen hinzu. Ein Handbuch für Entwickler darf andere Bereiche haben, so wie das von basis-app.de.
- **Die Startseite** hat eine große Suche und für jeden Bereich eine Kachel mit seinen wichtigsten Seiten. Am Handy zeigt eine Kachel nur den Bereich.
- **Eine Leiste bleibt auf jeder anderen Seite oben stehen:** die Bereiche und die Suche. Links stehen die Seiten des offenen Bereichs, bei einem Handbuch mit bis zu 20 Seiten die aller Bereiche, und rechts „Auf dieser Seite“ mit den Überschriften. Am Handy treten „Inhalt“ und die Suche an die Stelle der Leiste.
- **Jedes Thema hat seine eigene Seite,** nicht eine lange Seite für alles. Der Text nutzt die Breite des Bildschirms, und ein Bild steht daneben.
- **Die Suche** findet Seiten, Überschriften und Text, ordnet die Treffer nach Bereichen und führt genau an die Stelle. Die Taste <kbd>/</kbd> springt ins Suchfeld. Nichts Getipptes verlässt den Browser.

#### Screenshots

Ein Handbuch zeigt die App. Jede Seite, die etwas auf dem Bildschirm erklärt, hat mindestens einen Screenshot davon; eine Seite über Befehle oder Gedanken braucht keinen.

- **Mit den Demo-Daten gemacht,** nie mit Daten echter Menschen, und mit der Version, die die Seite beschreibt. Ändert sich der Bildschirm, ändert sich das Bild im selben Pull Request.
- **In der Sprache der Seite:** Die deutsche Seite zeigt die deutsche Oberfläche.
- **Mit einer Beschreibung** (`![…](…)`), die sagt, was zu sehen ist. Ein Klick öffnet das Bild groß.

#### Videos

Eine App darf kurze Videos haben. Sie sind eine zusätzliche Hilfe: Keine App braucht sie, und nichts steht nur in einem Video.

- **Im Handbuch** steht ein Video dort, wo es hilft: ein Bild, das zur Datei führt, `[![Was es zeigt](vorschau.webp)](https://…/film.mp4)`. Auf GitHub bleibt es ein Bild mit Link. Mit der Seite lädt nur die Vorschau, das Video erst, wenn jemand es startet.
- **Die Übersicht aller Videos** ist [cdn.basis-app.de](https://cdn.basis-app.de/). Eine App mit Videos dort nimmt **Videos** in ihre Navigation auf, mit einem Link auf `https://cdn.basis-app.de/?app=<id>`.
- **Sie liegen auf eigenem Webspace,** nicht im Repository und nicht auf einer Plattform, die Besucher beobachtet. Wie Screenshots zeigen sie Demo-Daten und entstehen neu, wenn sich die App ändert.
- **Die App bringt das Skript mit, basis-app nimmt auf und lädt hoch,** mit jeder Version, in Deutsch und Englisch ([Videos](videos.de.md)). Ablago hat eigenen Webspace und eine eigene Aufnahme.

### Fußzeile

Das dunkle Band (`ba-site-footer`) auf jeder Seite: der Name der App, der Satz zur Familie, Handbuch, Quellcode, Lizenz, „Projekt unterstützen“ und immer **Impressum** und **Datenschutz,** in der Sprache der Seite. Beide Links führen zu den Seiten auf basis-app.de, die für alle Webseiten der Familie gelten; wann eine Webseite eine eigene Seite braucht, steht unter [Impressum und Datenschutz](legal-pages.de.md).

**Der Satz zur Familie** ist überall derselbe: „‹App› gehört zur [Basis-App-Familie](https://basis-app.de/).“ Der Link führt zu basis-app.de in der Sprache der Seite. Andere Apps nennt er nicht: Welche zur Familie gehören, steht auf basis-app.de, und eine Liste in jeder Fußzeile würde veralten.

### Bild für geteilte Links

Wer einen Link auf eine App teilt, im Chat oder in einem sozialen Netzwerk, schickt ein Bild mit. Es sieht in der ganzen Familie gleich aus: das Logo auf seiner eigenen Farbe, der Name, ein Satz, die Adresse der App und „Teil der Familie basis-app.de“.

![Das Bild von Ablago](../../website/social/pictures/ablago-de.png)

- **Alle Bilder entstehen in basis-app** und liegen an einer Stelle, auf Deutsch und Englisch: `https://basis-app.de/social/<id>-de.png` und `…-en.png`. Eine neue App bekommt ihren Eintrag in [`website/social/pictures.mjs`](../../website/social/pictures.mjs) und ihr Logo daneben; `node website/social/draw.mjs` zeichnet den Rest.
- **Die Webseite nennt ihr Bild** im Kopf jeder Seite, in der Sprache der Seite. Sie behält keine Kopie, darum erreicht ein neues Aussehen jede Webseite von selbst:

  ```html
  <meta property="og:type" content="website" />
  <meta property="og:title" content="Titel der Seite" />
  <meta property="og:description" content="Worum es auf der Seite geht" />
  <meta property="og:image" content="https://basis-app.de/social/ID-de.png" />
  <meta property="og:image:width" content="1280" />
  <meta property="og:image:height" content="640" />
  <meta name="twitter:card" content="summary_large_image" />
  ```

- **Auf GitHub wird das englische Bild von Hand hochgeladen:** Settings → General → Social preview → Edit → Upload an image, einmal für jedes Repository, auf das Leute geschickt werden: das der App, nicht die drumherum. Ändert sich das Bild, wird es neu hochgeladen. Einen Weg für Programme bietet GitHub nicht an.
- **Eine Webseite darf ein eigens gemachtes Bild behalten,** wie die Startseite von Ablago. Das Repository auf GitHub zeigt trotzdem das gemeinsame.

### Paketkatalog

Eine App mit Paketen zeigt sie so wie die anderen. Die Seiten macht `basis-registry website` ([Werkzeuge für Registries](../../packages/packages/README.de.md#werkzeuge-für-registries)); Kopf- und Fußzeile gibt die App ihnen über `website.frame` mit.

- **Finden:** Suche, Kategorien und was für den Anfang gut ist.
- **Vergleichen:** jede Version mit ihrem Datum und der Version der App, die sie braucht.
- **Ansehen:** Die Seite eines Pakets ist überall gleich aufgebaut: was es tut, was darin steckt, seine Rechte, wozu es passt, seine Änderungen.
- **Mitnehmen:** Jede Version lässt sich herunterladen, mehrere auch zusammen als eine Datei für eine App ohne Internet.

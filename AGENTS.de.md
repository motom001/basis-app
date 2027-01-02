# Arbeitsregeln der basis-app-Familie

Diese Regeln gelten in jedem Repository der Familie. Jede App verweist aus ihrer eigenen `AGENTS.md` hierher und ergänzt nur, was nur für sie gilt (Personas, Meilensteine, Prüfungen). Wo eine App etwas anderes sagt, gilt für diese App die App.

## Sprache

- Code, Commit-Nachrichten, Pull Requests und Doku auf **Englisch**. Deutsch ist die erste weitere Sprache: Jeder Text, den ein Mensch sieht, gibt es auch vollständig auf Deutsch.
- Mit Thomas wird **Deutsch** gesprochen.
- **Ein Wort je Sache,** gleich in jeder App: das [Wörterbuch](docs/glossary.de.md) (`docs/glossary.yml`) nennt zu jedem Wort Bedeutung, Deutsch und Englisch, wer ihm begegnet und ob es allgemeinverständlich oder ein Fachwort ist. Ein neues Wort in der Oberfläche kommt mit seinem Eintrag.

## Dokumentation

- **Beschreibe, wie es heute ist,** und warum: Was ist es, wofür ist es, wann braucht man es. Nicht, wie es dazu kam: keine Nummern von Issues oder Pull Requests in Überschriften oder Text, kein „übernommen aus“, „neu seit“ oder „früher“. Die Geschichte gehört in Änderungsliste, Commits und Issues.
- **Eine Architekturentscheidung zeigt das Zielbild und seine Gründe.** Verworfene Alternativen bleiben, wo sie das Warum erklären. Was nicht mehr gilt, wird in die heute gültige Entscheidung eingearbeitet; Nummer und Adresse funktionieren weiter.
- **Eine Grafik** hilft, wo Teile zusammenspielen oder etwas eine Reihenfolge hat. Die der Architekturentscheidungen zeichnet `scripts/adr-pictures.mjs`.
- **Das README eines Pakets** beginnt mit „Was steckt drin?“, „Wofür ist es?“ und „Wann brauchst du es?“, auf Englisch und Deutsch mit denselben Überschriften. In basis-app prüft ein Test das und die Issue-Nummern (`website/handbook/handbook.test.mjs`).
- **Jede App hat eine Webseite und veröffentlicht dort ihr Handbuch,** deutsch und englisch; GitHub Pages reicht. Die Webseite sagt, was die App ist, für wen und wie man sie bekommt. Ein Handbuch, das nur im Repository liegt, erreicht die Leute nicht, die die App benutzen.
- **Jedes Handbuch ist gleich aufgebaut und zeigt die App:** derselbe Name, dieselben Bereiche, die Suche an derselben Stelle und ein Screenshot auf jeder Seite, die etwas auf dem Bildschirm erklärt. Videos sind willkommen, aber keine Pflicht ([Handbuch](docs/guides/website-and-readme.de.md#handbuch)).
- **Die Webseite ist für Menschen, die die App kennenlernen und benutzen wollen, die README für die, die das Repository öffnen.** Die Webseite darf verspielt sein; die README ist sachlich, beginnt mit einem Satz, der sagt, was die App ist, und führt zur Webseite, bevor es technisch wird. Kopfzeile, Fußzeile, Katalog und Abzeichen sind überall gleich ([Webseite und README](docs/guides/website-and-readme.de.md)).
- **Jede Webseite hat Impressum und Datenschutz,** deutsch und englisch, verlinkt in der Fußzeile jeder Seite. Beides ist vorgegeben: auf die Seiten von basis-app.de verlinken, die für alle Webseiten der Familie gelten, und Thomas nicht nach Angaben oder Texten fragen ([Impressum und Datenschutz](docs/guides/legal-pages.de.md)). Eine App, die andere betreiben, nennt ihn nie als Betreiber.
- **Eine neue oder geänderte Regel bringt ihre Zeile in der [Prüfliste für Apps](docs/guides/app-audit.de.md)** im selben Pull Request mit.

## Commits und Pull Requests

- **Autor** jedes Commits ist ein Mensch (Thomas, `motom001`). Claude steht nur als Co-Autor da, mit genau einer Zeile am Ende: `Co-Authored-By: Claude …`.
- **Keine Session-Links** und keine anderen Verweise auf Claude-Sitzungen, Chats oder Artefakte: nicht in Commits, Pull Requests, Issues oder Code. Einzige Ausnahme ist die eine automatische Fußzeile „Generated with Claude Code“ am Ende einer PR-Beschreibung.
- Commit-Nachrichten folgen **Conventional Commits** (`feat:`, `fix:`, `docs:`, `chore:` …); Versionen und Änderungslisten entstehen daraus.
- **Squash-Merge** mit einer eigens geschriebenen Nachricht: kurze Zusammenfassung, genau **eine** `Co-Authored-By`-Zeile ganz unten, keine aneinandergehängten Einzel-Commits, keine doppelten Co-Autor-Zeilen.
- Pull Requests der Entwicklung (Claude) **dürfen nach grüner CI gemergt werden**, wenn diese Regeln erfüllt sind.
- **Wer zum ersten Mal beiträgt, stimmt einmalig** den [Bedingungen für Beiträge](docs/contributor-terms.de.md) zu (Apache-Lizenz 2.0 und Developer Certificate of Origin), mit einem Satz als Kommentar im Pull Request. Das gilt für die ganze Familie; bis dahin besteht das Gate nicht. Niemand stimmt für andere zu, und kein Thread mergt daran vorbei.
- **Branch-Namen** beginnen mit der Nummer oder den Nummern der Issues, die sie bearbeiten, dann ein paar Wörter: `50-workbench-frame`, `33-34-backup-recycle-bin`. Ein Branch ohne Issue nennt sein Thema (`docs-branch-names`). Keine erzeugten Namen wie `claude/project-thread-…`.
- **Der Zustand eines Pull Requests stimmt immer,** wie der Status eines Issues. **Entwurf:** noch nicht mergen, weil noch daran gearbeitet wird oder er auf etwas wartet. **Bereit („Ready for review“):** vollständig, darf gemergt werden, sobald die CI grün ist. Wer noch etwas ergänzen oder abwarten will, stellt ihn zuerst auf Entwurf zurück.
- **Jeder Entwurf sagt in einem Kommentar, warum:** warum er ein Entwurf ist, worauf er wartet (mit Link) und wer weitermacht. Ändert sich das, sagt es ein neuer Kommentar ([Zustand eines Pull Requests](docs/guides/issue-lifecycle.de.md#zustand-eines-pull-requests)).
- Kleine Änderungen zum selben Thema kommen in einen Pull Request.
- Pull Requests, die eine Oberfläche ändern, zeigen Bildschirmfotos mit Demodaten.

## Issues

- **Titel:** kurz und knackig, den Kern benennen („Spalten lassen sich nicht verschieben“, „Mit Home Assistant verbinden“).
- **Inhalt** in einer von zwei Formen:
  - „Als <Persona> habe ich <Bedarf oder Problem>, damit ich <…>, und dabei ist mir <…> wichtig.“
  - „Als <Persona> wünsche ich mir <…>, damit ich <…>.“
- **Immer taggen:** Persona, Art, Umfang (bei Fehlern auch Schwere), Meilenstein und den GitHub-Issue-Typ (`Feature`, `Bug`, `Task`). Die Familie teilt einen Label-Satz (`.github/labels.yml` der basis-app); die eigene Datei jeder App ergänzt ihre Personas und Pakete. `type`, `size`, `severity` und `status` behalten je ein Label, und ein wöchentliches Sammel-Issue listet, was fehlt (`docs/guides/ci.de.md`, „Labels“).
- **Lebenslauf:** der Issue-Status von GitHub, keine Labels: Draft (neu, Refinement, keine Pull Requests) → Backlog (freigegeben; Collaborators, oder ein Thread, wenn Thomas dort „freigegeben“ sagt) → Todo (ein Thread hat es übernommen) → In progress (Entwurfs-Pull-Request mit `Closes #n`) → In review (bereit zur Prüfung) → Done (Merge) oder Not planned. Den Status setzt immer der Thread selbst ([Lebenslauf eines Issues](docs/guides/issue-lifecycle.de.md), [CONTRIBUTING.de.md](CONTRIBUTING.de.md)).
- **Nichts bleibt liegen.** Ein offenes Issue ist etwas, das kaputt ist oder gebaut wird; eine Idee oder ein Konzept ist eine Diskussion. Ein Issue, zu dem 90 Tage lang nichts gesagt wurde, wird gebaut, in die Diskussionen verschoben oder als „Not planned“ geschlossen, und eines mit `status:deferred` sagt, wann wieder darauf geschaut wird. Ein Pull Request, zu dem 14 Tage lang nichts gesagt wurde, wird fertiggestellt oder mit Begründung geschlossen.

## Diskussionen

In jedem Repository sind die Diskussionen von GitHub an. Dort steht, was noch keine Arbeit ist, damit die Issues nur zeigen, was gebaut werden soll:

- **Ideen und Konzepte,** an denen noch niemand baut, kommen in die Kategorie **Ideas**, von außen genauso wie von uns. Soll eine Idee gebaut werden, wird daraus ein Issue, das die Diskussion verlinkt, und ein Kommentar in der Diskussion nennt das Issue ([von der Idee zum Issue](docs/guides/issue-lifecycle.de.md#vor-dem-issue-ideen-und-konzepte)).
- **Wer eine App nutzt,** erzählt es unter **Show and tell**: seit wann, mit welcher Version, worauf sie läuft und wie sie installiert wurde. Alles dort ist freiwillig; eine App sendet solche Angaben nie von selbst.
- **Überall dieselben Formulare,** deutsch und englisch. Die Vorgaben für alle Repositories liegen in [motom001/.github](https://github.com/motom001/.github). Eine App bringt ihre eigenen beiden Formulare mit (`.github/DISCUSSION_TEMPLATE/ideas.yml` und `show-and-tell.yml`, der Starter schreibt sie), mit ihrem Namen, ihren Personas und ihren Veröffentlichungswegen, und darf mehr fragen.

## Personas

Jede Funktion und jedes Issue beginnt bei einer Persona der App: wer es braucht, in welcher Lage. Jede App führt ihre Personas in ihrer eigenen Doku (Ablago: `motom001/dms-grundlagen/personas`, DomusVox: `docs/concept/02-personas-use-cases.md`).

## Releases

Releases laufen automatisch in drei Kanälen:

- `next`: bei jedem Merge (oder nächtlich gebündelt),
- `beta`: wöchentlich, der Release-PR wird automatisch gemergt, sobald seine Prüfungen grün sind,
- `latest`: nach mindestens 7 Tagen ohne kritischen Fehler.

Versionen und Änderungslisten entstehen aus den Commits: Feature-PRs **erhöhen keine Versionen** und ändern kein `CHANGELOG.md`; das macht der wöchentliche Release-PR (basis-app: `docs/guides/ci.de.md`, „Releases“).

**So zählen Versionen,** solange die App keinen eigenen Weg wählt und ihn in ihrer `AGENTS.md` nennt:

- Eine neue App beginnt bei `0.1.0`. Ein Release nur mit Fehlerbehebungen erhöht die letzte Zahl (`0.1.1`), eines mit einer neuen Funktion die mittlere (`0.2.0`). Vor `1.0.0` erhöht auch eine unverträgliche Änderung die mittlere Zahl, danach die erste. `1.0.0` entscheidet ein Mensch: Die App taugt für jeden Tag.
- **Mit jedem Release steigt die Zahl,** welchen Weg die App auch wählt. Keine App bleibt bei ihrer ersten Version stehen, während sich dahinter nur der Commit ändert.
- Ein Build zwischen zwei Releases zeigt das letzte Release und einen kurzen Commit (`0.4.0+1a2b3c4`), ein Image des Kanals `next` die Version, die ihm `image.yml` gibt. Einen ganzen Commit sieht niemand.

**Debian-Pakete kommen über eine Adresse.** Eine App, die eines hat, legt ihre `.deb`-Dateien für amd64 und arm64 an ihr Release und steht in [basis-app-apt](https://github.com/motom001/basis-app-apt) (`https://apt.basis-app.de`). So trägt man für alle Apps eine Adresse und einen Schlüssel ein. Gebaut werden sie mit dem [gemeinsamen Werkzeug](docs/guides/debian-package.de.md), das jedes Paket ausprobiert, bevor es jemand bekommt; nur eine App mit eigenem Datenbankserver hat einen eigenen Paketbau. Keine App baut ein eigenes apt-Archiv; das Handbuch nennt die gemeinsame Adresse ([so kommt eine App hinein](https://github.com/motom001/basis-app-apt/blob/main/docs/add-an-app.de.md)).

**Auch Home Assistant bekommt die Apps über eine Adresse.** Eine App, die es dort gibt, hat ihre Beschreibung in [homeassistant-apps](https://github.com/motom001/homeassistant-apps) und nirgends sonst; Code und Image bleiben bei der App ([so kommt eine App hinein](https://github.com/motom001/homeassistant-apps/blob/main/docs/add-an-app.de.md)).

**Keine App muss einen dieser Wege anbieten,** aber was sie anbietet, läuft über die gemeinsame Stelle. Ein weiterer Weg, etwa ein anderer Store oder ein anderes Paketformat, wird zuerst mit Thomas besprochen, damit auch er eine gemeinsame Stelle bekommt.

**Jeder Weg zur Installation, den Webseite oder README nennen, funktioniert** und führt zur selben aktuellen Version. Ein Weg, den niemand pflegt, kommt heraus.

## Niemals personenbezogene Daten

Keine echten Adressen, Namen, Fotos, Grundrisse, Scans, Geräte-IDs, Tokens oder Schlüssel: nicht in Code, Issues, Bildschirmfotos, Beispielen oder Testdaten. Erfundene Daten verwenden (Ablagos Demodaten, DomusVox' Demohaus).

## Kosten

Kein zusätzliches Geld. Die Repositories bleiben öffentlich, damit die GitHub-Actions-Minuten frei sind; die CI bleibt schlank (überholte Läufe abbrechen, Code-Prüfungen bei reinen Doku-Änderungen überspringen).

## CI

Alle Repositories der Familie teilen sich dieselben Runner. Ein Push, der viele Jobs startet, lässt alle warten, deshalb folgt die CI einem Job-Budget:

- **Ein Gate.** Jedes Repository verlangt nur die Prüfungen, die sich immer melden: `CI / Gate` und `Title / Conventional Commits`. Ein übersprungener Job zählt als bestanden, so warten reine Doku-PRs nie ewig. Das Ruleset liegt als Code in `.github/rulesets/`.
- **Entwürfe bekommen nur die schnellen Prüfungen.** Langsame Jobs (Browser-Engines, Benchmarks, Journeys, Vorschau-Images) laufen erst, wenn ein Pull Request „ready“ ist, das Label `preview` trägt, oder auf main. Wo ein Repository `checks-on-draft: false` setzt (Basis-App, CustosHome), laufen bei Entwürfen nur die Issue-Prüfung, alle anderen Jobs warten auf „Ready for review“; ein Pull Request, dessen Issue noch auf Draft steht, geht zurück in den Entwurf ([Lebenslauf eines Issues](docs/guides/issue-lifecycle.de.md), „CI“).
- **Ein neuer Push bricht den alten Lauf ab.** Jeder Workflow hat `concurrency`, gruppiert nach PR-Nummer (`${{ github.workflow }}-${{ github.event.pull_request.number || github.ref }}`), mit `cancel-in-progress: true`, auch bei Label-Ereignissen. Nur das Veröffentlichen bricht nie ab.
- **Gemeinsame Workflows, keine Kopien.** Die Apps rufen die wiederverwendbaren Workflows der basis-app auf (`node-ci.yml`, `pr-title.yml`, `registry.yml`), statt sie zu kopieren; ein CI-Fix wird einmal in der basis-app gemacht (`docs/guides/ci.de.md`).
- **Angeheftete Workflows, nie `@main`.** Die basis-app veröffentlicht ihre wiederverwendbaren Workflows mit ihrem wöchentlichen Release (Tag `workflows/v1.2.0`, release-please). Eine App heftet jeden Aufruf eines Workflows der basis-app und jede Action an den vollen Commit, mit dem Tag als Kommentar (`uses: motom001/basis-app/.github/workflows/node-ci.yml@<commit> # workflows/v1.2.0`); Dependabot (`github-actions`, wöchentlich, gruppiert, 7 Tage Wartezeit) hebt die Pins an. Was ein Workflow aus der basis-app lädt (Skripte, die `oxlint.json` der Familie, Labels), kommt aus dem Commit, mit dem er aufgerufen wurde (`job.workflow_sha`), nie aus `main`. Für einen Sicherheits-Fix macht die basis-app ein Release dazwischen, und die Apps heben ihre Pins sofort an. Die eigenen Aufrufe der basis-app nutzen die lokalen Dateien (`./.github/workflows/...`). Einzelheiten: `docs/guides/ci.de.md`, „Angeheftete Workflows“.
- **PR-Titel folgen Conventional Commits**, auch bei Dependabot (Präfix `chore` oder `ci`, gruppiert, 7 Tage Wartezeit, höchstens 3 offene Pull Requests).
- **Audit-Ausnahmen laufen ab.** `npm audit` schlägt bei hohen Meldungen fehl. Eine Meldung, die nicht zutrifft, kommt mit Begründung und Enddatum (`until`) in `.github/audit-exceptions.json`; läuft sie ab, schlägt die CI fehl, bis jemand wieder hinschaut.
- **Code Scanning hat keine offenen Funde,** egal welcher Stufe. Jeder ist behoben oder auf GitHub mit einer Begründung geschlossen, die für genau diese Stelle gilt; eine Lücke in etwas, das das Image mitbringt, wartet höchstens auf das nächste Basis-Image, und die Begründung sagt das.
- **Code wird gelintet.** oxlint läuft in `node-ci.yml` (Job „Lint“) mit den Regeln der Familie aus `@basis-app/tooling`, sofern ein Repository keine eigene `.oxlintrc.json` mitbringt (die nur darauf aufbauen soll, `extends`); eine Ausnahme im Code nennt Regel und Grund (`docs/guides/ci.de.md`). Auch Workflow-Dateien und Dockerfiles werden geprüft (actionlint mit shellcheck, hadolint; Job „Workflows and Dockerfiles“).
- **Images stehen auf der freigegebenen Grundlage.** Eine App baut die letzte Stufe ihres Images auf `ghcr.io/motom001/basis-app-node`, mit festem Prüfwert, und führt kein eigenes `apk upgrade` aus. Was sie unter GPL, LGPL oder MPL hinzufügt, steht als Programm oder Systembibliothek neben der App und bekommt eine Begründung in `.github/image-licenses.json`; AGPL, SSPL, BUSL und Ähnliches kommen nie hinein (`docs/guides/licenses.de.md`).
- **Lizenzen werden geprüft.** Jedes Paket in `package-lock.json`, für Laufzeit und Build, muss eine Lizenz tragen, die zu Apache-2.0 passt (Job „Licenses“ in `node-ci.yml`); eines, das nicht passt, kommt mit seiner Lizenz und einer Begründung in `.github/license-exceptions.json`. Releases tragen eine SBOM (CycloneDX und SPDX) und eine Lizenzübersicht, Images eine SBOM-Attestierung (`docs/guides/licenses.de.md`).
- Jeder Job hat ein `timeout-minutes`; Actions sind auf einen Commit festgelegt.

## Betrieb und Sicherheit

Diese Grundsätze gelten für jede App der Familie; Ablago hat sie mitgebracht, CustosHome folgt ihnen.

- **Nie als root.** Im Container wird root nur im ersten Moment des Starts gebraucht: Benutzer für den Datenordner finden, übergeben, was root gehört, die Gruppen gemounteter Sockets dazunehmen, root endgültig abgeben. Die App selbst läuft als Benutzer ohne Rechte und ohne Capabilities (`startAsDataOwner` aus `@basis-app/server`, `docs/guides/server.de.md`, „Container-Start“).
- **Nichts von Hand einstellen.** Kein PUID/PGID, keine Gruppen-IDs, kein `chmod 777`: Der Container liest Besitzer und Gruppen an dem ab, was gemountet ist. Kann er trotzdem nicht schreiben, nennt das Protokoll Ordner, IDs und Abhilfe.
- **Eigene Benutzer für das, was im Auftrag anderer läuft,** wo die Plattform es erlaubt: Paket-Läufer, Dokumentwerkzeuge und andere Helfer laufen unter einem eigenen Benutzer, getrennt von der App, mit Grenzen für Speicher, Zeit und Dateien (Ablago: `ablago-werkzeug`, 61000). Code im Prozess der App selbst (WASM in Worker-Threads) hält stattdessen seine Sandbox getrennt.
- **Die Compose-Datei erlaubt nur, was der Start braucht:** `cap_drop: [ALL]`, `cap_add: [SETUID, SETGID, CHOWN]`, `no-new-privileges`, `read_only` mit tmpfs für `/tmp` und nur die Ports, die Menschen brauchen.
- **Kein Netz gilt als sicher.** Eine App kann nicht sicher feststellen, ob eine Anfrage aus dem lokalen Netz kommt. Sie behandelt deshalb jede so, als käme sie aus dem Internet. Anmeldung und Rechte schützen überall gleich; keine Regel und keine neue Funktion vertraut einer Adresse, weil sie lokal aussieht. Eine Adresse darf nur **schließen**: etwas ablehnen oder nur zu Hause anbieten, zusätzlich zu der Anmeldung oder dem Code, die überall verlangt werden. Sie **öffnet** nie etwas. So gilt der Notfallcode nur zu Hause, solange der Admin das Internet nicht erlaubt, und verlangt wird er auch dort.
- **Befähigen statt gängeln.** Wie eine App erreichbar ist und abgesichert wird, entscheidet der Admin. Eine App darf ihren Port öffnen; sie erklärt und gibt Hinweise, aber sie verlangt keine Absicherung und kontrolliert sie nicht.
- **Das Handbuch sagt, wie man die App sicher betreibt.** Jede App hat dafür eine Seite für ihren Admin, deutsch und englisch: was die App und jedes ihrer Werkzeuge darf, welche Daten darin liegen und wo, wie sie verarbeitet und wohin sie weitergegeben werden, und worum sich der Admin kümmern sollte: Zugriff von außen, Anmeldung, Updates und eine Datensicherung, die auch an einem separaten Ort liegt. Die Startvorlage legt die Seite als `docs/run-safely.de.md` an.
- **Das Image sagt, wer es ist.** Jede App setzt in ihrem Dockerfile neben Titel und Quelle die Etiketten `de.basis-app.schema` und `de.basis-app.id`, damit andere sie mit ihrem Namen zeigen, ohne eine Liste zu pflegen. Sie dienen nur zum Anzeigen und Sortieren, nie für Rechte oder Vertrauen (`docs/guides/container-labels.de.md`).
- **Variablen tragen das Präfix der App** (`CUSTOSHOME_`, `ABLAGO_` …), und keine ist Pflicht; alte Namen gehen übergangsweise mit Warnung.
- **Ein Update verliert nichts.** Wer von einem älteren Release kommt, startet das neue Image mit demselben Datenordner, und alles ist da; nötige Zwischenschritte stehen in den Release-Notizen.
- **Schnell im üblichen Gebrauch.** Jede App sagt bei ihren Personas, wie sie üblicherweise genutzt wird: wie viele Einträge ihrer wichtigsten Arten, Personen und Geräte ein gewöhnlicher Haushalt oder ein Büro hat und wie viele ein großer. Mit dem großen öffnet sie ihre Listen und beantwortet ihre Suche auf einem gewöhnlichen Heimserver in etwa einer Sekunde.
- **Eine Sicherheitslücke bleibt vertraulich, bis die Korrektur draußen ist,** und die Korrektur geht den [Weg einer Sicherheitskorrektur](docs/guides/issue-lifecycle.de.md#eine-sicherheitskorrektur), auch wenn gerade niemand einen privaten Entwurf auf GitHub anlegen darf.
- Pakete für Windows oder andere Plattformen folgen diesen Grundsätzen sinngemäß: ein Dienstkonto ohne Admin-Rechte, Daten nur im eigenen Ordner.

## Was jede App hat

Wer eine App kennt, findet sich in der nächsten zurecht. Diese Teile sind überall gleich, der Starter (`npm create @basis-app`) schreibt sie, und eine App, die einen davon weglässt, begründet das in ihrer eigenen `AGENTS.md`:

- **Zwei Orte: Arbeitsbereich und Werkbank.** Im Arbeitsbereich arbeiten die Leute jeden Tag; die App nennt ihn, wie es passt (Ablago: Ablage; anderswo Dashboard, Räume …). In der Werkbank wird die App betrieben, und sie heißt in jeder App **Werkbank** (englisch **Workbench**). Beide stehen nebeneinander in der Kopfleiste; wer nichts verwaltet, sieht nur den Arbeitsbereich. Eine App hat nie nur eine Werkbank.
- **Der Arbeitsbereich hat mindestens zwei Spalten,** besser drei: Ansichten, Liste, das Gewählte (`WorkArea`).
- **Alles geht auch auf dem Handy:** ab 320 Pixeln Breite, mit mindestens 44 × 44 Pixeln für alles zum Antippen und ohne etwas, das nur beim Darüberfahren erscheint ([kleine Bildschirme](website/handbook/pages/small-screens.de.md)).
- **Mein Konto ist ein Fenster** über der Seite, auf der man gerade war, mit allen Gruppen (`MyAccountDialog`), geöffnet über den Namen oben rechts. Keine eigene Seite der App dafür.
- **Ein kleines rundes Bild beim Namen** oben rechts: das, was man in Mein Konto gewählt hat, sonst die Initialen.
- **Ein eigenes Logo,** nicht der Platzhalter der Startvorlage: in der App, auf der Anmeldeseite, im Browser-Tab, auf der Webseite und in der README, dazu als Datei im Repository ([Logo](docs/guides/logo.de.md)).
- **„Fehler melden“ und „Über ‹App›“ im Menü unter dem Namen,** als letzte Einträge über „Abmelden“ (`report` und `about` der Kopfleiste, `ReportDialog`, `AboutDialog`). „Über“ ist ein kleines Fenster mit Logo, Version, Lizenz, Quellcode, Handbuch, Neuerungen und „Projekt unterstützen“. Das Melden und der Bereich „Gemeldete Fehler“ der Werkbank gehören zusammen: Eine App hat beides oder keines. Ein Formular, das niemand liest, nützt so wenig wie eine Liste, in die niemand etwas melden kann (`errorsArea`).
- **Die Werkbank bringt die Standardbereiche mit:** Benutzer mit dem Anmeldeschutz, Region, Sprachen, Designs, Protokollierung, Protokoll, Fehler, Wartungsmodus, Systemzustand und Versionen (`standardAreas`). Die App sagt zu jedem, ob er von Anfang an zu sehen oder ausgeblendet ist. Was nur wenige brauchen, blendest du aus, statt es wegzulassen: Einen ausgeblendeten Bereich findet die Suche, und ein Klick zeigt ihn. Weg fällt nur, was in der App nicht funktionieren kann, etwa Benutzer in einer App ohne Konten.
- **Die Werkbank hat ihre Suche** in der Kopfleiste, oben in der Mitte: Bereiche, die Einstellungen auf ihren Seiten mit ihren Werten, was die App ergänzt, und **das Handbuch** (`useWorkbenchSearch`; der Server bereitet es mit `search` von `createWorkbenchServer` vor).
- **Die Startseite ist ab der ersten Sekunde des Containers da,** egal wie lange die App noch braucht, zum Beispiel für ihre Datenbank. Sie sagt verständlich, was gerade geschieht, und führt von selbst weiter: beim ersten Start zum Einrichtungsassistenten, sonst in die App. Niemand muss ins Protokoll schauen (`listenEarly`, [Startseite](docs/guides/status.de.md)).
- **Der erste Start ist ein Einrichtungsassistent im Browser:** Solange eine App kein Konto hat, führt jede Seite dorthin; er fragt nach der Sprache und dem eigenen Konto, dazu, was die App braucht, und meldet am Ende an (`FirstSetup`). Kein vorab angelegtes Konto, kein Passwort im Protokoll, kein Einrichtungscode: Wer die frische App zuerst öffnet, richtet sie ein. Das sagen der Assistent und das Handbuch. Thomas hat dieses Risiko abgewogen und nimmt es bewusst in Kauf: Das ist entschieden, also frag ihn nicht erneut danach und bau keinen Code und keine andere Hürde ein. Gibt es ein Konto, ist der Assistent für immer geschlossen. Die README und wer eine neue App übergibt, sagen „Adresse öffnen und einrichten“, nie „schau ins Protokoll“.
- **Passkeys** sind überall dabei, wo sich Leute anmelden, neben Passwort und zweitem Faktor.
- **Der Anmeldeschutz gehört zu den Benutzern.** Eine App mit Benutzerkonten hat neben **Benutzer** auch den Bereich **Anmeldeschutz** (englisch **Sign-in protection**), mit allen Teilen: wie viele Fehlversuche erlaubt sind, was nie gesperrt wird, ein zweiter Faktor oder ein Passkey als Pflicht, die Anmeldung über einen Anbieter (OpenID Connect) und die gesperrten Anmeldungen mit „Freigeben“. Der Notfallzugang ist Sache der App.
- **Die Kachel „Version“** in der Übersicht führt zum Bereich Versionen, wo die App nach neueren sucht.
- **Das Protokoll erzählt den normalen Ablauf,** nicht nur Warnungen: Eine App schreibt so viel, wie später hilft zu verstehen, was passiert ist, jede Änderung und jede Arbeit im Hintergrund als `info`, einzelne Schritte als `debug`, nie Geheimnisse ([was ins Protokoll gehört](docs/guides/build-an-app.de.md#was-ins-protokoll-gehört)). Im Bereich Protokollierung wählt der Admin, wie viel aufgehoben wird, wo, wie lange und ob es an einen Log-Server geht (`startLog`, `logRequests`, `auditToLog`, `LOGGING_AREA`).
- **Systemzustand in der Werkbank:** CPU, Arbeitsspeicher und Netzwerk des Containers mit der letzten Stunde, der ganze Server, soweit der Container ihn sieht, die laufenden Prozesse und wie voll die Ordner der App und die eingebundenen sind (`createSystemHealth`, `HealthPage`).
- **„Projekt unterstützen“** steht links unten, im Arbeitsbereich und in der Werkbank, und in „Über ‹App›“: ein ruhiger Link, keine Nachfrage und keine Erinnerung. In den Apps der Familie führt er zu `https://github.com/sponsors/motom001`. Auch ihre Repositories zeigen das, ob App, Registry oder Webseite: der Knopf „Sponsor“ und ein Abzeichen in der README.

So baut man sie: `docs/guides/build-an-app.de.md`, „Was jede App hat“.

## Gemeinsame Grundlage

Was mehr als eine App braucht (Bausteine, dreispaltige Ansicht, Werkbank, Konten, Sicherung …), kommt als Paket in `basis-app`, nicht in eine App. Eine Korrektur dort erreicht jede App über eine neue Version; Code wird nie zwischen den Apps kopiert.

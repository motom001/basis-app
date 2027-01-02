# Lebenslauf eines Issues

[English](issue-lifecycle.md) · **Deutsch**

Jedes Issue in jedem Repository der Familie trägt den eigenen **Issue-Status** von GitHub, das Feld oben am Issue (keine Labels). So sieht jeder auf einen Blick, was noch ausgearbeitet wird, was freigegeben ist, was gerade gebaut wird und was nur noch angesehen werden muss.

| Status      | Bedeutung                                                          | Wer setzt ihn                                                                                                     |
| ----------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Draft       | Neu, wird noch ausgearbeitet (Refinement). Keine Pull Requests.    | Jedes neue Issue startet hier.                                                                                    |
| Backlog     | Freigegeben und umsetzbar.                                         | Nur Collaborators. Sagt Thomas in einem Thread „freigegeben“, „umsetzen“ oder „ins Backlog“, setzt der Thread es. |
| Todo        | Ein Thread hat das Issue übernommen und plant.                     | Der Thread beim Übernehmen.                                                                                       |
| In progress | Wird gebaut.                                                       | Der Thread, wenn er den Pull Request als Entwurf mit `Closes #n` öffnet.                                          |
| In review   | Fertig, wartet auf CI, Review oder die Bestätigung des Erstellers. | Der Thread, wenn er den Pull Request auf „Ready for review“ stellt.                                               |
| Done        | Zusammengeführt.                                                   | GitHub beim Merge.                                                                                                |
| Not planned | Verworfen.                                                         | Der Maintainer beim Schließen.                                                                                    |

GitHub verschiebt den Status bei Pull Requests, die über die API angelegt werden, nicht zuverlässig selbst, deshalb setzt ihn immer der Thread.

## Vor dem Issue: Ideen und Konzepte

Eine Idee oder ein Konzept, an dem noch niemand baut, ist eine Diskussion in der Kategorie **Ideas** des Repositorys, kein Issue ([Regel](../../AGENTS.de.md#diskussionen)). Dort kann sie wachsen: wer sie braucht, ihre Bausteine, die offenen Fragen.

1. **Sie soll gebaut werden:** ein Issue in der üblichen Form anlegen, das die Diskussion verlinkt. Es startet wie jedes andere in Draft.
2. **Das Issue nennen,** in einem Kommentar in der Diskussion, damit alle, die der Idee folgen, die Arbeit finden.
3. **Aus einem Konzept mit mehreren Teilen** dürfen mehrere Issues werden, die alle dieselbe Diskussion verlinken.

Was klar und klein genug zum Bauen ist, kommt direkt in ein Issue, ebenso alles, was kaputt ist.

## Regeln

- **Ein Pull Request nennt seine Issues** mit `Closes #n` in der Beschreibung, ein Schlüsselwort je Issue, und sein Branch beginnt mit ihren Nummern (`12-kurzes-thema`, `33-34-zwei-issues`). Jeder Pull Request wird **zuerst als Entwurf** geöffnet.
- **Ein Pull Request je Issue ist die Regel;** kleine Issues zum selben Thema dürfen sich einen teilen (AGENTS.md, „Commits und Pull Requests“).
- Ein Issue, das ein zusammengeführter Pull Request nur zum Teil erledigt, bleibt offen und In progress, und der Pull Request sagt, was noch fehlt.
- Zwei Labels sagen, warum ein freigegebenes Issue noch wartet: `status:needs-decision` (eine Frage an den Maintainer, als Kommentar) und `status:deferred` (bewusst zurückgestellt).

## Zustand eines Pull Requests

Wer einen Pull Request ansieht, ob Mensch oder Thread eines anderen Projekts, muss ohne Nachfrage sehen, ob er gemergt werden darf. Wer ihn geöffnet hat, hält den Zustand die ganze Zeit aktuell:

| Zustand          | Bedeutung                                                              | Status des Issues |
| ---------------- | ---------------------------------------------------------------------- | ----------------- |
| Entwurf (Draft)  | Nicht mergen: Es wird noch daran gearbeitet, oder er wartet auf etwas. | In progress       |
| Ready for review | Vollständig. Wer mergen darf, darf es tun, sobald die CI grün ist.     | In review         |

- **Jeder Entwurf hat einen Kommentar mit der Begründung,** geschrieben beim Öffnen oder beim Zurückstellen: warum er ein Entwurf ist, worauf er wartet (mit Link auf das Issue, den Pull Request oder die Frage) und wer weitermacht. Die Beschreibung reicht dafür nicht, denn sie sagt, was die Änderung tut.
- **Ändert sich der Grund,** sagt es ein neuer Kommentar. Es gilt immer der neueste.
- **Es soll noch etwas dazukommen oder abgewartet werden?** Dann zuerst den Pull Request auf Entwurf und sein Issue auf In progress zurückstellen, auch wenn die CI grün und der Code fertig ist.
- **Vor „Ready for review“** ist nichts mehr offen, was in den Kommentaren steht.
- **Vor dem Mergen eines fremden Pull Requests** die Kommentare lesen. Ein Entwurf wird nie gemergt; fehlt die Begründung, dort nachfragen.

Ein Kommentar darf so kurz sein (auf GitHub auf Englisch):

> Draft: the code is finished, but the package needs one more field for the port. Waits for #n (the port in the manifest). The thread of CustosHome goes on with it.

## Eine Sicherheitskorrektur

Eine Lücke, die vor ihrer Korrektur bekannt wird, hilft den Falschen. Sie geht deshalb nicht den üblichen Weg:

1. **Nur vertraulich.** Sie wird über „Report a vulnerability“ gemeldet ([Sicherheitsrichtlinie](../../SECURITY.de.md#eine-sicherheitslücke-melden)). Wer das nicht darf, sagt es dem Maintainer direkt. Es gibt kein Issue, und nichts davon steht in einem Kommentar oder einem Branch-Namen. Nur der vertrauliche Bericht einer [App-Prüfung](app-audit.de.md#der-bericht) nennt sie.
2. **Die Korrektur und ihren Test lokal schreiben** und dort alle Prüfungen laufen lassen. Gepusht wird erst, wenn sie fertig ist.
3. **Der Maintainer wählt den Weg nach draußen:**
   - **Ein privater Entwurf:** ein Advisory im Entwurf mit seinem temporären privaten Fork. Er passt, wenn mehrere an der Korrektur arbeiten oder sie Tage braucht. Dort läuft keine CI, es zählen also die Prüfungen aus Schritt 2, und mergen kann nur ein Admin des Repositorys.
   - **Ein kurzer öffentlicher Pull Request:** wenn die Korrektur vollständig ist und sofort veröffentlicht werden kann. Das ist auch der Weg, wenn der vorhandene Zugang keinen privaten Entwurf anlegen darf; dafür wird kein Zugang erweitert. Titel, Beschreibung, Commits und Test sagen wahrheitsgemäß, was der Code jetzt tut, aber nicht, welche Lücke es gab oder wie man sie ausnutzt. Er wird gleich als „Ready for review“ geöffnet, ohne Issue, gemergt, sobald die CI grün ist, und sofort veröffentlicht: Ab dem Push kann jeder die Änderung lesen.
   - **Eine kritische Lücke ohne vollständige Korrektur** wartet auf den privaten Entwurf. Nichts halb Fertiges wird öffentlich.
4. **Danach offen sagen.** Ist das Release draußen, nennen seine Notizen die Lücke und die Version, auf die man aktualisieren soll, und der Maintainer veröffentlicht das Advisory, falls es eines gibt.

## Issues von außen

Hat jemand außerhalb des Teams das Issue gemeldet, heißt ein Merge: Es ist **gebaut**, aber noch nicht **erledigt**. Erledigt ist es, wenn es beim Ersteller funktioniert. Danach fragt der Workflow `confirmation.yml` ([CI-Anleitung](ci.de.md#beim-ersteller-nachfragen)).

1. Der Pull Request trägt wie immer `Closes #n`. Nach dem Merge öffnet der Workflow das Issue wieder: In review, Label `confirmation:open`.
2. Ist die Version dort angekommen, wo der Ersteller sie bekommt (zum Beispiel in einem App-Katalog, nicht schon beim Release), setzt der Maintainer das Label `confirmation:asked`. Der Bot fragt den Ersteller und nennt die erste Version, deren Release-Notiz das Issue erwähnt. Erst ab da läuft die Frist.
3. Der Ersteller antwortet mit einer Zahl: **1** gelöst, **2** gelöst und etwas Neues aufgefallen, **3** nicht gelöst oder Folgeprobleme. Bei 1 und 2 schließt der Bot das Issue, bei 3 geht es zurück ins Backlog. Jede andere Antwort hält die Frist an, und der Maintainer entscheidet.
4. Ohne Antwort erinnert der Bot nach **11 Tagen** und schließt nach **14 Tagen**.

**Sprache:** Der Bot schreibt Deutsch, wenn das Label `language:german` gesetzt ist, sonst Englisch. Wer ein deutsches Issue zuerst ansieht, setzt das Label.

Wird ein solches Issue von Hand oder als Not planned geschlossen, gilt das: Der Bot fragt nicht nach.

## CI

Der wiederverwendbare `node-ci.yml` beginnt mit einem leichten Job **Issues**: Er liest die mit `Closes #n` verknüpften Issues. Steht eines noch auf Draft, stellt er den Pull Request auf Entwurf zurück, sagt in einem Kommentar warum und schlägt fehl. Alle anderen Jobs warten auf ihn. Mit `checks-on-draft: false` (Basis-App und CustosHome) laufen die schweren Jobs bei Entwurfs-Pull-Requests gar nicht; sie starten erst bei „Ready for review“, so entstehen keine sinnlosen Läufe. Der Aufrufer gibt dafür `issues: read` und `pull-requests: write` (Vorlage im Kopf von `node-ci.yml`).

## Aus Skripten und für Agenten

```sh
gh api -X PATCH repos/<owner>/<repo>/issues/<n> -f status="Backlog"   # setzen
gh api repos/<owner>/<repo>/issues/<n> --jq .status                    # lesen
gh api repos/<owner>/<repo>/planning-statuses                          # erlaubte Werte
```

Done oder Not planned schließt das Issue; ein offener Status an einem geschlossenen Issue öffnet es wieder, also das Issue vorher lesen.

## Issue-Typ

Neben den Labels trägt jedes Issue einen GitHub-**Issue-Typ**: `Feature` (eine neue Fähigkeit für eine Persona, Label `type:feature`), `Bug` (etwas funktioniert nicht wie beschrieben, eine Sicherheitslücke mit Schwere; `type:bug`, `type:security`) oder `Task` (Doku, Build, CI, Abhängigkeiten, Härtung; `type:docs`, `type:chore`, `type:security`). Die `type:*`-Labels bleiben für die feinere Einteilung.

# Lebenslauf eines Issues

[English](issue-lifecycle.md) · **Deutsch**

Jedes Issue in jedem Repository der Familie trägt den eigenen **Issue-Status** von GitHub, das Feld oben am Issue (keine Labels). So sieht jeder auf einen Blick, was noch ausgearbeitet wird, was freigegeben ist, was gerade gebaut wird und was nur noch angesehen werden muss.

| Status      | Bedeutung                                                       | Wer setzt ihn                                                                                                     |
| ----------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Draft       | Neu, wird noch ausgearbeitet (Refinement). Keine Pull Requests. | Jedes neue Issue startet hier.                                                                                    |
| Backlog     | Freigegeben und umsetzbar.                                      | Nur Collaborators. Sagt Thomas in einem Thread „freigegeben“, „umsetzen“ oder „ins Backlog“, setzt der Thread es. |
| Todo        | Ein Thread hat das Issue übernommen und plant.                  | Der Thread beim Übernehmen.                                                                                       |
| In progress | Wird gebaut.                                                    | Der Thread, wenn er den Pull Request als Entwurf mit `Closes #n` öffnet.                                          |
| In review   | Fertig, wartet auf CI oder Review.                              | Der Thread, wenn er den Pull Request auf „Ready for review“ stellt.                                               |
| Done        | Zusammengeführt.                                                | GitHub beim Merge.                                                                                                |
| Not planned | Verworfen.                                                      | Der Maintainer beim Schließen.                                                                                    |

GitHub verschiebt den Status bei Pull Requests, die über die API angelegt werden, nicht zuverlässig selbst, deshalb setzt ihn immer der Thread.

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

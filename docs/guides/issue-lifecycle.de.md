# Lebenslauf eines Issues

[English](issue-lifecycle.md) · **Deutsch**

Jedes Issue in jedem Repository der Familie geht durch dieselben Schritte. Der Schritt ist der eigene **Issue-Status** von GitHub, zu sehen neben dem Titel des Issues und als Spalten im Board des Repositorys. So sieht jeder auf einen Blick, was wartet, was gerade gebaut wird und was nur noch angesehen werden muss.

| Status      | Wer ihn setzt                                                                        | Bedeutet                                                                            |
| ----------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Backlog     | wer das Issue schreibt (Standard)                                                    | Gewünscht, aber noch nicht freigegeben oder noch nicht klar genug zum Bauen.        |
| Todo        | der Maintainer, oder Claude, wenn es sicher ist (unten)                              | Freigegeben: kann jetzt gebaut werden, ohne offene Fragen.                          |
| In progress | wer die Arbeit beginnt, von Hand; GitHub bei einem verknüpften Entwurfs-Pull-Request | Wird gebaut.                                                                        |
| In review   | GitHub, sobald ein verknüpfter Pull Request zur Prüfung bereit ist                   | Der Pull Request ist die Prüfung des ganzen Issues.                                 |
| Done        | GitHub, wenn der verknüpfte Pull Request zusammengeführt wird                        | Gebaut, zusammengeführt und über die Kanäle veröffentlicht (AGENTS.md, „Releases“). |

Wer ein Issue schließt, ohne es umzusetzen, nimmt **Not planned** oder **Duplicate**. **Draft** ist ein Issue, das noch nicht zu Ende geschrieben ist.

## Regeln

- **Todo ist eine Freigabe.** Ein Issue kommt auf Todo, wenn der Maintainer es dorthin schiebt, oder wenn Claude sicher ist, dass es ohne Rückfragen gebaut werden kann: Der Bedarf ist klar, Persona und Prüfweg sind bekannt, nichts wartet auf eine andere Entscheidung. Im Zweifel bleibt es im Backlog.
- **Wer die Arbeit beginnt,** setzt In progress vor dem ersten Commit, damit nie zwei Sitzungen dasselbe bauen.
- **Ein Pull Request nennt seine Issues,** im Branch-Namen (`12-kurzes-thema`, `33-34-zwei-issues`) und mit `Closes #12` in der Beschreibung, ein Schlüsselwort je Issue. Das Schlüsselwort verknüpft den Pull Request, damit GitHub den Status weiterschiebt und das Issue beim Zusammenführen schließt.
- **Ein Pull Request je Issue ist die Regel;** kleine Issues zum selben Thema dürfen sich einen teilen (AGENTS.md, „Commits und Pull Requests“).
- Ein Issue, das ein zusammengeführter Pull Request nur zum Teil erledigt, bleibt offen und In progress, und der Pull Request sagt, was noch fehlt.

## Warum ein Issue im Backlog wartet

Zwei Labels sagen, warum ein Issue im Backlog bleibt: `status:needs-decision` (wartet auf eine Entscheidung des Maintainers, die Frage steht in einem Kommentar) und `status:deferred` (bewusst zurückgestellt, wird später wieder angesehen). Keines kommt auf Todo, bevor der Maintainer es aufhebt.

## Issue-Typ

Neben den Labels trägt jedes Issue einen GitHub-**Issue-Typ**, gesetzt in der Seitenleiste:

| Typ       | Für                                                             | Passende Labels                            |
| --------- | --------------------------------------------------------------- | ------------------------------------------ |
| `Feature` | eine neue Fähigkeit für eine Persona                            | `type:feature`                             |
| `Bug`     | etwas funktioniert nicht wie beschrieben, eine Sicherheitslücke | `type:bug`, `type:security` mit Schwere    |
| `Task`    | Doku, Build, CI, Abhängigkeiten, Härtung, Aufräumen             | `type:docs`, `type:chore`, `type:security` |

Die `type:*`-Labels bleiben für die feinere Einteilung; den Issue-Typ nutzen die Filter und Boards von GitHub.

## Aus Skripten

Die REST-API liest und setzt den Status als `status` eines Issues, mit seinem Namen: `gh api -X PATCH repos/<owner>/<repo>/issues/12 -f status="In progress"`. Done oder Not planned schließt das Issue; ein offener Status an einem geschlossenen Issue öffnet es wieder, also das Issue vorher lesen.

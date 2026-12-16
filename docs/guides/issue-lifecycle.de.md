# Lebenslauf eines Issues

[English](issue-lifecycle.md) · **Deutsch**

Jedes Issue in jedem Repository der Familie geht durch dieselben fünf Schritte. Der Schritt steht als Label am Issue, damit jeder auf einen Blick sieht, was wartet, was gerade gebaut wird und was nur noch angesehen werden muss.

| Schritt    | Zu sehen als             | Wer es dorthin schiebt                                      | Bedeutet                                                                            |
| ---------- | ------------------------ | ----------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Backlog    | offen, ohne Status-Label | wer das Issue schreibt                                      | Gewünscht, aber noch nicht freigegeben oder noch nicht klar genug zum Bauen.        |
| To do      | `status:todo`            | der Maintainer, oder Claude, wenn es sicher ist (unten)     | Freigegeben: kann jetzt gebaut werden, ohne offene Fragen.                          |
| In Arbeit  | `status:in-progress`     | wer die Arbeit beginnt, von Hand; ein Entwurfs-Pull-Request | Wird gebaut.                                                                        |
| In Prüfung | `status:in-review`       | automatisch, sobald ein Pull Request zur Prüfung bereit ist | Der Pull Request ist die Prüfung des ganzen Issues.                                 |
| Erledigt   | geschlossen              | automatisch, wenn der Pull Request zusammengeführt wird     | Gebaut, zusammengeführt und über die Kanäle veröffentlicht (AGENTS.md, „Releases“). |

Zwei Labels stehen für sich, nur im Backlog: `status:needs-decision` markiert ein Issue, das auf eine Entscheidung des Maintainers wartet, `status:deferred` eines, das bewusst zurückgestellt ist und später wieder angesehen wird. Keines kommt auf „To do“, bevor der Maintainer es aufhebt.

## Regeln

- **Höchstens ein** Status-Label gleichzeitig: `status` ist eine exklusive Gruppe. Der Workflow nimmt die anderen weg, wenn er eines setzt, und `labels-exclusive.yml` nimmt das ältere weg, wenn jemand ein zweites setzt (CI-Leitfaden, „Labels“).
- **To do ist eine Freigabe.** Ein Issue kommt auf „To do“, wenn der Maintainer es dorthin schiebt, oder wenn Claude sicher ist, dass es ohne Rückfragen gebaut werden kann: Der Bedarf ist klar, Persona und Prüfweg sind bekannt, nichts wartet auf eine andere Entscheidung. Im Zweifel bleibt es im Backlog, mit `status:needs-decision` und der offenen Frage als Kommentar.
- **Wer die Arbeit beginnt,** setzt `status:in-progress` vor dem ersten Commit, damit nie zwei Sitzungen dasselbe bauen.
- **Ein Pull Request nennt seine Issues,** im Branch-Namen (`12-kurzes-thema`, `33-34-zwei-issues`) und mit `Closes #12` in der Beschreibung, ein Schlüsselwort je Issue. Nur `Closes` (oder `Fixes`, `Resolves`) schließt das Issue beim Zusammenführen.
- **Ein Pull Request je Issue ist die Regel;** kleine Issues zum selben Thema dürfen sich einen teilen (AGENTS.md, „Commits und Pull Requests“).
- Ein Issue, das ein zusammengeführter Pull Request nur zum Teil erledigt, bleibt offen mit `status:in-progress`, und der Pull Request sagt, was noch fehlt.

## Issue-Typ

Neben den Labels trägt jedes Issue einen GitHub-**Issue-Typ**, gesetzt in der Seitenleiste:

| Typ       | Für                                                             | Passende Labels                            |
| --------- | --------------------------------------------------------------- | ------------------------------------------ |
| `Feature` | eine neue Fähigkeit für eine Persona                            | `type:feature`                             |
| `Bug`     | etwas funktioniert nicht wie beschrieben, eine Sicherheitslücke | `type:bug`, `type:security` mit Schwere    |
| `Task`    | Doku, Build, CI, Abhängigkeiten, Härtung, Aufräumen             | `type:docs`, `type:chore`, `type:security` |

Die `type:*`-Labels bleiben für die feinere Einteilung; den Issue-Typ nutzen die Filter und Boards von GitHub.

## Automatische Schritte

Der wiederverwendbare Workflow `.github/workflows/issue-status.yml` schiebt die Labels; jedes Repository ruft ihn aus einer kleinen `status.yml` auf (Vorlage im Kopf der Datei):

| Ereignis                                                   | Die Issues des Pull Requests werden |
| ---------------------------------------------------------- | ----------------------------------- |
| Entwurfs-Pull-Request geöffnet oder zum Entwurf gemacht    | `status:in-progress`                |
| Pull Request geöffnet oder als bereit markiert             | `status:in-review`                  |
| Pull Request ohne Zusammenführen geschlossen               | `status:todo`                       |
| Issue geschlossen (durch das Zusammenführen oder von Hand) | ohne Status-Label: erledigt         |

Die Labels selbst stehen als Code in der `.github/labels.yml` jedes Repositorys.

# Mitmachen

[English](CONTRIBUTING.md) · **Deutsch**

Die Arbeitsregeln der Familie stehen in [AGENTS.de.md](AGENTS.de.md). Kurz für Issues und Pull Requests:

Neu hier? Beginne mit der Anleitung [Zu basis-app beitragen](docs/guides/contribute.de.md).

## Lizenz deines Beitrags

Dein Beitrag wird unter der [Apache-Lizenz 2.0](LICENSE) veröffentlicht. Beim **ersten Pull Request** stimmst du einmalig den [Bedingungen für Beiträge](docs/contributor-terms.de.md) zu (Apache-Lizenz 2.0 und Developer Certificate of Origin): Ein Kommentar bittet dich darum, du antwortest mit einem Satz. Das gilt für jedes Repository der Familie.

## Eine Idee, an der noch niemand baut

Ideen und Konzepte kommen in die [Diskussionen](https://github.com/motom001/basis-app/discussions/categories/ideas), nicht in ein Issue. Soll eine gebaut werden, wird daraus ein Issue ([Regel](AGENTS.de.md#diskussionen)).

## Wo ein Issue steht

Jedes Issue trägt den **Status** von GitHub (Feld oben am Issue), kein Label:

| Status             | Bedeutung                                         | Wer setzt ihn                                                     |
| ------------------ | ------------------------------------------------- | ----------------------------------------------------------------- |
| Draft              | neu, wird noch ausgearbeitet; keine Pull Requests | jedes neue Issue startet hier                                     |
| Backlog            | freigegeben und umsetzbar                         | nur Collaborators (oder ein Thread, wenn Thomas es dort freigibt) |
| Todo               | ein Thread hat es übernommen und plant            | dieser Thread                                                     |
| In progress        | wird gebaut                                       | wer den Entwurfs-Pull-Request mit `Closes #n` öffnet              |
| In review          | fertig, wartet auf CI oder Review                 | wer den Pull Request auf „Ready for review“ stellt                |
| Done / Not planned | erledigt oder verworfen                           | GitHub beim Merge / der Maintainer                                |

Deshalb wird jeder Pull Request **zuerst als Entwurf** geöffnet, mit `Closes #n` in der Beschreibung. Die CI weist einen Pull Request zurück, dessen Issue noch auf Draft steht, und die schweren Jobs starten erst bei „Ready for review“.

Ein Entwurf wird nicht gemergt, und **ein Kommentar darunter sagt, warum er ein Entwurf ist und worauf er wartet**. „Ready for review“ heißt vollständig: Er darf gemergt werden, sobald die CI grün ist. Wer noch etwas ergänzen will, stellt ihn zuerst auf Entwurf zurück ([Zustand eines Pull Requests](docs/guides/issue-lifecycle.de.md#zustand-eines-pull-requests)).

Per API (für Werkzeuge und Agenten): `gh api -X PATCH repos/<owner>/<repo>/issues/<n> -f status="Todo"`; erlaubte Namen aus `gh api repos/<owner>/<repo>/planning-statuses`; gelesen mit `gh api repos/<owner>/<repo>/issues/<n> --jq .status`.

Einzelheiten: [Lebenslauf eines Issues](docs/guides/issue-lifecycle.de.md).

# Rulesets als Code

[English](README.md) · **Deutsch**

`main.json` ist das Ruleset für den Standard-Branch der basis-app: kein Löschen, kein Force-Push, lineare
Historie, Pull Request nur mit Squash-Merge, erledigte Review-Diskussionen und zwei Pflichtprüfungen:

- `CI / Gate` aus `.github/workflows/ci.yml`. Das Gate meldet sich immer; wenn sich nur Doku geändert hat,
  werden die Code-Prüfungen übersprungen und das Gate ist bestanden. So warten reine Doku-PRs nie ewig.
- `Title / Conventional Commits` aus `.github/workflows/title.yml`.

Admins umgehen die Regeln nur über einen Pull Request. `integration_id` 15368 ist GitHub Actions.

Das Ruleset wird hier geändert und mit der GitHub-CLI angewendet (als Admin des Repositorys):

```sh
# Beim ersten Mal
gh api -X POST repos/motom001/basis-app/rulesets --input .github/rulesets/main.json

# Später: die ID suchen, dann das Ruleset durch die Datei ersetzen
gh api repos/motom001/basis-app/rulesets --jq '.[] | "\(.id) \(.name)"'
gh api -X PUT repos/motom001/basis-app/rulesets/<id> --input .github/rulesets/main.json
```

Eine App kopiert `main.json` in ihr eigenes `.github/rulesets/` und behält die beiden Prüfungen, solange sie
`node-ci.yml` aus einem Job namens `CI` und `pr-title.yml` aus einem Job namens `Title` aufruft (siehe
`docs/guides/ci.de.md`).

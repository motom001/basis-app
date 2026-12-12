# Checkliste für ein neues Repository

[English](new-repository.md) · **Deutsch**

Jedes Repository der Familie (Ablago, DomusVox, laserlog, CustosHome, basis-app und ihre Webseiten und Kataloge) wird gleich eingerichtet. Geh diese Liste einmal durch, gleich nachdem das Repository angelegt ist. `OWNER/REPO` steht für das neue Repository.

## 1. Anlegen

- [ ] **Öffentlich**, damit die Minuten für GitHub Actions kostenlos bleiben.
- [ ] Beschreibung, Webseite und Themen ausgefüllt.
- [ ] Zum Claude-Projekt hinzugefügt, das daran arbeitet.

## 2. Erster Commit

Direkt auf `main`, bevor das Ruleset aktiv ist:

- [ ] `README.md` und `README.de.md`: was es ist, warum, Stand, Regeln, Lizenz; jede verweist auf die andere.
- [ ] `LICENSE`: Apache-2.0, unveränderter Text.
- [ ] `AGENTS.md` und `AGENTS.de.md`: verweisen auf [basis-app/AGENTS.de.md](../AGENTS.de.md) und ergänzen nur, was dem Repository eigen ist.
- [ ] `CLAUDE.md` als Verweis auf `AGENTS.md` (`ln -s AGENTS.md CLAUDE.md`).
- [ ] `.gitignore` (mindestens `node_modules/`, `dist/`, `coverage/`, `.env`).

## 3. Settings → General

- [ ] Pull Requests: **nur Squash Merge** erlauben; Merge Commits und Rebase Merge aus.
- [ ] Nachricht des Squash Commits: **Titel und Beschreibung des Pull Requests**.
- [ ] Immer vorschlagen, Branches von Pull Requests zu aktualisieren.
- [ ] Auto-Merge erlauben.
- [ ] Head-Branches automatisch löschen.
- [ ] Funktionen: Wiki und Projects aus, solange sie nicht genutzt werden.

## 4. `main` schützen

- [ ] Settings → Rules → Rulesets → New ruleset → **Import a ruleset**, und [`templates/ruleset-main.json`](templates/ruleset-main.json) wählen. Oder aus der Shell:

  ```sh
  gh api repos/OWNER/REPO/rulesets --input docs/templates/ruleset-main.json
  ```

  Das Ruleset schützt den Standard-Branch: nicht löschen, kein Force Push, lineare Historie, Änderungen nur über einen Pull Request, nur Squash Merge, offene Review-Diskussionen müssen erledigt sein. Admins dürfen es nur beim Mergen eines Pull Requests umgehen, nie durch einen Push.

- [ ] Sobald CI bei **jedem** Pull Request läuft, dessen Prüfung als Pflicht hinzufügen (Regel „Require status checks to pass“, Name des Jobs, z. B. `Format, types, tests, build`). Ein Workflow, der reine Doku-Änderungen per `paths-ignore` überspringt, meldet sich nie, und so ein Pull Request würde ewig warten; dann die Prüfung freiwillig lassen oder einen kleinen Job immer laufen lassen.
- [ ] Sobald CodeQL einmal gelaufen ist (Schritt 5), die Regel „Require code scanning results“ für CodeQL hinzufügen (Sicherheitswarnungen: high or higher; Warnungen: errors).

## 5. Settings → Advanced Security

- [ ] Private vulnerability reporting: an.
- [ ] Dependency graph: an.
- [ ] Dependabot alerts und Dependabot security updates: an; grouped security updates: an.
- [ ] `.github/dependabot.yml` mit wöchentlichen Updates für npm und `github-actions` (aus basis-app kopieren).
- [ ] Secret scanning und **Push Protection**: an.
- [ ] **CodeQL**: Code scanning → Set up → **Default**. Es wählt die Sprachen selbst (JavaScript/TypeScript, GitHub Actions); bei einem Repository ohne Code wiederkommen, sobald der erste Code da ist.

## 6. Settings → Actions → General

- [ ] Workflow permissions: nur **Inhalte lesen**; jeder Workflow fordert mehr in seinem eigenen `permissions:` an.
- [ ] GitHub Actions nicht erlauben, Pull Requests anzulegen oder zu genehmigen, außer ein Release-Workflow braucht es.
- [ ] Actions müssen auf einen vollständigen Commit-SHA festgelegt sein.

## 7. Workflows und Labels

- [ ] `ci.yml`: `concurrency` mit `cancel-in-progress`, reine Doku-Änderungen überspringen die Code-Prüfungen.
- [ ] `.github/labels.yml` (Persona, Art, Größe, Schwere, Bereiche der App) und der Workflow `labels.yml`, der es abgleicht; aus basis-app kopieren und anpassen.
- [ ] Personas in der Doku der App, Meilensteine angelegt.
- [ ] Releases in den drei Kanälen `next`, `beta`, `latest`, sobald es etwas zu veröffentlichen gibt (siehe [AGENTS.de.md](../AGENTS.de.md)).
- [ ] Beim Veröffentlichen auf npm: Trusted Publishing für den Scope, kein Token in den Secrets.

## 8. Prüfen

- [ ] Ein Test-Pull-Request: CI läuft, nur „Squash and merge“ wird angeboten, der Branch ist nach dem Merge weg.
- [ ] Ein direkter Push auf `main` wird abgelehnt.

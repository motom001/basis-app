# Checkliste für ein neues Repository

[English](new-repository.md) · **Deutsch**

Jedes Repository der Familie (Ablago, CustosHome, DomusArca, DomusPagina, DomusVigil, DomusVox, laserlog, basis-app und ihre Webseiten und Kataloge) wird gleich eingerichtet. Geh diese Liste einmal durch, gleich nachdem das Repository angelegt ist. `OWNER/REPO` steht für das neue Repository.

## 1. Anlegen

- [ ] **Öffentlich**, damit die Minuten für GitHub Actions kostenlos bleiben.
- [ ] **About** ausgefüllt (das Zahnrad neben „About“ auf der Startseite des Repositorys) und gepflegt, wenn sich etwas ändert:
  - **Beschreibung (Description):** ein Satz auf Englisch, der sagt, was es ist und für wen.
  - **Webseite (Website):** die Adresse der Webseite der App; ohne eigene die Seite auf [basis-app.de](https://basis-app.de/), die das Repository erklärt.
  - **Themen (Topics):** die Wörter, nach denen Leute suchen, etwa was es tut, `self-hosted` oder `docker`.
- [ ] Zum Claude-Projekt hinzugefügt, das daran arbeitet.

## 2. Erster Commit

Direkt auf `main`, bevor das Ruleset aktiv ist. **Für eine App schreibt `npm create @basis-app` das alles** ([Anleitung](guides/build-an-app.de.md#0-mit-einem-befehl-anfangen)); dann bleiben nur README und Personas auszufüllen. Sonst von Hand:

- [ ] `README.md` und `README.de.md`: der technische Teil, überall mit demselben Anfang ([Webseite und README](guides/website-and-readme.de.md#die-readme)); jede verweist auf die andere.
- [ ] Der Weg, das Projekt zu unterstützen: Settings → General → Features → **Sponsorships** an, dann kommt der Knopf „Sponsor“ von selbst aus [motom001/.github](https://github.com/motom001/.github), dazu das Abzeichen unter der Sprachzeile der README, neben denen für Release und Lizenz ([Abzeichen](guides/website-and-readme.de.md#abzeichen)):

  ```md
  [![Projekt unterstützen](https://img.shields.io/badge/Unterst%C3%BCtzen-GitHub_Sponsors-ea4aaa?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/motom001)
  ```

- [ ] `LICENSE`: Apache-2.0, unveränderter Text.
- [ ] `SECURITY.md` und `SECURITY.de.md`: vertrauliche Meldung über GitHub und der Abschnitt **Keine Belohnungen** im selben Wortlaut wie [bei basis-app](../SECURITY.de.md) (kein Bug-Bounty, keine Belohnungen); ein Repository, das zu einer App gehört, darf stattdessen auf deren Richtlinie verweisen.
- [ ] `AGENTS.md` und `AGENTS.de.md`: verweisen auf [basis-app/AGENTS.de.md](../AGENTS.de.md) und ergänzen nur, was dem Repository eigen ist.
- [ ] `CLAUDE.md` als Verweis auf `AGENTS.md` (`ln -s AGENTS.md CLAUDE.md`).
- [ ] `.gitignore` (mindestens `node_modules/`, `dist/`, `coverage/`, `.env`).
- [ ] Für Code: `@basis-app/tooling` als Entwicklungsabhängigkeit und schlanke `.oxlintrc.json`, `.prettierrc.json` und `tsconfig.json`, die darauf aufbauen ([CI-Anleitung](guides/ci.de.md#gemeinsame-konfiguration)).

## 3. Settings → General

- [ ] Pull Requests: **nur Squash Merge** erlauben; Merge Commits und Rebase Merge aus.
- [ ] Nachricht des Squash Commits: **Titel und Beschreibung des Pull Requests**.
- [ ] Immer vorschlagen, Branches von Pull Requests zu aktualisieren.
- [ ] Auto-Merge erlauben.
- [ ] Head-Branches automatisch löschen.
- [ ] Bei einer App: **Social preview**, das englische Bild der App ([Bild für geteilte Links](guides/website-and-readme.de.md#bild-für-geteilte-links)).
- [ ] Funktionen („Features“), in jedem Repository gleich:

  | Funktion                 | Einstellung | Warum                                                                                    |
  | ------------------------ | ----------- | ---------------------------------------------------------------------------------------- |
  | Wikis                    | aus         | Das Handbuch steht auf der Webseite, die Doku im Repository                              |
  | Issues                   | an          | Was gebaut oder repariert werden soll; anlegen dürfen alle                               |
  | Sponsorships             | an          | Der Knopf „Sponsor“                                                                      |
  | Preserve this repository | an          | Der Code wird im GitHub Archive Program aufbewahrt                                       |
  | Discussions              | an          | Ideen und Konzepte, und wer die App nutzt ([Regel](../AGENTS.de.md#diskussionen))        |
  | Projects                 | aus         | Wo die Arbeit steht, zeigt der Issue-Status ([Lebenslauf](guides/issue-lifecycle.de.md)) |
  | Pull requests            | an          | Anlegen dürfen alle                                                                      |

## 4. `main` schützen

- [ ] Zuerst CI einrichten (Schritt 7), damit es die Pflicht-Prüfungen gibt.
- [ ] Settings → Rules → Rulesets → New ruleset → **Import a ruleset**, und [`.github/rulesets/main.json`](../.github/rulesets/main.json) wählen. Oder aus der Shell:

  ```sh
  curl -fsSL https://raw.githubusercontent.com/motom001/basis-app/main/.github/rulesets/main.json -o main.json
  gh api -X POST repos/OWNER/REPO/rulesets --input main.json
  ```

  Das Ruleset schützt den Standard-Branch: nicht löschen, kein Force Push, lineare Historie, Änderungen nur über einen Pull Request, nur Squash Merge, offene Review-Diskussionen müssen erledigt sein, und die Prüfungen `CI / Gate` und `Title / Conventional Commits` müssen bestehen. Das Gate meldet sich immer, daher warten reine Doku-Pull-Requests nicht. Admins dürfen es nur beim Mergen eines Pull Requests umgehen, nie durch einen Push. Einzelheiten: [`.github/rulesets/README.de.md`](../.github/rulesets/README.de.md).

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

Der Starter hat Workflows, Labels, Issue-Formulare und das Gerüst der Personas schon geschrieben; in seiner README („Erste Schritte auf GitHub“) steht der Befehl für den ersten Meilenstein.

- [ ] `ci.yml` und die Titel-Prüfung rufen die wiederverwendbaren Workflows von basis-app auf, wie in der [CI-Anleitung](guides/ci.de.md); reine Doku-Änderungen überspringen die Code-Prüfungen, das Gate meldet sich trotzdem.
- [ ] `.github/labels.yml` nur mit den `persona:*`- und `package:*`-Labels der App (die gemeinsamen Gruppen kommen aus basis-app) und die Aufrufer `labels.yml` und `exclusive.yml` der wiederverwendbaren Label-Workflows ([CI-Anleitung](guides/ci.de.md#labels)).
- [ ] Wer zum ersten Mal beiträgt, wird um die [Zustimmung zu den Bedingungen für Beiträge](contributor-terms.de.md) gebeten: `first-contribution.yml` ruft `contributor-terms.yml` auf, `ci.yml` setzt `contributor-terms: true`, und das Repository steht in `.github/contributor-terms.json` der basis-app ([CI-Anleitung](guides/ci.de.md#bedingungen-für-beiträge)).
- [ ] Personas in der Doku der App (`docs/personas.md` und die deutsche Fassung), ihre Labels und die beiden Issue-Formulare (`.github/ISSUE_TEMPLATE/`) nennen dieselben Leute.
- [ ] Diskussionen: Die Kategorien **Ideas** und **Show and tell** sind da, wie GitHub sie anlegt. Eine App hat ihre eigenen beiden Formulare in `.github/DISCUSSION_TEMPLATE/`: unter Ideas die Personas, unter Show and tell ihre Veröffentlichungswege. Jedes andere Repository nimmt die Vorgaben aus [motom001/.github](https://github.com/motom001/.github).
- [ ] Labels auf GitHub angelegt: Actions → Labels → Run workflow.
- [ ] Ersten Meilenstein angelegt.
- [ ] Bei einer App: Das Image trägt die [Etiketten, die sagen, wer sie ist](guides/container-labels.de.md), mit einer Kennung, die keine andere App hat; das erste Image ist unter Packages öffentlich.
- [ ] Bei einer App: Secret `RELEASE_TOKEN` gesetzt und einmal Actions → Release gestartet, damit die Version von selbst steigt ([Regel](../AGENTS.de.md#releases)).
- [ ] Releases in den drei Kanälen `next`, `beta`, `latest`, sobald es etwas zu veröffentlichen gibt (siehe [AGENTS.de.md](../AGENTS.de.md)).
- [ ] Beim Veröffentlichen auf npm: Trusted Publishing für den Scope, kein Token in den Secrets.

## 8. Prüfen

- [ ] Bei einer App: Sie hat alles aus „[Was jede App hat](../AGENTS.de.md#was-jede-app-hat)“.
- [ ] Bei einer App: Die Seite `docs/run-safely.de.md` sagt dem Admin, was die App darf, wo die Daten liegen und wohin sie gehen und wie man sie absichert ([Regel](../AGENTS.de.md#betrieb-und-sicherheit)).
- [ ] Bei einer App: Ihr eigenes Logo steht an der Stelle des Platzhalters ([Logo](guides/logo.de.md)).
- [ ] Bei einer App: Webseite und Handbuch sind veröffentlicht, mit [Kopf- und Fußzeile der Familie](guides/website-and-readme.de.md#die-webseite), [Impressum und Datenschutz](guides/legal-pages.de.md), und die Webseite unter „About“ führt dorthin ([Regel](../AGENTS.de.md#dokumentation)).
- [ ] Bei einer App, vor ihrer ersten Veröffentlichung: die [Prüfung](guides/app-audit.de.md).
- [ ] Ein Test-Pull-Request: CI läuft, nur „Squash and merge“ wird angeboten, der Branch ist nach dem Merge weg.
- [ ] Ein direkter Push auf `main` wird abgelehnt.

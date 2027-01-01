# Checklist for a new repository

**English** · [Deutsch](new-repository.de.md)

Every repository of the family (Ablago, CustosHome, DomusArca, DomusPagina, DomusVigil, DomusVox, laserlog, basis-app and their websites and registries) is set up the same way. Go through this list once, right after creating the repository. `OWNER/REPO` stands for the new repository.

## 1. Create

- [ ] **Public**, so GitHub Actions minutes stay free.
- [ ] **About** filled in (the gear beside "About" on the start page of the repository), and kept true when something changes:
  - **Description:** one sentence in English that says what it is and for whom.
  - **Website:** the address of the app's website; without one of its own, the page on [basis-app.de](https://basis-app.de/) that explains the repository.
  - **Topics:** the words people search for, such as what it does, `self-hosted` or `docker`.
- [ ] Added to the Claude project that works on it.

## 2. First commit

Straight to `main`, before the ruleset is active. **For an app, `npm create @basis-app` writes all of this** ([guide](guides/build-an-app.md#0-start-with-one-command)); then only fill in the README and the personas. Otherwise by hand:

- [ ] `README.md` and `README.de.md`: the technical part, with the same beginning everywhere ([website and README](guides/website-and-readme.md#the-readme)); each links to the other.
- [ ] The way to support the project: Settings → General → Features → **Sponsorships** on, then the button "Sponsor" comes by itself from [motom001/.github](https://github.com/motom001/.github), and the badge below the language line of the README, beside those for release and licence ([badges](guides/website-and-readme.md#badges)):

  ```md
  [![Support the project](https://img.shields.io/badge/Support-GitHub_Sponsors-ea4aaa?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/motom001)
  ```

- [ ] `LICENSE`: Apache-2.0, unchanged text.
- [ ] `SECURITY.md` and `SECURITY.de.md`: private reporting through GitHub, and the section **No rewards** in the same words as [basis-app's](../SECURITY.md#report-a-vulnerability) (no bug bounty, no rewards); a repository that belongs to an app may link to its app's policy instead.
- [ ] `AGENTS.md` and `AGENTS.de.md`: link to [basis-app/AGENTS.md](../AGENTS.md) and add only what is special to the repository.
- [ ] `CLAUDE.md` as a link to `AGENTS.md` (`ln -s AGENTS.md CLAUDE.md`).
- [ ] `.gitignore` (at least `node_modules/`, `dist/`, `coverage/`, `.env`).
- [ ] For code: `@basis-app/tooling` as a dev dependency and thin `.oxlintrc.json`, `.prettierrc.json` and `tsconfig.json` that extend it ([CI guide](guides/ci.md#shared-configuration)).

## 3. Settings → General

- [ ] Pull requests: allow **squash merging only**; turn merge commits and rebase merging off.
- [ ] Squash commit message: **pull request title and description**.
- [ ] Always suggest updating pull request branches.
- [ ] Allow auto-merge.
- [ ] Automatically delete head branches.
- [ ] For an app: **Social preview**, the English picture of the app ([picture for shared links](guides/website-and-readme.md#picture-for-shared-links)).
- [ ] Features, the same in every repository:

  | Feature                  | Setting | Why                                                                                   |
  | ------------------------ | ------- | ------------------------------------------------------------------------------------- |
  | Wikis                    | off     | The manual is on the website, the docs are in the repository                          |
  | Issues                   | on      | What is to be built or repaired; creation allowed by all users                        |
  | Sponsorships             | on      | The button "Sponsor"                                                                  |
  | Preserve this repository | on      | The code is kept in the GitHub Archive Program                                        |
  | Discussions              | on      | Ideas and concepts, and who uses the app ([rule](../AGENTS.md#discussions))           |
  | Projects                 | off     | The issue status shows where the work stands ([lifecycle](guides/issue-lifecycle.md)) |
  | Pull requests            | on      | Creation allowed by all users                                                         |

## 4. Protect `main`

- [ ] Set up CI first (step 7), so the required checks exist.
- [ ] Settings → Rules → Rulesets → New ruleset → **Import a ruleset**, and pick [`.github/rulesets/main.json`](../.github/rulesets/main.json). Or from a shell:

  ```sh
  curl -fsSL https://raw.githubusercontent.com/motom001/basis-app/main/.github/rulesets/main.json -o main.json
  gh api -X POST repos/OWNER/REPO/rulesets --input main.json
  ```

  The ruleset protects the default branch: no deletion, no force push, linear history, changes only through a pull request, squash merge only, open review threads must be resolved, and the checks `CI / Gate` and `Title / Conventional Commits` must pass. The gate always reports, so docs-only pull requests do not wait. Admins may bypass it only when merging a pull request, never by pushing. Details: [`.github/rulesets/README.md`](../.github/rulesets/README.md).

- [ ] Once CodeQL has run once (step 5), add the rule "Require code scanning results" for CodeQL (security alerts: high or higher; alerts: errors).

## 5. Settings → Advanced Security

- [ ] Private vulnerability reporting: on.
- [ ] Dependency graph: on.
- [ ] Dependabot alerts and Dependabot security updates: on; grouped security updates: on.
- [ ] `.github/dependabot.yml` with weekly updates for npm and `github-actions` (copy from basis-app).
- [ ] Secret scanning and **push protection**: on.
- [ ] **CodeQL**: Code scanning → Set up → **Default**. It picks the languages itself (JavaScript/TypeScript, GitHub Actions); for a repository without code, come back when the first code is there.

## 6. Settings → Actions → General

- [ ] Workflow permissions: **read repository contents** only; each workflow asks for more in its own `permissions:`.
- [ ] Do not allow GitHub Actions to create or approve pull requests, unless a release workflow needs it.
- [ ] Require actions to be pinned to a full-length commit SHA.

## 7. Workflows and labels

The starter has written the workflows, labels, issue forms and the skeleton of the personas; its README ("First steps on GitHub") has the command for the first milestone.

- [ ] `ci.yml` and the title check calling the reusable workflows of basis-app, as in the [CI guide](guides/ci.md); docs-only changes skip the code checks, the gate still reports.
- [ ] `.github/labels.yml` with only the app's `persona:*` and `package:*` labels (the shared groups come from basis-app), and the callers `labels.yml` and `exclusive.yml` of the reusable label workflows ([CI guide](guides/ci.md#labels)).
- [ ] First-time contributors are asked for the [contributor terms](contributor-terms.md): `first-contribution.yml` calls `contributor-terms.yml`, `ci.yml` sets `contributor-terms: true`, and the repository stands in basis-app's `.github/contributor-terms.json` ([CI guide](guides/ci.md#contributor-terms)).
- [ ] Personas in the app's docs (`docs/personas.md` and its German twin), their labels, and the two issue forms (`.github/ISSUE_TEMPLATE/`) name the same people.
- [ ] Discussions: the categories **Ideas** and **Show and tell** are there, as GitHub creates them. An app has its own two forms in `.github/DISCUSSION_TEMPLATE/`: the personas under Ideas, the ways it is published under Show and tell. Every other repository takes the defaults from [motom001/.github](https://github.com/motom001/.github).
- [ ] Labels created on GitHub: Actions → Labels → Run workflow.
- [ ] First milestone created.
- [ ] For an app: the image carries the [labels that say who it is](guides/container-labels.md), with an id no other app has; the first image is public under Packages.
- [ ] For an app: secret `RELEASE_TOKEN` set and one run of Actions → Release, so the version rises by itself ([rule](../AGENTS.md#releases)).
- [ ] Releases in the three channels `next`, `beta`, `latest` as soon as there is something to release (see [AGENTS.md](../AGENTS.md#releases)).
- [ ] When publishing to npm: trusted publishing for the scope, no token in the secrets.

## 8. Check

- [ ] For an app: it has everything from "[What every app has](../AGENTS.md#what-every-app-has)".
- [ ] For an app: the page `docs/run-safely.md` tells the admin what the app may do, where its data lies and goes, and how to secure it ([rule](../AGENTS.md#operations-and-security)).
- [ ] For an app: its own logo is in place of the placeholder ([logo](guides/logo.md#replace-it-with-the-real-logo)).
- [ ] For an app: website and manual are published with the [header and footer of the family](guides/website-and-readme.md#the-website), [legal notice and privacy policy](guides/legal-pages.md), and the website under About leads there ([rule](../AGENTS.md#documentation)).
- [ ] For an app, before its first release: the [audit](guides/app-audit.md).
- [ ] A test pull request: CI runs, only "Squash and merge" is offered, the branch is gone after the merge.
- [ ] A direct push to `main` is refused.

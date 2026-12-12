# Checklist for a new repository

**English** · [Deutsch](new-repository.de.md)

Every repository of the family (Ablago, DomusVox, laserlog, CustosHome, basis-app and their websites and registries) is set up the same way. Go through this list once, right after creating the repository. `OWNER/REPO` stands for the new repository.

## 1. Create

- [ ] **Public**, so GitHub Actions minutes stay free.
- [ ] Description, website and topics filled in.
- [ ] Added to the Claude project that works on it.

## 2. First commit

Straight to `main`, before the ruleset is active:

- [ ] `README.md` and `README.de.md`: what it is, why, status, rules, licence; each links to the other.
- [ ] `LICENSE`: Apache-2.0, unchanged text.
- [ ] `AGENTS.md` and `AGENTS.de.md`: link to [basis-app/AGENTS.md](../AGENTS.md) and add only what is special to the repository.
- [ ] `CLAUDE.md` as a link to `AGENTS.md` (`ln -s AGENTS.md CLAUDE.md`).
- [ ] `.gitignore` (at least `node_modules/`, `dist/`, `coverage/`, `.env`).

## 3. Settings → General

- [ ] Pull requests: allow **squash merging only**; turn merge commits and rebase merging off.
- [ ] Squash commit message: **pull request title and description**.
- [ ] Always suggest updating pull request branches.
- [ ] Allow auto-merge.
- [ ] Automatically delete head branches.
- [ ] Features: turn Wiki and Projects off unless they are used.

## 4. Protect `main`

- [ ] Settings → Rules → Rulesets → New ruleset → **Import a ruleset**, and pick [`templates/ruleset-main.json`](templates/ruleset-main.json). Or from a shell:

  ```sh
  gh api repos/OWNER/REPO/rulesets --input docs/templates/ruleset-main.json
  ```

  The ruleset protects the default branch: no deletion, no force push, linear history, changes only through a pull request, squash merge only, open review threads must be resolved. Admins may bypass it only when merging a pull request, never by pushing.

- [ ] Once CI runs on **every** pull request, add its check as required (rule "Require status checks to pass", the job name, e.g. `Format, types, tests, build`). A workflow that skips docs-only changes with `paths-ignore` never reports, and such a pull request would wait forever; then leave the check optional or let a small job always run.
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

- [ ] `ci.yml`: `concurrency` with `cancel-in-progress`, docs-only changes skip the code checks.
- [ ] `.github/labels.yml` (persona, type, size, severity, the app's areas) and the `labels.yml` workflow that syncs it; copy from basis-app and adapt.
- [ ] Personas in the app's docs, milestones created.
- [ ] Releases in the three channels `next`, `beta`, `latest` as soon as there is something to release (see [AGENTS.md](../AGENTS.md#releases)).
- [ ] When publishing to npm: trusted publishing for the scope, no token in the secrets.

## 8. Check

- [ ] A test pull request: CI runs, only "Squash and merge" is offered, the branch is gone after the merge.
- [ ] A direct push to `main` is refused.

# CI for an app of the family

**English** · [Deutsch](ci.de.md)

basis-app provides reusable workflows. An app calls them instead of copying them, so a CI fix is made once
in basis-app and reaches every app. The rules behind them are in `AGENTS.md`, section "CI".

| Workflow                                            | What it does                                                              | Required check                 |
| --------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------ |
| `motom001/basis-app/.github/workflows/node-ci.yml`  | Finds out what changed, runs fast and slow checks, reports one gate       | `CI / Gate`                    |
| `motom001/basis-app/.github/workflows/pr-title.yml` | Checks the pull request title against Conventional Commits                | `Title / Conventional Commits` |
| `motom001/basis-app/.github/workflows/registry.yml` | Checks, builds, signs and publishes a package registry (see its comments) | none                           |

## CI with a gate

`.github/workflows/ci.yml` in the app:

```yaml
name: CI
on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review, labeled]
  push:
    branches: [main]
permissions:
  contents: read
  pull-requests: read
concurrency:
  group: ${{ github.workflow }}-${{ github.event.pull_request.number || github.ref }}
  cancel-in-progress: true
jobs:
  ci:
    name: CI
    uses: motom001/basis-app/.github/workflows/node-ci.yml@main
    with:
      command: npm run check # fast checks, every push that changes code
      slow-command: npm run e2e # optional: only when ready, with the label "preview", or on main
```

Inputs: `node-version` (default `22`), `command` (default `npm run check`), `slow-command` (default none) and
`ignore`, a regular expression of paths that are not code (default: Markdown files, `docs/`,
`.github/labels.yml`).

`audit-level` (default `high`, empty for no audit) and `audit-exceptions` (default
`.github/audit-exceptions.json`) control the audit. An exception looks like this; when `until` has passed,
the audit fails until someone looks again:

```json
[
  {
    "advisory": "GHSA-xxxx-xxxx-xxxx",
    "reason": "Why it does not apply here",
    "until": "2027-01-31"
  }
]
```

The gate always reports. When only docs changed, the checks are skipped and the gate passes. When a check
fails or is cancelled, the gate fails.

## Pull request title

`.github/workflows/title.yml` in the app:

```yaml
name: Title
on:
  pull_request:
    types: [opened, edited, synchronize, reopened]
permissions: {}
concurrency:
  group: ${{ github.workflow }}-${{ github.event.pull_request.number }}
  cancel-in-progress: true
jobs:
  title:
    name: Title
    uses: motom001/basis-app/.github/workflows/pr-title.yml@main
```

## Ruleset

Copy `.github/rulesets/main.json` from basis-app into the app and apply it as described in
`.github/rulesets/README.md`. The names of the calling jobs (`CI`, `Title`) are part of the check names, so
keep them.

## Dependabot

Copy `.github/dependabot.yml` from basis-app: grouped, 7 days cooldown, at most 3 open pull requests,
prefix `chore` (npm) and `ci` (Actions), so that its pull requests pass the title check.

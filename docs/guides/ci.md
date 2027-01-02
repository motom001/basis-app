# CI for an app of the family

**English** · [Deutsch](ci.de.md)

basis-app provides reusable workflows. An app calls them instead of copying them, so a CI fix is made once
in basis-app and reaches every app. The rules behind them are in `AGENTS.md`, section "CI". An app calls them
pinned to a release, never `@main` (see "Pinned workflows").

| Workflow                                                     | What it does                                                                                                   | Required check                 |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `motom001/basis-app/.github/workflows/node-ci.yml`           | Finds out what changed, runs fast and slow checks, reports one gate                                            | `CI / Gate`                    |
| `motom001/basis-app/.github/workflows/pr-title.yml`          | Checks the pull request title against Conventional Commits                                                     | `Title / Conventional Commits` |
| `motom001/basis-app/.github/workflows/registry.yml`          | Checks, builds, signs and publishes a package registry (see its comments)                                      | none                           |
| `motom001/basis-app/.github/workflows/image.yml`             | Builds and scans the app's container image; on main pushes it to ghcr.io as `next`                             | none                           |
| `motom001/basis-app/.github/workflows/debian.yml`            | Builds the app's [Debian package](debian-package.md), tries it on fresh computers and puts it on the release   | none                           |
| `motom001/basis-app/.github/workflows/videos.yml`            | Records the [videos](videos.md) of the app and keeps them at the run; what people see is recorded in basis-app | none                           |
| `motom001/basis-app/.github/workflows/codeql-scan.yml`       | Code scanning with CodeQL (JavaScript/TypeScript and workflows); call template in its comments                 | none                           |
| `motom001/basis-app/.github/workflows/labels-sync.yml`       | Syncs the family's shared labels and the app's own to GitHub                                                   | none                           |
| `motom001/basis-app/.github/workflows/labels-exclusive.yml`  | Keeps one label per exclusive group (type, size, severity, status …) on an issue                               | none                           |
| `motom001/basis-app/.github/workflows/labels-report.yml`     | Weekly: one summary issue listing open issues without persona, type, size or milestone                         | none                           |
| `motom001/basis-app/.github/workflows/contributor-terms.yml` | Asks first-time contributors to agree once to the contributor terms (section below)                            | none; counts in `CI / Gate`    |
| `motom001/basis-app/.github/workflows/confirmation.yml`      | Asks the reporter of an issue from outside whether it is solved, reminds and closes                            | none                           |

## Pinned workflows

basis-app releases its reusable workflows with its weekly release (`release.yml`): release-please keeps them as
the component `workflows` (path `.`, without the npm packages, `docs/`, `examples/` and `registry/`). A release
with changes outside those (the workflows, `scripts/`, `packages/tooling`, `.github/` …) gets the tag `workflows/v1.2.0` and a GitHub release with
its changes (`.github/workflows-release/CHANGELOG.md`). The version follows the commits: `fix` a patch, `feat` a minor,
a breaking change (`feat!`, a new required input, an input or output gone) a major.
Its version file and changelog live in `.github/workflows-release/`, not in `.github/workflows/`: GitHub lets a
token change files there only with the extra permission Workflows, and the release token has only Contents and
Pull requests.

An app pins every call of a basis-app workflow, and every action, to the full commit of a release, with the tag
as a comment. All calls of an app use the same release:

```yaml
uses: motom001/basis-app/.github/workflows/node-ci.yml@<commit> # workflows/v1.2.0
```

The commit of a tag: `git ls-remote https://github.com/motom001/basis-app refs/tags/workflows/v1.2.0`, or the
release page on GitHub. **No `@main`:** a change on basis-app's `main` never turns an app red. basis-app's own
callers use the local files (`uses: ./.github/workflows/node-ci.yml`), so every change runs on basis-app first.

**Nothing from `main`.** What a workflow loads from basis-app (the family's `oxlint.json` in the job "Lint",
`scripts/licenses.mjs` in "Licenses", the shared labels and their scripts) comes from the same commit as the
workflow itself. GitHub names it in the job context: `job.workflow_sha` and `job.workflow_repository` are the
commit and repository of the workflow file that defines the running job, in a called workflow the called one
(`github.workflow_sha` would be the caller's). So no input has to be kept in step with the pin, and a job stops
with an error instead of falling back to `main` when the value is missing. actionlint 1.7.12 does not know the
two properties yet; `.github/actionlint.yaml` excepts exactly them.

**Updates** come from Dependabot (section "Dependabot"): weekly, all actions and workflows of basis-app in one
pull request, after 7 days of cooldown. The tag in the comment is how Dependabot finds the release of the pinned
commit and moves to the newest release of the same name. Hence `workflows/v1.2.0` and not `workflows-v1.2.0`:
at a pinned commit Dependabot recognizes only `v1.2.3` or `<path>/v1.2.3` as a version, and release-please puts
the tags of all components released together on the same commit.

**A security fix** does not wait for Monday: basis-app starts Actions → Release → Run workflow, the release pull
request merges once its checks pass and the tag follows. The apps then move their pins at once in a pull request
of their own, because the cooldown would hold Dependabot back for 7 days.

## CI with a gate

`.github/workflows/ci.yml` in the app:

```yaml
name: CI
on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review, converted_to_draft, labeled]
  push:
    branches: [main]
permissions:
  contents: read
  issues: read # job Issues reads the linked issues
  pull-requests: write # job Issues puts a pull request back to draft
concurrency:
  group: ${{ github.workflow }}-${{ github.event.pull_request.number || github.ref }}
  cancel-in-progress: true
jobs:
  ci:
    name: CI
    uses: motom001/basis-app/.github/workflows/node-ci.yml@<commit> # workflows/v1.2.0
    with:
      command: npm run check # fast checks, every push that changes code
      slow-command: npm run e2e # optional: only when ready, with the label "preview", or on main
      checks-on-draft: false # heavy jobs wait for "Ready for review" (issue lifecycle)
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

`lint` (default `true`) and `oxlint-version` control the lint job: [oxlint](https://oxc.rs) with the repository's
`.oxlintrc.json`, or else the family's from `@basis-app/tooling` (see "Shared configuration" below). Findings appear at the lines of
the pull request; warnings fail too. The family's rules: the `correctness` category (ESLint and typescript-eslint
"recommended" and React hooks), plus `prefer-const`, `eqeqeq`, `no-var`, `no-explicit-any` (not in tests) and
`consistent-type-imports`. Turned off on purpose: the React Compiler rules (we do not use it), `no-useless-spread`
(copies before changing a collection are intended), and the vitest style rules that reject `expect` in setup hooks or
fake servers and messages as second argument. An exception in code names the rule and a reason:
`// oxlint-disable-next-line rule -- why`. Locally in basis-app: `npm run lint`.

`actionlint` and `hadolint` (both default `true`) control the job "Workflows and Dockerfiles". It is fast, so drafts
get it too. [actionlint](https://github.com/rhysd/actionlint) checks the files in `.github/workflows` when one of
them changed, with [shellcheck](https://www.shellcheck.net) for the scripts of `run` steps;
[hadolint](https://github.com/hadolint/hadolint) checks every Dockerfile of the repository, if there is one. Both
run from images pinned to a digest and show their findings at the lines of the pull request; every finding fails the
gate. An exception names the rule and a reason: in a script `# shellcheck disable=SC2016 # why` above the line, in a
Dockerfile `# hadolint ignore=DL3018` above the line with the reason in the comment before it, or for the whole
repository in `.hadolint.yaml`.

`license-check` (default `true`), `license-allow` and `license-exceptions` (default
`.github/license-exceptions.json`) control the licence check: every package in `package-lock.json` must carry a
licence that fits Apache-2.0. See [Licences, SBOM and licence overview](licenses.md).

The gate always reports. When only docs changed, the checks are skipped and the gate passes. When a check
fails or is cancelled, the gate fails.

Whether a pull request is a draft, the run asks GitHub instead of trusting its event: a push and "Ready for review"
within a few seconds start two runs, and the one that is left may be the one made for the draft. If GitHub does not
answer, the checks run. At the end the gate asks once more: when checks were skipped because of the draft and the pull
request is ready by now, it fails and asks for "Re-run all jobs".

## Shared configuration

The package `@basis-app/tooling` holds the family's configuration. An app keeps only thin files that extend
it, so a stricter rule reaches every app through a new version (Dependabot brings it like any other package).

```sh
npm install --save-dev @basis-app/tooling
```

| Tool               | The app's file            | Content                                                                                    |
| ------------------ | ------------------------- | ------------------------------------------------------------------------------------------ |
| oxlint             | `.oxlintrc.json`          | `{ "extends": ["./node_modules/@basis-app/tooling/oxlint.json"] }`                         |
| Prettier           | `.prettierrc.json`        | `"@basis-app/tooling/prettier"` (100 characters, double quotes)                            |
| TypeScript         | `tsconfig.json`           | `{ "extends": "@basis-app/tooling/tsconfig.base.json", "include": ["src"] }`               |
| Vitest             | `vitest.config.ts`        | `testDefaults` or `project(name, config)` from `@basis-app/tooling/vitest`                 |
| knip               | `knip.config.ts`          | `export default { ...base, entry: [...] }` with `base` from `@basis-app/tooling/knip.json` |
| dependency-cruiser | `.dependency-cruiser.cjs` | `extends: "@basis-app/tooling/dependency-cruiser"`, plus the app's layers (optional)       |
| gitleaks           | `.gitleaks.toml`          | `[extend]` with `path = "node_modules/@basis-app/tooling/gitleaks.toml"`                   |

The TypeScript base is `strict` with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. oxlint's
`extends` takes a path, not a package name, hence `./node_modules/...`. The lint job of `node-ci.yml` installs
just this package, in the version of the lockfile, when the app's `.oxlintrc.json` extends it; an app without a
`.oxlintrc.json` gets the rules of the basis-app release its call is pinned to. basis-app itself uses the same files: its root
`.oxlintrc.json`, `.prettierrc.json` and `tsconfig.base.json` extend `packages/tooling`.

**Overriding one rule.** The app's own file names the rule and the reason, next to the rule, and the package
stays as it is. When the reason holds for every app, change the package instead.

```jsonc
// .oxlintrc.json
{
  "extends": ["./node_modules/@basis-app/tooling/oxlint.json"],
  "rules": {
    // Off until the old importer is replaced (#123): it reads untyped CSV rows.
    "typescript/no-explicit-any": "off",
  },
}
```

```jsonc
// tsconfig.json
{
  "extends": "@basis-app/tooling/tsconfig.base.json",
  "compilerOptions": {
    // Off until the folders are moved over one by one (#456).
    "noUncheckedIndexedAccess": false,
  },
}
```

A single place in code is excepted in the code itself: `// oxlint-disable-next-line rule -- why`.

## Baseline of existing findings

A stricter rule would turn every repository red that already has code. The baseline lets it start anyway: the
findings of today are listed in `.github/findings-baseline.json`, new code is fully strict, and the count may never
rise. A repository without findings needs no such file; then every finding fails, as before.

**Create it.** Once, with the stricter configuration in place, and commit the file:

```sh
npx basis-baseline write oxlint
```

The command comes with `@basis-app/tooling` and runs the oxlint installed in the repository. Keep it at the version of
`oxlint-version`, so that both find the same.

**What it holds.** Per file and rule the number of findings:

```json
{
  "oxlint": {
    "src/import.ts": { "typescript/no-explicit-any": 3 }
  }
}
```

**What the job "Lint" checks** as soon as the file exists:

- A finding that is not listed fails, at its line. With more findings of a rule in a file than listed, all of them are
  shown, because nobody can tell which one is new.
- A listed finding that is fixed must leave the list in the same pull request: `npx basis-baseline write oxlint`.
- The count of a rule must not be higher than on the target branch. Entries may move to another file, for example when
  code moves.
- A syntax error can never be listed.

**A new or stricter rule** brings findings nobody has just written. Only then a count may rise, with a reason under
`raised`, new in the same pull request (`"<tool> <rule>"`). It counts once; the next rise needs a new reason:

```json
{
  "raised": { "oxlint eslint/complexity": "New limit of 20 (#123)" },
  "oxlint": {}
}
```

**Shrink it.** Fix a few findings whenever a file is touched anyway, write the baseline again and commit both. When it is
empty, delete the file.

## Dead code and unused packages

With a `knip.config.ts` in its root, the job "Lint" also runs [knip](https://knip.dev): files nobody imports, exports
nobody uses, packages that are listed but unused or used but not listed. A repository without the file is not checked;
`knip: false` turns it off, `knip-version` sets the version.

```ts
// knip.config.ts
import base from "@basis-app/tooling/knip.json" with { type: "json" };

export default {
  ...base,
  // Where the app starts; everything that cannot be reached from here is dead.
  entry: ["src/main.tsx", "server/main.ts", "src/**/*.test.{ts,tsx}"],
  project: ["src/**/*.{ts,tsx}", "server/**"],
};
```

- **In a package that others install,** the entries are the sources behind its `exports`: what they export counts as used.
- **What was unused before** goes into the baseline (above): `npx basis-baseline write knip`. Only exports, types and enum
  members can be listed, by name. Unused files and packages are few, so they are fixed or excepted at once.
- **An exception** goes into `knip.config.ts` with a reason next to it (`ignoreDependencies`, `ignoreBinaries`,
  `ignoreIssues`), for example a file only a bundler alias knows.

basis-app's own configuration is an example with several packages: [`knip.config.ts`](../../knip.config.ts), locally
`npm run knip`.

## Secrets and personal data

The job "Secrets and personal data" looks at every file of the repository, in drafts and for docs-only changes too: what
is pushed to a public repository is public, whatever it is for. Its report names place and kind, never the finding itself.

**Secrets.** [gitleaks](https://github.com/gitleaks/gitleaks) with the rules of `@basis-app/tooling` finds tokens, keys and
passwords, and every finding fails. **A real one:** revoke it first, then remove it. A made-up one in a test goes into the
repository's own `.gitleaks.toml`, as narrow as possible and with a reason; `secret-scan: false` turns the scan off:

```toml
[extend]
path = "node_modules/@basis-app/tooling/gitleaks.toml"

[[allowlists]]
description = "Made-up key that the test of the import has to refuse."
paths = ['^src/import\.test\.ts$']
```

**Personal data.** `scripts/personal-data.mjs` finds phone numbers, IBANs with valid check digits, e-mail addresses and
German postal addresses. Use data that passes by itself:

| Kind           | Made up and allowed                                                                                                                                                                                 |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phone number   | `+49 351 1234567`, the [numbers reserved for films](https://bundesnetzagentur.de/DE/Fachthemen/Telekommunikation/Nummerierung/DramaNumbers/artikel.html) such as `030 23125 000`, `+1 212 555 0123` |
| IBAN           | `DE89 3704 0044 0532 0130 00` and other examples of the banks, or wrong check digits                                                                                                                |
| E-mail address | `anna@example.org`, `anna@shop.invalid`                                                                                                                                                             |
| Postal address | `Musterstraße 1, 12345 Musterstadt`                                                                                                                                                                 |

Until `.github/personal-data-exceptions.json` exists, findings are only warnings, so a repository can look at them first.
Then create the file (`[]` is enough) and they fail. Made-up data that is needed all the same goes in with a reason, by
its text, or by file and kind for a test full of examples:

```json
[
  { "text": "<the text as it stands in the file>", "reason": "Example of the notation" },
  {
    "file": "src/mail.test.ts",
    "kind": "e-mail address",
    "reason": "Made-up names at real providers"
  }
]
```

`personal-data: false` turns the check off, `personal-data-exceptions` names another file. The check knows patterns only:
it finds no names, photos or floor plans, so look yourself as well.

## Image

`image.yml` builds the app's container image from the repository root. It passes three build arguments that a
Dockerfile may declare: `APP_VERSION`, the next patch of the version in `version-file` (default
`package.json`) plus `-next.<date and time>`, like the npm `next` channel; `APP_COMMIT`, the commit; and
`APP_BUILT`, the time of the build. The app copies them into its own variables, for example
`ARG APP_VERSION` and `ENV CUSTOSHOME_VERSION=$APP_VERSION`, so its Workbench names the build.

An app whose every image is a release sets `release: true` and calls `image.yml` from its release workflow, after
release-please made the release: the image then carries exactly the version in `version-file`, without `-next…`, and is
pushed with that version as a tag, next to `next` and `sha-<commit>`. DomusPagina does it this way.

Before anything is pushed, the amd64 image is scanned with [Trivy](https://trivy.dev) for known vulnerabilities in its
OS and npm packages. A vulnerability of `scan-severity` (default `critical`) or worse that has a fix fails the
run, so the image is not published. One that does not apply goes into `scan-exceptions` (default
`.github/image-exceptions.json`) with a reason and an end date, like the audit exceptions; when `until` has passed,
the run fails until someone looks again:

```json
[
  {
    "vulnerability": "CVE-2026-0000",
    "reason": "Why it does not apply here",
    "until": "2027-01-31"
  }
]
```

The counts per severity are in the job summary. The findings go as SARIF to **Security → Code scanning** (category
`image-<image>`) when the calling job grants `security-events: write`; `image.yml` declares no permissions of its own
and takes those of its caller, so a caller without it keeps working and only the upload is left out. `scan: false`
turns the scan off. Several images of one repository keep their own build cache (`cache-scope`, default the image
name).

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
    uses: motom001/basis-app/.github/workflows/pr-title.yml@<commit> # workflows/v1.2.0
```

## Labels

One label set for the family: basis-app's `.github/labels.yml` holds the shared groups (`type`, `size`,
`severity`, `status`, `confirmation`, `language`); an app's own `.github/labels.yml` holds only its `persona:*` and `package:*` labels and
groups of its own. A group is declared once in the file, before its labels:

```yaml
- { group: "size", exclusive: true, required: true }
- { name: "size:S", color: "e6f4ea", description: "Up to about a day" }
```

`exclusive` means an issue keeps only the label put on last, `required` that the weekly list names open issues
without one, `own` that every repository lists its own labels of the group (`persona`, `package`). An app renames
its old labels into the shared ones with aliases only, so its issues keep them:
`- {name: "type:feature", aliases: ["Feature"]}`.

Three reusable workflows use the files; none is part of the gate:

- `labels-sync.yml` syncs both files to GitHub (dry run on pull requests), `labels-report.yml` keeps one summary
  issue "Issues with missing labels", edited weekly and closed when nothing is missing. One caller,
  `.github/workflows/labels.yml`, runs both: on a push that changes the labels and on Monday morning (template in
  the header of `labels-sync.yml`).
- `labels-exclusive.yml` runs when a label is added to an issue or pull request and removes the older labels of
  its group. It checks out no pull request code; its token starts no further run. The caller uses `pull_request`,
  because GitHub blocks `pull_request_target` in public repositories, and leaves out pull requests from forks, whose
  token may not change labels. Caller `.github/workflows/exclusive.yml`, template in the header of
  `labels-exclusive.yml`.

## Contributor terms

Whoever contributes for the first time agrees once to the [contributor terms](../contributor-terms.md) (Apache License 2.0 and Developer Certificate of Origin), with one
sentence as a comment. Two parts work together:

- **`contributor-terms.yml` asks.** It writes the comment, stores the agreement in the branch `contributor-terms` of the repository
  and starts the gate again. It runs with write access and therefore never touches code of the pull request. The end
  of the title check starts it, because GitHub blocks `pull_request_target` in public repositories. The
  caller is `.github/workflows/first-contribution.yml`, template in the header of `contributor-terms.yml`.
- **The gate waits.** With `contributor-terms: true` the last step of `CI / Gate` fails while the author of the pull request or of
  a commit has not agreed. It only reads. No further required check is needed, and a pull request of Dependabot passes.

Both read the agreements of every repository in basis-app's `.github/contributor-terms.json`, so once is enough. A new repository
is added there. The same file holds the version: when what people confirm changes, the version
goes up and everybody is asked again; a corrected typing error changes nothing.

GitHub holds back the runs for a first-time contributor from a fork until the maintainer approves them, so the
comment appears only then.

## Ask the reporter

`confirmation.yml` asks the person who reported an issue from outside whether it is solved, and closes the issue
after the answer or after 14 days without one. What happens when, and what the maintainer does, is in the
[issue lifecycle](issue-lifecycle.md#issues-from-outside). An app needs two things:

- the labels `confirmation:*` and `language:*`, which `labels-sync.yml` brings,
- the caller `.github/workflows/ask-reporter.yml`, template in the header of `confirmation.yml`. It is not part of
  the gate and takes a runner only for issues from outside and once a day for the deadlines.

## Ruleset

Copy `.github/rulesets/main.json` from basis-app into the app and apply it as described in
`.github/rulesets/README.md`. The names of the calling jobs (`CI`, `Title`) are part of the check names, so
keep them.

## Releases

basis-app releases its packages in three npm channels (`AGENTS.md`, "Releases"):

| Channel  | When                              | How                                                                                   |
| -------- | --------------------------------- | ------------------------------------------------------------------------------------- |
| `next`   | nightly, when a package changed   | `publish.yml`, job "Nightly next": `<next patch>-next.<date and time>`                |
| `beta`   | weekly, Monday morning            | `release.yml` opens the release pull request, auto-merge; `publish.yml` publishes     |
| `latest` | daily check, after 7 days in beta | `publish.yml`, job "Promote to latest", held back by any open `severity:critical` bug |

A `next` package that needs another package of basis-app gets exactly that package's newest `next` version, because
a range like `^0.6.0` never matches a prerelease.

release-please reads the Conventional Commits since the last release and writes the versions and the
`CHANGELOG.md` of each package (`.github/release-please-config.json`, `.github/release-please-manifest.json`). So feature
pull requests do not bump versions.

Set up once by the maintainer:

1. **Release token.** GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token:
   resource owner `motom001`, only the repository `basis-app`, permissions Contents and Pull requests
   **Read and write**, expiry one year. Save it in basis-app → Settings → Secrets and variables → Actions as
   `RELEASE_TOKEN`. The release pull request is then made by you, so its checks run and count for the
   ruleset; with the workflow's own token they never start.
2. **Auto-merge.** basis-app → Settings → General → Pull Requests → "Allow auto-merge". Apply the ruleset
   first (`.github/rulesets/README.md`), otherwise auto-merge does not wait for the checks.
3. **npm dist-tags.** On npmjs.com, in the trusted publisher of each package (`@basis-app/ui`,
   `@basis-app/workbench`, `@basis-app/packages`, `@basis-app/server`), allow dist-tags, so that "Promote to
   latest" may move the tag `latest`.
4. **A new package.** npm offers the trusted publisher only for a package that exists. The first release of a
   new package (the nightly `next`, or Actions → Publish → Run workflow with channel `next`) therefore uses the
   secret `NPM_TOKEN`. Then add the trusted publisher on npmjs.com (package → Settings → Trusted publishing:
   GitHub Actions, owner `motom001`, repository `basis-app`, workflow `publish.yml`, dist-tags allowed) and
   delete `NPM_TOKEN` again. A package at version `0.0.0` waits for its first release pull request before it
   goes to `beta`.

## Dependabot

Copy `.github/dependabot.yml` from basis-app: grouped, 7 days cooldown, at most 3 open pull requests,
prefix `chore` (npm) and `ci` (Actions), so that its pull requests pass the title check. The ecosystem
`github-actions` also moves the pinned calls of basis-app's workflows to the newest `workflows/v…` release
(see "Pinned workflows"):

```yaml
version: 2
updates:
  - package-ecosystem: npm
    directory: /
    schedule:
      interval: weekly
    cooldown:
      default-days: 7
    open-pull-requests-limit: 3
    commit-message:
      prefix: chore
      include: scope
    groups:
      dev:
        dependency-type: development
      prod:
        dependency-type: production
  # Actions and the reusable workflows of basis-app, pinned to a commit with the tag as a comment.
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: weekly
    cooldown:
      default-days: 7
    open-pull-requests-limit: 3
    commit-message:
      prefix: ci
      include: scope
    groups:
      actions:
        patterns: ["*"]
```

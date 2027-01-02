# Working rules of the basis-app family

These rules hold in every repository of the family. Each app links here from its own `AGENTS.md` and adds only what is special to it (personas, milestones, checks). Where an app says something different, the app wins for that app.

## Language

- Code, commit messages, pull requests and docs in **English**. German is the first further language: every text a person sees exists in German too, complete.
- Talk with Thomas in **German**.
- **One word per thing,** the same in every app: the [glossary](docs/glossary.md) (`docs/glossary.yml`) names each word with its meaning, German and English, who meets it and whether it is plain or technical. A new word on a screen comes with its entry.

## Documentation

- **Describe how it is today,** and why: what is it, what is it for, when does one need it. Not how it came to be: no issue or pull request numbers in headings or text, no "moved from", "new since" or "used to be". History belongs in the changelog, the commits and the issues.
- **A decision record shows the aim and its reasons.** Alternatives that were turned down stay where they explain the why. A decision that no longer holds is worked into the one that does; its number and address keep working.
- **A picture** helps where parts work together or something has a sequence. Those of the decision records are drawn by `scripts/adr-pictures.mjs`.
- **The README of a package** begins with "What is in it", "What it is for" and "When you need it", in English and German with the same headings. In basis-app a test checks this and the issue numbers (`website/handbook/handbook.test.mjs`).
- **Every app has a website and publishes its manual there,** English and German; GitHub Pages is enough. The website says what the app is, for whom and how to get it. A manual that only lies in the repository does not reach the people who use the app.
- **Every manual is built alike and shows the app:** the same name, the same areas, the same place for the search, and a screenshot on each page that explains something on a screen. Videos are welcome, not required ([manual](docs/guides/website-and-readme.md#manual)).
- **The website is for people who want to get to know and use the app, the README for those who open the repository.** The website may be playful; the README is sober, begins with one sentence that says what the app is, and leads to the website before it gets technical. Header, footer, catalogue and badges are the same everywhere ([website and README](docs/guides/website-and-readme.md)).
- **Every website has a legal notice and a privacy policy,** English and German, linked in the footer of each page. They are given: link to those of basis-app.de, which hold for every website of the family, and do not ask Thomas for data or texts ([legal notice and privacy policy](docs/guides/legal-pages.md)). An app that other people run never names him as its operator.
- **A new or changed rule brings its line in the [checklist for auditing an app](docs/guides/app-audit.md)** in the same pull request.

## Commits and pull requests

- The **author** of every commit is a human (Thomas, `motom001`). Claude appears only as co-author, with exactly one line at the end: `Co-Authored-By: Claude …`.
- **No session links** and no other links to Claude sessions, chats or artifacts: not in commits, pull requests, issues or code. The only exception is the one automatic footer "Generated with Claude Code" at the end of a pull request description.
- Commit messages follow **Conventional Commits** (`feat:`, `fix:`, `docs:`, `chore:` …); versions and changelogs are derived from them.
- **Squash merge** with a message written for the purpose: a short summary, exactly **one** `Co-Authored-By` line at the very end, no chained single commits, no duplicate co-author lines.
- Pull requests of the development perspective (Claude) **may be merged after green CI** when these rules are met.
- **Whoever contributes for the first time agrees once** to the [contributor terms](docs/contributor-terms.md) (Apache License 2.0 and Developer Certificate of Origin), with one sentence as a comment in the pull request. It holds for the whole family; the gate fails until then. Nobody agrees for somebody else, and no thread merges around it.
- **Branch names** start with the number(s) of the issue(s) they work on, then a few words: `50-workbench-frame`, `33-34-backup-recycle-bin`. A branch without an issue names its topic (`docs-branch-names`). No generated names such as `claude/project-thread-…`.
- **The state of a pull request is always true,** like the status of an issue. **Draft:** not to be merged yet, because it is still being worked on or waits for something. **Ready for review:** complete, may be merged as soon as CI is green. Whoever wants to add something or wait puts it back to draft first.
- **Every draft says why in a comment:** why it is a draft, what it waits for (with a link) and who goes on with it. When that changes, a new comment says so ([state of a pull request](docs/guides/issue-lifecycle.md#state-of-a-pull-request)).
- Put small changes on the same topic into one pull request.
- Pull requests that change a screen show screenshots, made with the demo data.

## Issues

- **Title:** short and to the point, naming the core ("Columns cannot be resized", "Connect to Home Assistant").
- **Body** in one of two forms:
  - "As <persona> I have <need or problem>, so that I <…>, and what matters to me is <…>."
  - "As <persona> I wish for <…>, so that I <…>."
- **Always tag:** persona, type, size (and severity for bugs), milestone, and the GitHub issue type (`Feature`, `Bug`, `Task`). The family shares one label set (basis-app's `.github/labels.yml`); each app's own file adds its personas and packages. `type`, `size`, `severity` and `status` keep one label each, and a weekly summary issue lists what is missing (`docs/guides/ci.md`, "Labels").
- **Lifecycle:** GitHub's issue status, not labels: Draft (new, refinement, no pull requests) → Backlog (approved; collaborators, or a thread when Thomas says "approved" there) → Todo (a thread took it over) → In progress (draft pull request with `Closes #n`) → In review (ready for review) → Done (merge) or Not planned. The thread always sets the status itself ([issue lifecycle](docs/guides/issue-lifecycle.md), [CONTRIBUTING.md](CONTRIBUTING.md)).
- **Nothing lies around.** An open issue is something broken or something that gets built; an idea or a concept is a discussion. An issue without a word for 90 days is built, moved to the discussions or closed as Not planned, and one with `status:deferred` says when it is looked at again. A pull request without a word for 14 days is finished, or closed with the reason.

## Discussions

Every repository has GitHub's discussions on. They hold what is no work yet, so that the issues show only what is to be built:

- **Ideas and concepts** that nobody builds yet go into the category **Ideas**, from people outside as well as from us. Once one is to be built, it becomes an issue that links the discussion, and a comment in the discussion names the issue ([from the idea to the issue](docs/guides/issue-lifecycle.md#before-the-issue-ideas-and-concepts)).
- **Who uses an app** tells it under **Show and tell**: since when, with which version, what it runs on and how it was installed. Everything there is optional; an app never sends such data by itself.
- **The same forms everywhere,** in English and German. The defaults for all repositories lie in [motom001/.github](https://github.com/motom001/.github). An app brings its own two forms (`.github/DISCUSSION_TEMPLATE/ideas.yml` and `show-and-tell.yml`, written by the starter) with its name, its personas and the ways it is published, and may ask more.

## Personas

Every feature and every issue starts from a persona of the app: who needs it, in which situation. Each app keeps its personas in its own docs (Ablago: `motom001/dms-grundlagen/personas`, DomusVox: `docs/concept/02-personas-use-cases.md`).

## Releases

Releases run automatically in three channels:

- `next`: from every merge (or bundled nightly),
- `beta`: weekly, the release pull request is merged automatically once its checks pass,
- `latest`: after at least 7 days without a critical bug.

Versions and changelogs come from the commits: feature pull requests **do not bump versions** or edit `CHANGELOG.md`; the weekly release pull request does that (basis-app: `docs/guides/ci.md`, "Releases").

**How versions count,** unless the app chooses its own way and says so in its `AGENTS.md`:

- A new app starts at `0.1.0`. A release with only fixes raises the last number (`0.1.1`), one with a feature the middle one (`0.2.0`). Before `1.0.0` a breaking change raises the middle number too, afterwards the first. `1.0.0` is a decision of a human: the app is ready for everyday use.
- **The number rises with every release,** whatever way the app chooses. An app never stays at its first version with only the commit changing behind it.
- A build between two releases shows the last release and a short commit (`0.4.0+1a2b3c4`), an image of `next` the version `image.yml` gives it. People never see a whole commit.

**Debian packages come through one address.** An app that has one puts its `.deb` files for amd64 and arm64 on its release and stands in [basis-app-apt](https://github.com/motom001/basis-app-apt) (`https://apt.basis-app.de`), so that people add one address and one key for all apps. It builds them with the [shared tool](docs/guides/debian-package.md), which tries each package before anybody gets it; only an app with a database server of its own has packaging of its own. No app builds an apt archive of its own; the manual names the shared address ([how to add an app](https://github.com/motom001/basis-app-apt/blob/main/docs/add-an-app.md)).

**Home Assistant gets the apps through one address too.** An app offered there has its description in [homeassistant-apps](https://github.com/motom001/homeassistant-apps), and nowhere else; code and image stay with the app ([how an app gets in](https://github.com/motom001/homeassistant-apps/blob/main/docs/add-an-app.md)).

**No app is obliged to offer either,** but what it offers goes through the shared place. A further way, such as another store or package format, is talked over with Thomas first, so that it gets one shared place as well.

**Every way to install that the website or the README names works,** and leads to the same current version. A way nobody keeps up is taken out.

## Never personal data

No real addresses, names, photos, floor plans, scans, device IDs, tokens or keys: not in code, issues, screenshots, examples or test data. Use made-up data (Ablago's demo files, DomusVox's demo house).

## Costs

No extra money. Repositories stay public so GitHub Actions minutes are free; keep CI lean (cancel superseded runs, skip code checks for docs-only changes).

## CI

All repositories of the family share the same runners. One push that starts many jobs makes everyone wait, so CI follows a job budget:

- **One gate.** Every repository requires only the checks that always report: `CI / Gate` and `Title / Conventional Commits`. A skipped job counts as passed, so docs-only pull requests never wait forever. The ruleset lives as code in `.github/rulesets/`.
- **Drafts get the fast checks only.** Slow jobs (browser engines, benchmarks, journeys, preview images) run when a pull request is ready, carries the label `preview`, or on main. Where a repository sets `checks-on-draft: false` (basis-app, CustosHome), drafts run only the issue check and every other job waits for "Ready for review"; a pull request whose issue is still in Draft goes back to draft ([issue lifecycle](docs/guides/issue-lifecycle.md), "CI").
- **A new push cancels the old run.** Every workflow has `concurrency` grouped by pull request number (`${{ github.workflow }}-${{ github.event.pull_request.number || github.ref }}`) with `cancel-in-progress: true`, label events included. Only publishing never cancels.
- **Shared workflows, no copies.** The apps call the reusable workflows of basis-app (`node-ci.yml`, `pr-title.yml`, `registry.yml`) instead of copying them; a CI fix is made once in basis-app (`docs/guides/ci.md`).
- **Pinned workflows, never `@main`.** basis-app releases its reusable workflows with its weekly release (tag `workflows/v1.2.0`, release-please). An app pins every call of a basis-app workflow and every action to the full commit with the tag as a comment (`uses: motom001/basis-app/.github/workflows/node-ci.yml@<commit> # workflows/v1.2.0`); Dependabot (`github-actions`, weekly, grouped, 7 days cooldown) moves the pins. What a workflow loads from basis-app (scripts, the family's `oxlint.json`, labels) comes from the commit it was called with (`job.workflow_sha`), never from `main`. For a security fix basis-app makes a release in between and the apps move their pins at once. basis-app's own callers use the local files (`./.github/workflows/...`). Details: `docs/guides/ci.md`, "Pinned workflows".
- **Pull request titles follow Conventional Commits**, Dependabot too (prefix `chore` or `ci`, grouped, 7 days cooldown, at most 3 open pull requests).
- **Audit exceptions run out.** `npm audit` fails on high advisories. One that does not apply goes into `.github/audit-exceptions.json` with a reason and an end date (`until`); when it runs out, CI fails until it is looked at again.
- **Code scanning has no open findings,** whatever their level. Each is fixed, or dismissed on GitHub with a reason that holds for this place in the code; a hole in something the image brings along waits for the next base image at most, and the reason says so.
- **Code is linted.** oxlint runs in `node-ci.yml` (job "Lint") with the family's rules from `@basis-app/tooling`, unless a repository brings its own `.oxlintrc.json` (which should only `extends` them); an exception in code names the rule and a reason (`docs/guides/ci.md`). Workflow files and Dockerfiles are checked too (actionlint with shellcheck, hadolint; job "Workflows and Dockerfiles").
- **Images stand on the released base.** An app builds the last stage of its image on `ghcr.io/motom001/basis-app-node`, pinned by digest, and runs no `apk upgrade` of its own. What it adds under GPL, LGPL or MPL stands beside the app as a program or system library and gets a reason in `.github/image-licenses.json`; AGPL, SSPL, BUSL and the like never go in (`docs/guides/licenses.md`).
- **Licences are checked.** Every package in `package-lock.json`, runtime and build, must carry a licence that fits Apache-2.0 (job "Licenses" of `node-ci.yml`); one that does not goes into `.github/license-exceptions.json` with its licence and a reason. Releases carry an SBOM (CycloneDX and SPDX) and a licence overview, images an SBOM attestation (`docs/guides/licenses.md`).
- Every job has a `timeout-minutes`; actions are pinned to a commit.

## Operations and security

These principles hold for every app of the family; Ablago brought them, CustosHome follows them.

- **Never run as root.** In a container, root is used only for the first moment of the start: find the user for the data folder, hand over what belongs to root, add the groups of mounted sockets, drop root for good. The app itself runs as an unprivileged user without capabilities (`startAsDataOwner` of `@basis-app/server`, `docs/guides/server.md`, "Container start").
- **Nothing to set by hand.** No PUID/PGID, no group ids, no `chmod 777`: the container reads owners and groups from what is mounted. When it still cannot write, the log names the folder, the ids and the fix.
- **Own user ids for what runs on behalf of others,** where the platform allows it: package runners, document tools and other helpers run under their own user, separate from the app, with limits on memory, time and files (Ablago: `ablago-werkzeug`, 61000). Code that runs in the app's own process (WASM in worker threads) is kept apart by its sandbox instead.
- **The compose file allows only what the start needs:** `cap_drop: [ALL]`, `cap_add: [SETUID, SETGID, CHOWN]`, `no-new-privileges`, `read_only` with a tmpfs for `/tmp`, and only the ports people need.
- **No network counts as safe.** An app cannot tell for sure whether a request comes from the local network, so it treats every request as if it came from the internet. Sign-in and rights protect it everywhere alike; no rule and no new feature trusts an address because it looks local. An address may only **close**: refuse something, or offer it at home only, as an extra on top of the sign-in or code that is asked for everywhere. It never **opens** anything. So the emergency code is taken at home only, unless the admin allows the internet, and it is asked for at home as well.
- **Enable, do not patronise.** How an app is reached and secured is the admin's decision. An app may open its port; it explains and gives hints, but it neither demands protection nor checks for it.
- **The manual says how to run the app safely.** Every app has a page for its admin, English and German: what the app and each of its tools may do, which data lies in it and where, how the data is processed and where it is passed on, and what the admin should take care of: access from outside, sign-in, updates, and a backup that also lies in a separate place. The starter writes the page as `docs/run-safely.md`.
- **The image says who it is.** Every app sets the labels `de.basis-app.schema` and `de.basis-app.id` beside title and source in its Dockerfile, so that others show it with its name without keeping a list. They are only for showing and sorting, never for rights or trust (`docs/guides/container-labels.md`).
- **Variables carry the app's prefix** (`CUSTOSHOME_`, `ABLAGO_` …), and none is required; old names work for a while with a warning.
- **An update loses nothing.** Whoever comes from an older release starts the new image on the same data folder, and everything is there; steps in between that are needed stand in the release notes.
- **Quick in usual use.** Every app says beside its personas how it is usually used: how many entries of its main kinds, people and devices an ordinary household or office has, and how many a large one. With the large one it opens its lists and answers its search within about a second on an ordinary home server.
- **A security hole stays private until the fix is out,** and the fix goes the [way of a security fix](docs/guides/issue-lifecycle.md#a-security-fix), also when nobody at hand may make a private draft on GitHub.
- Packages for Windows or other platforms follow these principles in spirit: a service account without admin rights, data only in its own folder.

## What every app has

People who know one app find their way in the next. These parts are the same everywhere, the starter (`npm create @basis-app`) writes them, and an app that leaves one out says why in its own `AGENTS.md`:

- **Two places: the work area and the Workbench.** The work area is where people work every day; the app names it as it fits (Ablago: Ablage; elsewhere Dashboard, Rooms …). The Workbench is where the app is run, and it is called **Workbench** (German **Werkbank**) in every app. Both stand next to each other in the app bar; who manages nothing sees only the work area. An app never has only a Workbench.
- **The work area has at least two columns,** better three: views, list, the chosen item (`WorkArea`).
- **Everything works on a phone too:** from a width of 320 pixels, with at least 44 × 44 pixels for everything to tap, and nothing that only hovering shows ([small screens](website/handbook/pages/small-screens.md)).
- **My account is a window** over the page the person was on, with all its groups (`MyAccountDialog`), opened from the name at the top right. No page of the app's own for it.
- **A small round picture beside the name** at the top right: the one the person chose in My account, otherwise their initials.
- **Its own logo,** not the placeholder of the starter: in the app, on the sign-in page, in the browser tab, on the website and in the README, and as a file in the repository ([logo](docs/guides/logo.md)).
- **"Report an error" and "About ‹app›" in the menu under the name,** the last entries above "Sign out" (`report` and `about` of the app bar, `ReportDialog`, `AboutDialog`). "About" is a small window with logo, version, licence, source code, manual, what is new and "Support the project". Reporting and the area "Reported errors" of the Workbench belong together: an app has both or neither. A form nobody reads is as useless as a list nobody can add to (`errorsArea`).
- **The Workbench brings the standard areas:** users with the sign-in protection, region, languages, designs, logging, log, errors, maintenance mode, system health and versions (`standardAreas`). The app says for each whether it shows from the start or is hidden. Hide what few people need, do not leave it out: a hidden area is found by the search and shown with one click. Only an area that cannot work in the app is left out, such as users in an app without accounts.
- **The Workbench has its search** in the app bar, at the top in the middle: areas, the settings on their pages with their values, what the app adds, and **the manual** (`useWorkbenchSearch`; the server prepares it with `search` of `createWorkbenchServer`).
- **The start page is there from the first second of the container,** however long the app still needs, for example for its database. It says in plain words what is going on and goes on by itself: on the first start to the setup assistant, otherwise to the app. Nobody has to look into the log (`listenEarly`, [start page](docs/guides/status.md)).
- **The first start is a setup assistant in the browser:** as long as an app has no account, every page leads to it; it asks for the language and the person's own account, plus what the app needs, and signs in at the end (`FirstSetup`). No account made beforehand, no password in the log, no setup code: whoever opens the fresh app first sets it up. The assistant and the manual say so. Thomas has weighed this risk and accepts it on purpose: it is settled, so do not ask him again and do not add a code or another barrier. Once an account exists, the assistant is closed for good. The README and whoever hands over a new app say "open the address and set it up", never "look into the log".
- **Passkeys** are on wherever people sign in, next to password and second factor.
- **Sign-in protection comes with the users.** An app that has user accounts also has the area **Sign-in protection** (German **Anmeldeschutz**) next to **Users**, with all its parts: how many failed tries are allowed, what is never locked, a second factor or a passkey required, sign-in through a provider (OpenID Connect), and the locked sign-ins with "Unlock". Emergency access is the app's choice.
- **The version card** on the overview leads to the area Versions, where the app looks for newer ones.
- **The log tells the normal course,** not only warnings: an app writes as much as helps to understand later what happened, each change and each background job as `info`, single steps as `debug`, never secrets ([what belongs in the log](docs/guides/build-an-app.md#what-belongs-in-the-log)). The admin chooses in the area Logging how much is kept, where, how long, and whether it goes to a log server (`startLog`, `logRequests`, `auditToLog`, `LOGGING_AREA`).
- **System health in the Workbench:** CPU, memory and network of the container with the last hour, the whole server as far as the container sees it, the running processes, and how full the app's and the mounted folders are (`createSystemHealth`, `HealthPage`).
- **"Support the project"** stands at the bottom left, in the work area and in the Workbench, and in "About ‹app›": a quiet link, no question and no reminder. In the apps of the family it leads to `https://github.com/sponsors/motom001`. Their repositories show it too, whether app, registry or website: the button "Sponsor" and a badge in the README.

How to build them: `docs/guides/build-an-app.md`, "What every app has".

## Shared base

What more than one app needs (building blocks, three-column frame, Workbench, accounts, backup …) goes into `basis-app` as a package, not into one app. A fix there reaches every app through a new version; never copy code between the apps.

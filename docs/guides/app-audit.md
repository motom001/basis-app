# Audit of an app

**English** · [Deutsch](app-audit.de.md)

A checklist that compares one app with the rules of the family: interface, Workbench, manual, sign-in, operation, data and repository. It is for whoever audits an app (persona Mo) and for Dana, who wants to know beforehand what will be looked at. Use it before the first release of an app, after a large change, and when all apps are gone through together.

The rules themselves stand in [AGENTS.md](../../AGENTS.md) and the guides. This page adds none: every line links the rule it comes from, and where the two differ, the rule wins.

## How an audit goes

1. **Name what is audited:** the app, its version and the commit. An app that is put back on purpose is left out, and the report says so.
2. **Look in three places:** the code on `main`, the running app, and the settings on GitHub. Start the app from its published image in a fresh folder with made-up data, and go through it in both languages, in light and dark, on a wide window and at the width of a phone.
3. **Try security only on that copy of your own.** Never on an app somebody uses, never with real accounts, and without load tests.
4. **Give every line a result** from the table below, with the place that shows it: a file and line, a page or a screenshot.
5. **Write the report** and hand the findings over.

| Result         | Means                                                                            |
| -------------- | -------------------------------------------------------------------------------- |
| Met            | Looked at, and it is so. The report can name where.                              |
| Gap            | It is not so. One sentence says what is missing and where.                       |
| Explained      | It differs, and the app's own `AGENTS.md` says why. That is no gap.              |
| Does not apply | The app has nothing of the kind, for example no accounts.                        |
| Not checked    | It could not be looked at, with the reason. Never counted as met, never a guess. |

### Where findings go

- **A security hole never goes into a public issue, pull request or report.** It goes through "Report a vulnerability" of the app's repository ([security policy](../../SECURITY.md#report-a-vulnerability)). The report only says that something was reported privately.
- **Every other gap** becomes an issue in the app's own repository, with persona and labels ([rules](../../AGENTS.md#issues)). Who may not write there puts the gaps into one overview issue in basis-app, by app.
- **A gap that several apps share** is often a gap of basis-app: a part is missing, hard to find or badly explained. Then the issue belongs here.
- **Order by harm,** with the `severity` labels: first what endangers data or sign-in, then what does not work, then what only looks different.

### The report

One section per app: version and commit, the gaps with their ids, most serious first, what is explained, what was not checked, and what has changed since the last audit. Lines that are met are only counted. The ids stay the same from audit to audit; a line that is dropped takes its id with it, and no other line gets it.

## The interface

| Id   | What must be so                                                                                                                                                     | How to check                                                                                                                             |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| UI-1 | Buttons, fields, lists, tables and windows come from `@basis-app/ui` ([which one for what](../../website/handbook/pages/controls.md#which-one-for-what))            | Search the app's code for `<button`, `<select`, `<input`, `<table` and `<dialog` of its own; compare each hit with the table of controls |
| UI-2 | Each kind of button has its one meaning, and the button names the thing ([kinds](../../website/handbook/pages/buttons.md#kinds))                                    | On every page: at most one primary button, a plus in front of what creates, "Delete room" instead of "Delete" or "OK"                    |
| UI-3 | Before something is lost, the app asks in its own window ([windows](../../website/handbook/pages/dialogs.md#ask-before-something-happens))                          | Delete and discard something; search for `window.confirm`, `alert(` and `prompt(`                                                        |
| UI-4 | Forms end with the save bar ([save](../../website/handbook/pages/forms.md#save))                                                                                    | Change a field and leave the page: the bar shows the change, and nothing is lost without a question                                      |
| UI-5 | Colours come only from variables ([colours](../../website/handbook/pages/colours.md#colours))                                                                       | Search the styles for `#…`, `rgb(` and `hsl(`; look at every page in light, dark and a second design                                     |
| UI-6 | Every page works on a phone, with the keyboard and with a screen reader ([what holds for all](../../website/handbook/pages/controls.md#what-holds-for-all-of-them)) | At a width of 390 pixels nothing is cut off; Tab reaches everything, the focus is visible, every field and icon button has a name        |
| UI-7 | Every text exists in English and German ([language](../../AGENTS.md#language))                                                                                      | A test compares the keys of both languages; go through the app once in each                                                              |
| UI-8 | One word per thing, the same in every app ([glossary](../glossary.md))                                                                                              | Compare menus, titles and buttons with the glossary, its "avoid" words above all                                                         |
| UI-9 | The start page, the connection bar and the hint at a new version are there ([status](status.md))                                                                    | Stop and start the server while a page is open                                                                                           |

## What every app has

| Id     | What must be so                                                                                                                                                           | How to check                                                                                                                          |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| APP-1  | Work area and Workbench stand next to each other; who manages nothing sees only the work area ([rule](../../AGENTS.md#what-every-app-has))                                | Sign in once as admin and once as a person without rights                                                                             |
| APP-2  | The work area has at least two columns ([rule](../../AGENTS.md#what-every-app-has))                                                                                       | Look at it; the code uses `WorkArea`                                                                                                  |
| APP-3  | My account is a window over the page one was on ([rule](../../AGENTS.md#what-every-app-has))                                                                              | Open it from the name at the top right; the code uses `MyAccountDialog`                                                               |
| APP-4  | Picture or initials stand beside the name ([rule](../../AGENTS.md#what-every-app-has))                                                                                    | Look at the app bar; change the picture                                                                                               |
| APP-5  | The Workbench has its search, and it finds the manual ([rule](../../AGENTS.md#what-every-app-has))                                                                        | Search for an area, for a setting on one of its pages, for an entry of the app and for a word that only stands in the manual          |
| APP-6  | The first start leads to the setup assistant ([rule](../../AGENTS.md#what-every-app-has), [guide](setup.md))                                                              | Start with an empty data folder; afterwards the assistant is closed. That the first visitor sets the app up is decided and no finding |
| APP-7  | Passkeys are offered wherever people sign in ([rule](../../AGENTS.md#what-every-app-has))                                                                                 | The sign-in page and My account offer them                                                                                            |
| APP-8  | The version card leads to the versions ([rule](../../AGENTS.md#what-every-app-has))                                                                                       | Click it on the overview                                                                                                              |
| APP-9  | "Report an error" stands in the menu under the name, and what is sent arrives in the area "Reported errors"; both or neither ([rule](../../AGENTS.md#what-every-app-has)) | Report something as a person without rights and look for it in the Workbench as admin                                                 |
| APP-10 | "About ‹app›" stands in the menu under the name ([rule](../../AGENTS.md#what-every-app-has))                                                                              | Open it: version, licence, source code and the manual are right                                                                       |
| APP-11 | "Support the project" stands at the bottom left, in the work area, in the Workbench and in "About ‹app›" ([rule](../../AGENTS.md#what-every-app-has))                     | Click it as a person without rights and as admin, also on a phone: it leads to GitHub Sponsors                                        |

## The Workbench

| Id   | What must be so                                                                                                                                                                                                               | How to check                                                                                                                                                                                                                             |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WB-1 | The areas the starter writes are there: overview, users (with accounts), region, languages, designs, log, reported errors, maintenance mode, system health, versions ([standard areas](build-an-app.md#6-the-standard-areas)) | Compare the app's list of areas with `shared/areas.ts` of the [starter](../../packages/create/README.md) and the table of standard areas. An area the app has hidden is no gap, a missing one is, unless `AGENTS.md` of the app says why |
| WB-2 | What the app uses has its standard area too, such as packages, backup or AI assistants, and no page of its own beside it ([Workbench](../../packages/workbench/README.md#what-is-in-it))                                      | For each part the app takes from `@basis-app/server` and `@basis-app/packages`, look for its page in the Workbench                                                                                                                       |
| WB-3 | An area has the same name, group and content as in the other apps ([areas](../../packages/workbench/README.md#areas))                                                                                                         | Put the navigation beside that of the [showcase](../../examples/showcase/README.md)                                                                                                                                                      |
| WB-4 | The overview shows cards, counts and notices of the app's own ([overview](../../packages/workbench/README.md#overview))                                                                                                       | Cause something to do, for example a reported error: the overview leads to it                                                                                                                                                            |
| WB-5 | Each area sees only who may manage it, also on the server ([rights](../../packages/workbench/README.md#rights))                                                                                                               | The test with `unboundRoutes` exists and is empty; call the routes of an area as a person without its right                                                                                                                              |
| WB-6 | System health shows CPU, memory, network, the running processes, how full the mounted folders are and, where the container sees it, the whole server ([rule](../../AGENTS.md#what-every-app-has))                             | Open Workbench → System health: after two minutes the curves have values; the processes name the app; each mounted folder of the compose file is in the list. A value that cannot be measured says so and is no gap                      |

## Manual and website

| Id    | What must be so                                                                                          | How to check                                                                                                                           |
| ----- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| MAN-1 | The app has a website, English and German ([rule](../../AGENTS.md#documentation))                        | Open the address that stands in the repository's description; links and pictures work                                                  |
| MAN-2 | The manual is published there, English and German ([rule](../../AGENTS.md#documentation))                | Open it without signing in to GitHub; a manual that only lies in the repository is a gap                                               |
| MAN-3 | The app leads to its manual ([foot and "?"](../../packages/workbench/README.md#foot-manual-and-support)) | The foot of the Workbench and the "?" beside titles open the right page                                                                |
| MAN-4 | The manual describes the app as it is today ([rule](../../AGENTS.md#documentation))                      | Compare the names of pages, buttons and settings and the pictures with the running app                                                 |
| MAN-5 | A page tells the admin how to run the app safely ([rule](../../AGENTS.md#operations-and-security))       | It names what the app may do, its data and where they go, access from outside, sign-in, updates and backup; no line is left to fill in |
| MAN-6 | The website of the family shows the app correctly ([basis-app.de](https://basis-app.de/))                | Compare the entry in `website/family.mjs` with the app                                                                                 |

## Sign-in and rights

| Id     | What must be so                                                                                                                                                            | How to check                                                                                                                      |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| SIGN-1 | Accounts, sessions and sign-in come from `@basis-app/server` ([guide](server.md#3-services))                                                                               | Search for code of the app's own that checks passwords, sets session cookies or signs tokens                                      |
| SIGN-2 | Nothing of the app's data is answered without a sign-in ([rule](../../AGENTS.md#operations-and-security))                                                                  | Call every route without a session, files and pictures too: 401 or the sign-in page; what is open on purpose stands in the manual |
| SIGN-3 | The server checks who may see and change each single thing, not only the page ([guide](../../packages/workbench/README.md#rights))                                         | As a person without rights, ask for an entry of somebody else by its address, and try to change it                                |
| SIGN-4 | No address is trusted because it looks local ([rule](../../AGENTS.md#operations-and-security))                                                                             | Search for checks of private networks; send a made-up `X-Forwarded-For`                                                           |
| SIGN-5 | Sensitive actions need a fresh sign-in ([guide](server.md#4-mount-the-routes))                                                                                             | More than ten minutes after signing in, change the second factor, give admin rights and allow an app to write                     |
| SIGN-6 | AI assistants and API keys go through the rights, and a change asks first ([tools](server.md#5-serve-mcp-tools), [confirmation](server.md#7-confirmation-before-a-change)) | List the tools: each one that changes something is marked `write`, with a preview; try one that is not allowed                    |
| SIGN-7 | A refusal does not say which part was wrong ([guide](server.md#4a-the-sign-in-page-and-signing-out-mid-work))                                                              | Sign in with an unknown address and with a wrong password: the same answer                                                        |

## Container and operation

| Id    | What must be so                                                                                                                         | How to check                                                                                                                                                |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RUN-1 | The app does not run as root ([rule](../../AGENTS.md#operations-and-security), [container start](server.md#11-container-start))         | In the running container the process belongs to an ordinary user; the start uses `startContainer` or `startAsDataOwner`                                     |
| RUN-2 | The compose file allows only what the start needs ([rule](../../AGENTS.md#operations-and-security))                                     | It has `cap_drop`, `cap_add`, `no-new-privileges`, `read_only` and a tmpfs, and only the ports people need; every example in README and manual has them too |
| RUN-3 | Nothing has to be set by hand, and no variable is required ([rule](../../AGENTS.md#operations-and-security))                            | Start it with the compose file alone; no `PUID`, no group ids, variables with the app's prefix                                                              |
| RUN-4 | A failed start explains itself ([container start](server.md#11-container-start))                                                        | Start it with a data folder it may not write: the page names folder, ids and fix                                                                            |
| RUN-5 | Helpers that work on other people's files or code run apart from the app, with limits ([rule](../../AGENTS.md#operations-and-security)) | Look at how they are started: a user of their own, or a sandbox, with limits on memory, time and files                                                      |
| RUN-6 | The image says who it is ([labels](container-labels.md#in-your-app))                                                                    | `docker inspect` shows the labels, with an id no other app has                                                                                              |
| RUN-7 | The image has no known critical hole with a fix, and its exceptions still hold ([image](ci.md#image))                                   | The last run of the image workflow; the end dates in `.github/image-exceptions.json`                                                                        |
| RUN-8 | A backup can be restored ([manual](../manual/backup.md))                                                                                | Back up, start with an empty folder, restore, sign in                                                                                                       |

## Data and secrets

| Id     | What must be so                                                                                                                                            | How to check                                                                                                         |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| DATA-1 | No personal data and no secrets in the repository ([rule](../../AGENTS.md#never-personal-data), [check](ci.md#secrets-and-personal-data))                  | The job "Secrets and personal data" runs and fails on findings; look at pictures, floor plans and examples yourself  |
| DATA-2 | Neither log nor error messages carry secrets ([the log](server.md#8-the-log))                                                                              | Cause errors with a wrong password and a wrong key, then search log, reported errors and answers for them            |
| DATA-3 | Stored secrets of other systems are not shown again and not handed out by tools ([tools](server.md#5-serve-mcp-tools))                                     | Save an access, open it again, read it through an AI tool and through the API                                        |
| DATA-4 | Addresses that people type are checked before the app calls them ([address check](../../packages/packages/README.md#address-check-for-the-apps-own-calls)) | Find every call to a typed address; try one that leads to the server itself                                          |
| DATA-5 | Texts of people and other systems are shown as text, never run ([your own pages](build-an-app.md#5-your-own-pages))                                        | Search for `dangerouslySetInnerHTML` and `innerHTML`; enter `<img src=x onerror=…>` as a name                        |
| DATA-6 | What leaves the app stands in the manual ([rule](../../AGENTS.md#operations-and-security))                                                                 | Watch the network in the browser and the server's calls on a fresh start; compare with the page on running it safely |

## Repository and releases

| Id     | What must be so                                                                                                                                                              | How to check                                                                                               |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| REPO-1 | README, `LICENSE`, `SECURITY.md`, `AGENTS.md` and `CLAUDE.md` are there, and `AGENTS.md` links the rules of the family ([first commit](../new-repository.md#2-first-commit)) | Look at the files, in English and German                                                                   |
| REPO-2 | The shared workflows are called, pinned to a current release ([pinned workflows](ci.md#pinned-workflows))                                                                    | Compare the pins in `.github/workflows` with the newest tag `workflows/v…`; no copies of them              |
| REPO-3 | `CI / Gate` and the title check are required on `main` ([protect main](../new-repository.md#4-protect-main))                                                                 | The ruleset of the repository; without the right to read it: "not checked"                                 |
| REPO-4 | Every job has a time limit and every action a full commit ([rule](../../AGENTS.md#ci))                                                                                       | Search the workflows for jobs without `timeout-minutes` and for `uses:` with a tag                         |
| REPO-5 | GitHub's security features are on ([advanced security](../new-repository.md#5-settings--advanced-security))                                                                  | Private reporting, secret scanning with push protection, CodeQL, Dependabot; no open alert from level high |
| REPO-6 | Exceptions have a reason and have not run out ([rule](../../AGENTS.md#ci))                                                                                                   | The files `.github/*-exceptions.json`                                                                      |
| REPO-7 | Licences fit, and the image carries their texts ([licences](licenses.md#licences-in-an-image))                                                                               | The job "Licenses"; the list of components in the area Versions                                            |
| REPO-8 | The version rises with every release, without anybody's hand ([releases](../../AGENTS.md#releases))                                                                          | Compare the last releases, `package.json`, `CHANGELOG.md` and what the running app shows                   |
| REPO-9 | The repository shows how to support the project ([rule](../../AGENTS.md#what-every-app-has))                                                                                 | The button "Sponsor" stands at the top, the badge in both READMEs                                          |

## The shared base

| Id     | What must be so                                                                           | How to check                                                                                            |
| ------ | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| BASE-1 | The packages `@basis-app/*` are up to date ([rule](../../AGENTS.md#shared-base))          | Compare `package-lock.json` with the newest versions on npm; the report names how far behind an app is  |
| BASE-2 | No code is copied from basis-app or another app ([rule](../../AGENTS.md#shared-base))     | Look for files and components named like those of the packages                                          |
| BASE-3 | What a second app needs too is not built in one app ([rule](../../AGENTS.md#shared-base)) | For each larger part of the app's own, ask whether another app has the same; then an issue in basis-app |

## Keep the list true

A rule that is new or changes brings its line on this page in the same pull request, in English and German. A test compares the ids of both languages.

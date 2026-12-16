# Issue lifecycle

**English** · [Deutsch](issue-lifecycle.de.md)

Every issue in every repository of the family goes through the same steps. The step is GitHub's own **issue status**, shown next to the title of the issue and as columns of the repository board, so anybody sees at a glance what is waiting, what is being built and what only needs a look.

| Status      | Who sets it                                                               | Means                                                                    |
| ----------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Backlog     | whoever writes the issue (the default)                                    | Wanted, but not yet approved or not yet clear enough to build.           |
| Todo        | the maintainer, or Claude when it is sure (below)                         | Approved: can be built now, without open questions.                      |
| In progress | whoever starts the work, by hand; GitHub, for a linked draft pull request | Being built.                                                             |
| In review   | GitHub, when a linked pull request is ready for review                    | The pull request is the review of the whole issue.                       |
| Done        | GitHub, when the linked pull request is merged                            | Built, merged and released through the channels (AGENTS.md, "Releases"). |

Closing without doing it uses **Not planned** or **Duplicate**. **Draft** is an issue that is not written to the end yet.

## Rules

- **Todo is an approval.** An issue goes to Todo when the maintainer moves it there, or when Claude is certain that it can build it without questions: the need is clear, the persona and the way to test it are known, nothing waits on another decision. When in doubt, it stays in the backlog.
- **Starting work** sets In progress before the first commit, so two sessions never build the same thing.
- **A pull request names its issues,** by its branch name (`12-short-topic`, `33-34-two-issues`) and with `Closes #12` in its description, one keyword per issue. The keyword links the pull request, so GitHub moves the status and closes the issue on merge.
- **One pull request per issue is the rule;** small issues on the same topic may share one (AGENTS.md, "Commits and pull requests").
- An issue that is only partly done by a merged pull request stays open and In progress, and the pull request says what is left.

## Why a backlog issue waits

Two labels say why an issue stays in the backlog: `status:needs-decision` (waits for a decision by the maintainer, the question is in a comment) and `status:deferred` (put back on purpose, looked at again later). Neither goes to Todo until the maintainer lifts it.

## Issue type

Besides the labels every issue carries a GitHub **issue type**, set in the side bar:

| Type      | For                                                    | Labels it goes with                        |
| --------- | ------------------------------------------------------ | ------------------------------------------ |
| `Feature` | a new capability for a persona                         | `type:feature`                             |
| `Bug`     | something does not work as described, a security hole  | `type:bug`, `type:security` with severity  |
| `Task`    | docs, build, CI, dependencies, hardening, housekeeping | `type:docs`, `type:chore`, `type:security` |

The `type:*` labels stay for the finer split; the issue type is what GitHub filters and boards use.

## From scripts

The REST API reads and sets the status as `status` of an issue, by its name: `gh api -X PATCH repos/<owner>/<repo>/issues/12 -f status="In progress"`. Done or Not planned closes the issue; an open status on a closed issue reopens it, so read the issue first.

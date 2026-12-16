# Issue lifecycle

**English** · [Deutsch](issue-lifecycle.de.md)

Every issue in every repository of the family goes through the same five steps. The step shows as a label, so anybody sees at a glance what is waiting, what is being built and what only needs a look.

| Step        | Shown as              | Who moves it there                                     | Means                                                                    |
| ----------- | --------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------ |
| Backlog     | open, no status label | whoever writes the issue                               | Wanted, but not yet approved or not yet clear enough to build.           |
| To do       | `status:todo`         | the maintainer, or Claude when it is sure (below)      | Approved: can be built now, without open questions.                      |
| In progress | `status:in-progress`  | whoever starts the work, by hand; a draft pull request | Being built.                                                             |
| In review   | `status:in-review`    | automatic, when a pull request is ready for review     | The pull request is the review of the whole issue.                       |
| Done        | closed                | automatic, when the pull request is merged             | Built, merged and released through the channels (AGENTS.md, "Releases"). |

Two labels stay apart, in the backlog only: `status:needs-decision` marks an issue that waits for a decision by the maintainer, `status:deferred` one that is put back on purpose and looked at again later. Neither goes to "To do" until the maintainer lifts it.

## Rules

- **At most one** status label at a time: `status` is an exclusive group. The workflow removes the others when it sets one, and `labels-exclusive.yml` removes the older one when somebody adds a second (CI guide, "Labels").
- **To do is an approval.** An issue goes to "To do" when the maintainer moves it there, or when Claude is certain that it can build it without questions: the need is clear, the persona and the way to test it are known, nothing waits on another decision. When in doubt, it stays in the backlog, with `status:needs-decision` and the open question in a comment.
- **Starting work** sets `status:in-progress` before the first commit, so two sessions never build the same thing.
- **A pull request names its issues,** by its branch name (`12-short-topic`, `33-34-two-issues`) and with `Closes #12` in its description, one keyword per issue. Only `Closes` (or `Fixes`, `Resolves`) closes the issue on merge.
- **One pull request per issue is the rule;** small issues on the same topic may share one (AGENTS.md, "Commits and pull requests").
- An issue that is only partly done by a merged pull request stays open with `status:in-progress`, and the pull request says what is left.

## Issue type

Besides the labels every issue carries a GitHub **issue type**, set in the side bar:

| Type      | For                                                    | Labels it goes with                        |
| --------- | ------------------------------------------------------ | ------------------------------------------ |
| `Feature` | a new capability for a persona                         | `type:feature`                             |
| `Bug`     | something does not work as described, a security hole  | `type:bug`, `type:security` with severity  |
| `Task`    | docs, build, CI, dependencies, hardening, housekeeping | `type:docs`, `type:chore`, `type:security` |

The `type:*` labels stay for the finer split; the issue type is what GitHub filters and boards use.

## Automatic steps

The reusable workflow `.github/workflows/issue-status.yml` moves the labels; each repository calls it from a small `status.yml` (template in the file's header):

| Event                                            | Issues named by the pull request become |
| ------------------------------------------------ | --------------------------------------- |
| draft pull request opened, or converted to draft | `status:in-progress`                    |
| pull request opened or marked ready for review   | `status:in-review`                      |
| pull request closed without merge                | `status:todo`                           |
| issue closed (by the merge or by hand)           | no status label: done                   |

The labels themselves are code in each repository's `.github/labels.yml`.

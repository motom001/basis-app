# Issue lifecycle

**English** · [Deutsch](issue-lifecycle.de.md)

Every issue in every repository of the family carries GitHub's own **issue status**, the field at the top of the issue (not labels). Anybody sees at a glance what is still being worked out, what is approved, what is being built and what only needs a look.

| Status      | Means                                                       | Who sets it                                                                                                      |
| ----------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Draft       | New, still being worked out (refinement). No pull requests. | Every new issue starts here.                                                                                     |
| Backlog     | Approved and ready to build.                                | Collaborators only. When Thomas says "approved", "build it" or "to the backlog" in a thread, the thread sets it. |
| Todo        | A thread has taken the issue over and plans it.             | The thread, when it takes it over.                                                                               |
| In progress | Being built.                                                | The thread, when it opens the pull request as a draft with `Closes #n`.                                          |
| In review   | Done, waits for CI or a review.                             | The thread, when it marks the pull request "Ready for review".                                                   |
| Done        | Merged.                                                     | GitHub, on merge.                                                                                                |
| Not planned | Dropped.                                                    | The maintainer, when closing.                                                                                    |

GitHub does not reliably move the status by itself for pull requests made through the API, so the thread always sets it.

## Rules

- **A pull request names its issues** with `Closes #n` in its description, one keyword per issue, and its branch starts with their numbers (`12-short-topic`, `33-34-two-issues`). Every pull request is opened **as a draft** first.
- **One pull request per issue is the rule;** small issues on the same topic may share one (AGENTS.md, "Commits and pull requests").
- An issue that a merged pull request does only in part stays open and In progress, and the pull request says what is left.
- Two labels say why an approved issue still waits: `status:needs-decision` (a question for the maintainer, written in a comment) and `status:deferred` (put back on purpose).

## CI

The reusable `node-ci.yml` starts with a light job **Issues**: it reads the issues linked with `Closes #n`. If one is still in Draft, it puts the pull request back to draft, says why in a comment and fails. All other jobs wait for it. With `checks-on-draft: false` (basis-app and CustosHome) the heavy jobs do not run on draft pull requests at all; they start with "Ready for review", so no run is wasted. The caller grants `issues: read` and `pull-requests: write` for this (template in the header of `node-ci.yml`).

## From scripts and agents

```sh
gh api -X PATCH repos/<owner>/<repo>/issues/<n> -f status="Backlog"   # set
gh api repos/<owner>/<repo>/issues/<n> --jq .status                    # read
gh api repos/<owner>/<repo>/planning-statuses                          # allowed values
```

Setting Done or Not planned closes the issue; an open status on a closed issue reopens it, so read the issue first.

## Issue type

Besides the labels every issue carries a GitHub **issue type**: `Feature` (a new capability for a persona, label `type:feature`), `Bug` (something does not work as described, a security hole with severity; `type:bug`, `type:security`) or `Task` (docs, build, CI, dependencies, hardening; `type:docs`, `type:chore`, `type:security`). The `type:*` labels stay for the finer split.

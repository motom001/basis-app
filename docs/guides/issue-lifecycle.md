# Issue lifecycle

**English** · [Deutsch](issue-lifecycle.de.md)

Every issue in every repository of the family carries GitHub's own **issue status**, the field at the top of the issue (not labels). Anybody sees at a glance what is still being worked out, what is approved, what is being built and what only needs a look.

| Status      | Means                                                        | Who sets it                                                                                                      |
| ----------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Draft       | New, still being worked out (refinement). No pull requests.  | Every new issue starts here.                                                                                     |
| Backlog     | Approved and ready to build.                                 | Collaborators only. When Thomas says "approved", "build it" or "to the backlog" in a thread, the thread sets it. |
| Todo        | A thread has taken the issue over and plans it.              | The thread, when it takes it over.                                                                               |
| In progress | Being built.                                                 | The thread, when it opens the pull request as a draft with `Closes #n`.                                          |
| In review   | Done, waits for CI, a review or the reporter's confirmation. | The thread, when it marks the pull request "Ready for review".                                                   |
| Done        | Merged.                                                      | GitHub, on merge.                                                                                                |
| Not planned | Dropped.                                                     | The maintainer, when closing.                                                                                    |

GitHub does not reliably move the status by itself for pull requests made through the API, so the thread always sets it.

## Before the issue: ideas and concepts

An idea or a concept that nobody builds yet is a discussion in the category **Ideas** of the repository, not an issue ([rule](../../AGENTS.md#discussions)). There it can grow: who needs it, its parts, the open questions.

1. **It is to be built:** open an issue in the usual form that links the discussion. It starts in Draft like every other.
2. **Name the issue** in a comment in the discussion, so that whoever follows the idea finds the work.
3. **A concept with several parts** may become several issues, each linking the same discussion.

What is clear and small enough to build goes straight into an issue, and so does everything that is broken.

## Rules

- **A pull request names its issues** with `Closes #n` in its description, one keyword per issue, and its branch starts with their numbers (`12-short-topic`, `33-34-two-issues`). Every pull request is opened **as a draft** first.
- **One pull request per issue is the rule;** small issues on the same topic may share one (AGENTS.md, "Commits and pull requests").
- An issue that a merged pull request does only in part stays open and In progress, and the pull request says what is left.
- Two labels say why an approved issue still waits: `status:needs-decision` (a question for the maintainer, written in a comment) and `status:deferred` (put back on purpose).

## State of a pull request

Whoever looks at a pull request, a person or a thread of another project, must see without asking whether it may be merged. Its author keeps the state true the whole time:

| State            | Means                                                               | Issue status |
| ---------------- | ------------------------------------------------------------------- | ------------ |
| Draft            | Not to be merged: still being worked on, or it waits for something. | In progress  |
| Ready for review | Complete. Whoever may merge it may do so as soon as CI is green.    | In review    |

- **Every draft has a comment with the reason,** written when it is opened or put back to draft: why it is a draft, what it waits for (link the issue, the pull request or the question) and who goes on with it. The description is not enough, because it says what the change does.
- **When the reason changes,** a new comment says so. The newest one always holds.
- **Something is still to be added or waited for?** Put the pull request back to draft first and its issue back to In progress, even when CI is green and the code is finished.
- **Before "Ready for review",** nothing named in the comments is open any more.
- **Before merging the pull request of somebody else,** read its comments. A draft is never merged; if its reason is missing, ask there.

A comment can be this short:

> Draft: the code is finished, but the package needs one more field for the port. Waits for #n (the port in the manifest). The thread of CustosHome goes on with it.

## A security fix

A hole that is known before its fix is out helps the wrong people. So it does not go the usual way:

1. **Only in private.** It is reported through "Report a vulnerability" ([security policy](../../SECURITY.md#report-a-vulnerability)). Who may not do that tells the maintainer directly. There is no issue, and nothing of it in a comment or a branch name. Only the confidential report of an [audit](app-audit.md#the-report) names it.
2. **Write the fix and its test locally,** and run all checks there. Nothing is pushed before it is finished.
3. **The maintainer chooses the way out:**
   - **A private draft:** a draft advisory with its temporary private fork. It fits when several people work on the fix or it takes days. CI does not run there, so the checks of step 2 count, and only an admin of the repository can merge it.
   - **A short public pull request:** when the fix is complete and can be released at once. This is also the way when the access at hand may not make a private draft; nobody widens an access for it. Title, description, commits and test say truthfully what the code does now, not which hole there was or how to use it. It is opened ready for review, without an issue, merged as soon as CI is green and released right away: from the push on, the change can be read.
   - **A critical hole with no complete fix yet** waits for the private draft. Nothing half finished goes public.
4. **Afterwards say it openly.** Once the release is out, its notes name the hole and the version to update to, and the maintainer publishes the advisory if there is one.

## Issues from outside

When somebody outside the team reported the issue, a merge means it is **built**, not yet **done**: done is when it works for the reporter. The workflow `confirmation.yml` asks them ([CI guide](ci.md#ask-the-reporter)).

1. The pull request carries `Closes #n` as always. After the merge the workflow opens the issue again: In review, label `confirmation:open`.
2. Once the version has arrived where the reporter gets it (for example in an app catalogue, not already at the release), the maintainer sets the label `confirmation:asked`. The bot asks the reporter and names the first version whose release notes mention the issue. The time starts only now.
3. The reporter answers with a number: **1** solved, **2** solved and something new noticed, **3** not solved or other problems. With 1 and 2 the bot closes the issue, with 3 it goes back to Backlog. Any other answer stops the clock, and the maintainer decides.
4. Without an answer the bot reminds after **11 days** and closes after **14 days**.

**Language:** the bot writes German with the label `language:german`, otherwise English. Whoever first looks at an issue written in German sets the label.

Closing such an issue by hand, or as Not planned, is final: the bot does not ask.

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

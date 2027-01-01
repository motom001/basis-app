# Contributing

**English** · [Deutsch](CONTRIBUTING.de.md)

New here? Start with the guide [Contribute to basis-app](docs/guides/contribute.md).

The working rules of the family are in [AGENTS.md](AGENTS.md). In short, for issues and pull requests:

## Licence of your contribution

Your contribution is published under the [Apache License 2.0](LICENSE). With your **first pull request** you agree once to the [contributor terms](docs/contributor-terms.md) (Apache License 2.0 and Developer Certificate of Origin): a comment asks for it, and you answer with one sentence. It holds for every repository of the family.

## An idea that nobody builds yet

Ideas and concepts go into the [discussions](https://github.com/motom001/basis-app/discussions/categories/ideas), not into an issue. Once one is to be built, it becomes an issue ([rule](AGENTS.md#discussions)).

## Where an issue stands

Every issue carries GitHub's **issue status** (the field at the top of the issue), not a label:

| Status             | Means                                         | Who sets it                                                     |
| ------------------ | --------------------------------------------- | --------------------------------------------------------------- |
| Draft              | new, still being worked out; no pull requests | every new issue starts here                                     |
| Backlog            | approved and ready to build                   | collaborators only (or a thread, when Thomas approves it there) |
| Todo               | a thread has taken it over and plans it       | that thread                                                     |
| In progress        | being built                                   | whoever opens the draft pull request with `Closes #n`           |
| In review          | done, waits for CI or a review                | whoever marks the pull request "Ready for review"               |
| Done / Not planned | merged or dropped                             | GitHub on merge / the maintainer                                |

So every pull request is opened **as a draft** first, with `Closes #n` in its description. CI refuses a pull request whose issue is still in Draft, and the heavy jobs start only with "Ready for review".

A draft is not to be merged, and **a comment on it says why it is a draft and what it waits for**. "Ready for review" means complete: it may be merged as soon as CI is green. Whoever still wants to add something puts it back to draft first ([state of a pull request](docs/guides/issue-lifecycle.md#state-of-a-pull-request)).

Through the API (for tools and agents): `gh api -X PATCH repos/<owner>/<repo>/issues/<n> -f status="Todo"`; allowed names from `gh api repos/<owner>/<repo>/planning-statuses`; read with `gh api repos/<owner>/<repo>/issues/<n> --jq .status`.

Details: [issue lifecycle](docs/guides/issue-lifecycle.md).

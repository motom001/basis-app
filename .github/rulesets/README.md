# Rulesets as code

**English** · [Deutsch](README.de.md)

`main.json` is the ruleset for the default branch of basis-app: no deletion, no force push, linear history,
pull request with squash merge only, resolved review threads, and two required checks:

- `CI / Gate` from `.github/workflows/ci.yml`. The gate always reports; when only docs changed, the code
  checks are skipped and the gate passes. So docs-only pull requests never wait forever.
- `Title / Conventional Commits` from `.github/workflows/title.yml`.

Admins bypass only through a pull request. `integration_id` 15368 is GitHub Actions.

Change the ruleset here and apply it with the GitHub CLI (as an admin of the repository):

```sh
# First time
gh api -X POST repos/motom001/basis-app/rulesets --input .github/rulesets/main.json

# Later: find the id, then replace the ruleset with the file
gh api repos/motom001/basis-app/rulesets --jq '.[] | "\(.id) \(.name)"'
gh api -X PUT repos/motom001/basis-app/rulesets/<id> --input .github/rulesets/main.json
```

An app copies `main.json` into its own `.github/rulesets/` and keeps the two checks, as long as it calls
`node-ci.yml` from a job named `CI` and `pr-title.yml` from a job named `Title` (see `docs/guides/ci.md`).

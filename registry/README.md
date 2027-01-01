# Package registry: template and rules

A package registry is a repository with one folder per package. Its catalogue is checked, built, signed and published by the tools in `@basis-app/packages` (command `basis-registry`) and the reusable workflow `.github/workflows/registry.yml`.

- [template/](template/): a new registry to copy: `registry.yaml`, the anchors of the app (`anchors.yaml`, replace with the app's list) and one example package.
- [RULES.md](RULES.md) ([Deutsch](RULES.de.md)): what a package must meet to be accepted.

Start a registry:

1. Copy `template/` into a new repository; set `source`, `archives` and `publisher` in `registry.yaml`.
2. Make a key pair locally (never in the repository): `openssl genpkey -algorithm ed25519 -out key.pem` and `openssl pkey -in key.pem -pubout -out catalogue.key`. Commit `catalogue.key`, put the content of `key.pem` into the secret `BASIS_REGISTRY_KEY`.
3. Call the reusable workflow (example at the top of `registry.yml`) and turn on GitHub Pages with "GitHub Actions" as source.
4. Give the app the public key (`basis-registry key-info catalogue.key` shows id and fingerprint).
5. Show how to support the project, as in every repository: `.github/FUNDING.yml` and the badge in the README ([checklist](../docs/new-repository.md#2-first-commit)).

## Package code

A package with code has a `code` section in its manifest (see `ABI.md` of `@basis-app/packages`) and `code/build.sh`, which the registry's CI runs with `WASI_SDK` (the WASI SDK), `BASIS_KIT` (the [code kit](../docs/guides/code-kit.md)) and `BUILD` (a work folder outside the package). It writes the module named in `code.module`; data for the module goes to `code/data/`. Neither is committed.

Start from the kit's example: copy `main.c` and `build.sh` from [`packages/packages/kit/example`](../packages/packages/kit/example/) into `code/`. The kit reads and writes JSON, builds text, writes the log and sets the result, so a package needs no groundwork of its own.

Locally: `basis-registry build --out built packages/<id>` and then `basis-registry catalogue --out site --built built`.

# Package registry: template and rules

A package registry is a repository with one folder per package. Its catalogue is checked, built, signed and published by the tools in `@basis-app/packages` (command `basis-registry`) and the reusable workflow `.github/workflows/registry.yml`.

- [template/](template/): a new registry to copy: `registry.yaml`, the anchors of the app (`anchors.yaml`, replace with the app's list) and one example package.
- [RULES.md](RULES.md) ([Deutsch](RULES.de.md)): what a package must meet to be accepted.

Start a registry:

1. Copy `template/` into a new repository; set `source`, `archives` and `publisher` in `registry.yaml`.
2. Make a key pair locally (never in the repository): `openssl genpkey -algorithm ed25519 -out key.pem` and `openssl pkey -in key.pem -pubout -out catalogue.key`. Commit `catalogue.key`, put the content of `key.pem` into the secret `BASIS_REGISTRY_KEY`.
3. Call the reusable workflow (example at the top of `registry.yml`) and turn on GitHub Pages with "GitHub Actions" as source.
4. Give the app the public key (`basis-registry key-info catalogue.key` shows id and fingerprint).

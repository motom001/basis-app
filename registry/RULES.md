# Rules for packages

[Deutsch](RULES.de.md)

A package is accepted when `basis-registry check` finds nothing and a person of the registry has read it.

1. **Folder** `packages/<id>/` with `manifest.yaml`, `README.md`, `LICENSE`, `CHANGELOG.md` and `tests/`. The folder name is the id. German texts go into `README.de.md` and `CHANGELOG.de.md`, with the same headings; the app shows them when its interface is German, else the English ones.
2. **Manifest** after `schema/manifest.schema.json`: name and description in English and German (`de`), version as three numbers, author with GitHub name, needed app version, dependencies with version ranges, and an `icon`: the name of one of the Lucide icons in `site/icons/` of `@basis-app/packages` (the catalogue website shows it; without a known one it shows the first letter).
3. **Licence** one of MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, MPL-2.0, LGPL/GPL/AGPL-3.0-or-later, CC0-1.0; the `LICENSE` text fits it and names year and holder.
4. **Made-up data only.** No real names, addresses, e-mail addresses, phone numbers, photos, floor plans, scans, device ids, tokens or keys. Addresses in contents and samples use `example.org`, `example.com`, `example.net` or `.test`.
5. **No ready-made program files** (`.wasm`, `.exe`, `.so`, …). Code is built from source in the registry's CI (`code/build.sh`); its rights and addresses stand in the `code` section of the manifest and are shown before installing.
6. **Sizes:** at most 2 MB per file and 128 MB per package.
7. **A published version never changes.** Every change gets a new version and a line in `CHANGELOG.md`. A version without an update path from the previous one goes into `no_update` of `registry.yaml`.
8. **Signing** happens only in CI, with the key in the secret `BASIS_REGISTRY_KEY`. A new key is announced by signing it with the previous one (`basis-registry key-change`).
9. **Categories** only from the list in `registry.yaml` (one or two per package).
10. **Tours and tips** point only at anchor points the app exports (`anchors.yaml`), each text in English and German; a tip is one or two sentences and points at exactly one anchor, tour of the same package or manual page. At most one tour per package starts after installing.

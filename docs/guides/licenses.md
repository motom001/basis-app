# Licences, SBOM and licence overview

**English** · [Deutsch](licenses.de.md)

Every repository of the family is Apache-2.0. What we take in from others has to fit that, and anyone who
uses our code should be able to see what is in it. Three things make sure of it:

| What                       | When                                   | Where                                                                             |
| -------------------------- | -------------------------------------- | --------------------------------------------------------------------------------- |
| Licence check              | every push and pull request with code  | `node-ci.yml`, job "Licenses", part of `CI / Gate`                                |
| Licence overview           | the same run; with every release       | job summary of "Licenses"; `<package>.licenses.md` on the GitHub release          |
| Software bill of materials | with every release; every pushed image | `<package>.sbom.cdx.json` and `.sbom.spdx.json` on the release; image attestation |

## Licence check

`scripts/licenses.mjs` reads `package-lock.json` (nothing has to be installed) and checks **every** package in
it, runtime and build alike, against the licences that fit Apache-2.0. An SPDX expression passes when the
list satisfies it: `MIT OR GPL-3.0-only` passes, `MIT AND GPL-3.0-only` does not. A package without a
declared licence fails.

| Licence                                                                | Why it fits                                                                                                                    |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Apache-2.0                                                             | Our own licence                                                                                                                |
| MIT, MIT-0, ISC, 0BSD, BSD-2-Clause, BSD-3-Clause, BlueOak-1.0.0, Zlib | Permissive; keep the copyright notice                                                                                          |
| CC0-1.0, Unlicense                                                     | Public domain                                                                                                                  |
| Python-2.0, PSF-2.0                                                    | Permissive (a few JavaScript ports of Python code, for example `argparse`)                                                     |
| CC-BY-3.0, CC-BY-4.0                                                   | Data only (for example browser tables); attribution                                                                            |
| MPL-2.0                                                                | Weak copyleft per file: fine as an unmodified dependency. Changing its files would mean publishing those changes under MPL-2.0 |

The list is the same as DomusVox's. Anything else (GPL, LGPL, AGPL, SSPL, "SEE LICENSE IN …", none) fails the
gate until someone has looked at it. If a package really is fine, it goes into
`.github/license-exceptions.json`, with the licence it declares and a reason:

```json
[
  {
    "package": "some-package@1.2.3",
    "license": "LicenseRef-Custom",
    "reason": "Only used by the test runner, never shipped; licence text read on 2026-12-13"
  }
]
```

`package` is a name or `name@version`. When the declared licence changes, the exception no longer matches and
the check fails again; an exception that is no longer needed is reported, so it can be removed.

An app needs nothing for this: `node-ci.yml` runs the check. Inputs: `license-check` (default `true`),
`license-allow` (comma-separated SPDX ids, default the list above) and `license-exceptions` (default
`.github/license-exceptions.json`). The check is taken from basis-app's `main`.

Locally: `node scripts/licenses.mjs` (in an app: `node ../basis-app/scripts/licenses.mjs`).

## Licence overview

`node scripts/licenses.mjs --overview LICENSES.md` writes the overview as Markdown:

- **Licences:** how many packages carry each licence, at runtime and for the build only, and why it fits.
- **Modules:** for each workspace (each package or app), how many packages it ships at runtime and under which
  licences.
- **Packages by licence:** every package with version, runtime or build, which package requires it, and which
  module needs it through which of its direct dependencies.

`--module <name>` limits it to what one module ships at runtime; that version is attached to each release.

## Software bill of materials

- **npm packages of basis-app:** each GitHub release gets `<package>.sbom.cdx.json` (CycloneDX) and
  `<package>.sbom.spdx.json` (SPDX), made by `npm sbom` from the lockfile, runtime dependencies only
  (`release.yml`).
- **Container images** (`image.yml`, for example CustosHome): every pushed image carries an SPDX SBOM of
  every npm and OS package in it and its build provenance as attestations:

  ```sh
  docker buildx imagetools inspect ghcr.io/motom001/custoshome:next --format "{{ json .SBOM }}"
  ```

## Looked at

| Package             | Declared                                                | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `json-schema-typed` | 8.0.2: BSD-2-Clause (package.json and LICENSE.md agree) | Fits. Pulled in by `@modelcontextprotocol/sdk` 1.x, which only imports its TypeScript types (`import type`), so none of its code runs. It looked unclear for two reasons: npm shows BSD-3-Clause for the newest version 9.0.0, and the licence file also names the IETF Trust as holder of the JSON Schema descriptions in its comments; those are unchanged excerpts with attribution, which the IETF Trust Legal Provisions (section 3.c) allow. The 2.x packages of the MCP SDK (`@modelcontextprotocol/server`) no longer need it. |

# Debian package

**English** · [Deutsch](debian-package.de.md)

With a Debian package people install an app with `apt`, without Docker: on a small home server, a Raspberry Pi with a 64-bit system or any other computer with Debian or Ubuntu. This guide is for Dana, whose app is to have one. The tool fits every app that needs Node.js and a data folder. An app with a database server of its own, such as Ablago, needs packaging of its own.

## What people get

| Place                          | What it is                                                                        |
| ------------------------------ | --------------------------------------------------------------------------------- |
| `/usr/lib/<package>`           | The app and a Node.js of its own, so that the one of the system does not matter   |
| `/etc/<package>/<package>.env` | Settings of the admin; an update leaves them as they are                          |
| `/var/lib/<package>`           | The data, readable only by the app; it stays even when the package is removed     |
| Service `<package>`            | Starts with the computer: `systemctl status <package>`, `journalctl -u <package>` |

The service keeps to the [rules of the family](../../AGENTS.md#operations-and-security): it runs as its own user, never as root, without further rights, and can write only to its data folder. If an admin has turned the service off, it stays off after an update.

## What the app brings

**One file,** `.github/debian.json`:

```json
{
  "package": "demo-pantry",
  "name": "Demo pantry",
  "prefix": "DEMO_PANTRY",
  "port": 8080,
  "manual": "https://example.org/demo-pantry/manual",
  "files": ["dist", "public", "server", "shared"],
  "start": "server/launch.ts"
}
```

| Field         | Meaning                                                                                                                       |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `package`     | Name for `apt`, the user and the folders. It never changes once it is released.                                               |
| `name`        | Name for people.                                                                                                              |
| `prefix`      | Beginning of the app's settings. The service sets `_PORT`, `_DATA_DIR`, `_VERSION`, `_COMMIT` and `_BUILT` with it.           |
| `port`        | Port of the page, from 1024 on. Choose one that no other app of the family uses, since several may run on one computer.       |
| `manual`      | Page that explains the settings.                                                                                              |
| `files`       | What the app needs to run, the built page too. The packages from npm come by themselves, tests are left out.                  |
| `start`       | File that Node.js starts, the same as in the image.                                                                           |
| `environment` | Optional: further settings, such as `{ "DEMO_PANTRY_BACKUP_DIR": "/var/lib/demo-pantry/backups" }`. Use full paths.           |
| `depends`     | Optional: Debian packages the app needs besides, such as `["qpdf"]`. They have to be in Debian 13 as well as in Ubuntu 24.04. |

The one-line description comes from `description` in `package.json`.

**What the app has to do:** have a `package-lock.json`, answer `/api/status` with `"state": "running"` once it is ready, keep everything in its data folder and end on `SIGTERM`. An app made by the starter does all of this. Packages from npm are installed without their install scripts, because what one compiles would fit only the computer it was built on; packages that bring a ready build for each system work.

## Build it with every release

A pull request builds the package and tries it. `.github/workflows/debian.yml`:

```yaml
name: Debian package
on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review, labeled]
    paths:
      - ".github/debian.json"
      - ".github/workflows/debian.yml"
      - "package-lock.json"
      - "server/launch.ts"
  workflow_dispatch:
permissions:
  contents: read
concurrency:
  group: ${{ github.workflow }}-${{ github.event.pull_request.number || github.ref }}
  cancel-in-progress: true
jobs:
  debian:
    name: Debian
    uses: motom001/basis-app/.github/workflows/debian.yml@<commit> # workflows/v2.2.0
```

The release workflow calls the same one with the tag. In the job with release-please, add the outputs, and the job `debian` below it:

```yaml
jobs:
  release:
    outputs:
      created: ${{ steps.please.outputs.release_created }}
      tag: ${{ steps.please.outputs.tag_name }}
    # … as before
  debian:
    name: Debian
    needs: release
    if: needs.release.outputs.created == 'true'
    uses: motom001/basis-app/.github/workflows/debian.yml@<commit> # workflows/v2.2.0
    with:
      tag: ${{ needs.release.outputs.tag }}
    permissions:
      contents: write
```

The packages for amd64 and arm64 are then on the release. If that fails, "Re-run failed jobs" makes up for it; a file that is already there is never exchanged.

Further inputs: `build` (default `npm run build`; the version is in `APP_VERSION`), `node-version` (default `26`) and `folder`.

## What the trial checks

No package gets onto a release before it was tried on a fresh Debian 13 and a fresh Ubuntu 24.04:

1. Install the package of the last release; the app runs as its own user without further rights.
2. Change a setting, update to the new package: version, setting and data are right.
3. Start the computer anew: the app is there again.
4. Turn the service off and install again: it stays off.
5. Remove the package, also with its settings (`purge`), and install it again: the data is still there.

Until a release has a package, the new one is packed again with a lower version for the first step.

Try it on your computer, with Docker and a Node.js 26 from nodejs.org:

```sh
npm ci && npm run build
node ../basis-app/scripts/debian/package.mjs --out /tmp/new
../basis-app/scripts/debian/trial.sh debian-13 /tmp/new/*.deb
```

## Bring it to the people

1. Add the app to [basis-app-apt](https://github.com/motom001/basis-app-apt/blob/main/docs/add-an-app.md) once its first release has the packages.
2. Describe the way in the manual, with the address <https://apt.basis-app.de>.

**Node.js is part of the package.** A security fix in Node.js reaches people only with a new release of the app, so make one then, even if nothing else has changed.

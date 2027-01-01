# {{name}}

**English** · [Deutsch](README.de.md)

[![Release](https://img.shields.io/github/v/release/{{repository}}?label=Release)](https://github.com/{{repository}}/releases/latest)
[![Licence](https://img.shields.io/badge/Licence-Apache--2.0-blue)](LICENSE){{badgeEn}}

_One sentence that works on its own: what {{name}} is and for whom._

_Once there is a website: "Pictures, manual and how to install it: [website](https://example.org/). This page is the technical part." ([what belongs where](https://github.com/motom001/basis-app/blob/main/docs/guides/website-and-readme.md))_

**Status:** just started.

## Try it

```sh
npm install
npm run dev
```

The terminal shows the address. Open it: the setup assistant asks for your language and your account, then you are signed in. The notes are made up. To start over, delete the folder `.data`.

## For people

```sh
npm run build
npm start
```

Every setting is optional and comes from the environment, with `{{prefix}}_` in front (`{{prefix}}_PORT=8080 npm start`):

| Setting       | Default                 | What it is                                                      |
| ------------- | ----------------------- | --------------------------------------------------------------- |
| `PORT`        | `3000`                  | The port                                                        |
| `DATA_DIR`    | `.data`                 | Database and server key; back up both together                  |
| `PUBLIC_URL`  | `http://localhost:PORT` | The address people use, such as your reverse proxy              |
| `LOG_LEVEL`   | `info`                  | How much the log tells, until an admin chooses it under Logging |
| `TRUST_PROXY` | `auto`                  | Whose `X-Forwarded-For` counts                                  |
| `DEMO`        | off                     | `1` starts with made-up notes                                   |

## On your server

`docker-compose.yml` runs {{name}} from its image: copy the file into a folder of its own there, then

```sh
docker compose up -d
```

Then open `http://<your server>:3000` **at once**: whoever opens the app first sets it up and becomes its admin. There is no password and no code to look for. After the setup this page is closed for good.

Everything it keeps lies in the folder `data` beside the file. `docker compose pull && docker compose up -d` updates it. Before you open it to others: [Running it safely](docs/run-safely.md).

## Where is what

| Folder    | Content                                                                |
| --------- | ---------------------------------------------------------------------- |
| `shared/` | Name, areas, texts in English and German, what a note is               |
| `server/` | Accounts, Workbench and the notes, put together in `app.ts`            |
| `src/`    | The page in the browser                                                |
| `public/` | The logo; replace `logo.svg` with your own, and later the pictures too |
| `docs/`   | [Personas](docs/personas.md), [Running it safely](docs/run-safely.md)  |

The notes are an example of the **work area**, the place next to the Workbench where people work every day. Name it as it fits (`shared/work.ts`, `"app.work"` in `shared/texts.ts`) and replace `shared/notes.ts`, `server/notes.ts` and `src/Notes.tsx` with what your app is about; the [guide of basis-app](https://github.com/motom001/basis-app/blob/main/docs/guides/build-an-app.md) goes on from there.

## First steps on GitHub

1. Create the repository `{{repository}}` and push the first commit.
2. Go through the [checklist for a new repository](https://github.com/motom001/basis-app/blob/main/docs/new-repository.md): settings, protection of `main`, security.
3. Create the labels: Actions → Labels → Run workflow.
4. Create the first milestone:

   ```sh
   gh api repos/{{repository}}/milestones -f title="First version" -f description="The smallest version somebody can use every day."
   ```

5. Let the versions count by themselves (`.github/workflows/release.yml`, [rules](https://github.com/motom001/basis-app/blob/main/AGENTS.md#releases)). GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token: only this repository, permissions Contents and Pull requests **Read and write**. Save it under Settings → Secrets and variables → Actions as `RELEASE_TOKEN`, and turn on Settings → General → "Allow auto-merge". From then on, every Monday a pull request raises the version from the commits since the last release; Actions → Release → Run workflow does it at once.
6. Look at the image: every change on `main` builds it as `ghcr.io/{{owner}}/{{image}}:next` (`.github/workflows/image.yml`). After the first run, check on GitHub under Packages that it is public, otherwise nobody can load it without signing in. Its [labels](https://github.com/motom001/basis-app/blob/main/docs/guides/container-labels.md) stand in the `Dockerfile`; choose the id `{{id}}` now if you want another one, because it never changes after the first release.
7. Fill in the [personas](docs/personas.md) and [Running it safely](docs/run-safely.md), and write the first issue.

## Licence

[Apache-2.0](LICENSE){{supportEn}}

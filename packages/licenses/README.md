# @basis-app/licenses

**English** · [Deutsch](README.de.md)

Which licences an app may take in, and the notices it has to pass on.

## What is in it

- **The rule:** which licence may stand inside our code, which only beside it, and which not at all.
- **The reasons** for the GPL and LGPL parts of the common base (Node.js on Alpine), given once for every app.
- **A plugin for Vite** that writes the notices of everything in the web page into a file beside it.
- **Commands** for the notices of the installed npm packages and for the check of a finished image.

## What it is for

Nearly every free licence asks that its text and the names of the authors go along when the software is passed on. In a finished web page or image they are easily lost. The package collects them from the parts themselves, and it says when something comes in that does not fit an app under Apache-2.0.

## When you need it

- **When you publish an app:** as an image, as a package or as a web page.
- **When you want to know** whether a licence fits, or why BusyBox is in the image.
- **Not** for the check of `package-lock.json`: the shared workflow does that by itself.

## Build it in

```sh
npm install --save-dev @basis-app/licenses
```

```ts
// vite.config.ts
import { licenceNotices } from "@basis-app/licenses/vite";

export default defineConfig({
  plugins: [licenceNotices({ app: "Pantry" })],
});
```

The page then brings `third-party-notices.txt`. `file` gives it another name, `more` adds what the bundler does not see, such as fonts. When a package brings no licence or no text, the build warns.

For the npm packages on the server, in the Dockerfile after `npm prune --omit=dev`, so that only what is passed on is named:

```sh
npx basis-notices --app-name Pantry --out THIRD-PARTY-NOTICES.txt
```

The package has to be under `dependencies` for this, or `npm prune` removes the command first.

## Check an image

`image.yml` of basis-app does this for every app ([guide](../../docs/guides/licenses.md)). By hand:

```sh
docker create --name look my-image && docker export look | tar -x -C files; docker rm look
npx basis-image-licences files .github/image-licenses.json
```

In code, `checkParts` takes the components of an app, such as those of `@basis-app/workbench/server`, and names what does not fit; `groupOf("MIT OR GPL-3.0-only")` answers for a single licence, and `kindOf` names its kind, such as `weak` or `strong` copyleft.

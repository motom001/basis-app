# The website of the family

One page that shows what belongs to the basis-app family and how it hangs together: the apps and the packages they stand on, how they work together, and how a change reaches them. German at `/`, English at `/en/`. A draft for now, published on GitHub Pages: <https://motom001.github.io/basis-app/>. The move to its own domain is [#599](https://github.com/motom001/basis-app/issues/599).

**English** · [Deutsch](README.de.md)

![The website: the apps as houses on the packages of basis-app](../docs/screenshots/website/street-en.png)

## Change something

| What                                      | Where                                                                                               |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------- |
| An app, or which packages it uses         | [`family.mjs`](family.mjs); set `checked` to the day you compared the apps with it                  |
| The words around them                     | [`texts.mjs`](texts.mjs), always in both languages                                                  |
| How the apps belong together              | `relations` in [`family.mjs`](family.mjs): `now` only for what the code of the apps really connects |
| Legal notice and privacy policy           | [`legal.mjs`](legal.mjs), with the mail addresses                                                   |
| The house of an app                       | [`houses.mjs`](houses.mjs), its colour in [`style.css`](style.css) (`data-app`)                     |
| Version of a package                      | nothing: read from `packages/*/package.json` when the page is built                                 |
| Look of header, buttons, bands and footer | `web.css` of [`@basis-app/ui`](../packages/ui/README.md#web-pages), for all websites                |

**Only public repositories.** The page and its sources are public: name no private repository and nothing from one. The address in the legal notice is the only personal data in this repository: German law asks for it.

## Build

```sh
node website/build.mjs        # into website/dist, then open index.html
```

No packages to install and no scripts on the page. `npm test` checks that both languages are complete, that every package appears and that no link inside the page leads nowhere. [`showcase.yml`](../.github/workflows/showcase.yml) publishes it from `main`, with the showcase under `showcase/` ([`pages.mjs`](pages.mjs)). The page works under any address; after a change of domain run that workflow once, so the showcase is built for the new one.

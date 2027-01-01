# The website of the family

A page that shows what belongs to the basis-app family and how it hangs together: the apps and the packages they stand on, how they work together, and how a change reaches them. German at `/`, English at `/en/`. Published on GitHub Pages: <https://basis-app.de/>.

**English** · [Deutsch](README.de.md)

![The website: the apps as houses on the packages of basis-app](../docs/screenshots/website/street-en.png)

## Change something

| What                                      | Where                                                                                                                                                     |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An app, or which packages it uses         | [`family.mjs`](family.mjs); set `checked` to the day you compared the apps with it                                                                        |
| The words around them                     | [`texts.mjs`](texts.mjs), always in both languages                                                                                                        |
| How the apps belong together              | `relations` in [`family.mjs`](family.mjs): `now` only for what the code of the apps really connects                                                       |
| Legal notice and privacy policy           | [`legal.json`](legal.json), for [every website of the family](../docs/guides/legal-pages.md)                                                              |
| The house of an app                       | [`houses.mjs`](houses.mjs), its colour in [`style.css`](style.css) (`data-app`)                                                                           |
| The picture a shared link shows           | [`social/pictures.mjs`](social/pictures.mjs), then `node website/social/draw.mjs` ([rule](../docs/guides/website-and-readme.md#picture-for-shared-links)) |
| Version of a package                      | nothing: read from `packages/*/package.json` when the page is built                                                                                       |
| The handbook for developers               | [`handbook/`](handbook): pages in `contents.mjs`, texts in `pages/` and `docs/`, examples in `controls/`                                                  |
| Look of header, buttons, bands and footer | `web.css` of [`@basis-app/ui`](../packages/ui/README.md#web-pages), for all websites                                                                      |

**Only public repositories.** The page and its sources are public: name no private repository and nothing from one. The address in the legal notice is the only personal data in this repository: German law asks for it.

## Build

```sh
npm ci                        # once, for the handbook
node website/build.mjs        # into website/dist, then open index.html
```

The start page has no scripts. The handbook has two: its search, which runs in the browser and asks no server, and the examples, which are the real components of `@basis-app/ui`. A link that leads nowhere and a repository not known to be public (`PUBLIC` in [`contents.mjs`](handbook/contents.mjs)) stop the build. `npm test` checks that both languages are complete, that every package appears and that no link inside the page leads nowhere. [`website.yml`](../.github/workflows/website.yml) publishes it from `main`, with the showcase under `showcase/` ([`pages.mjs`](pages.mjs)). The page works under any address, and always names its one on basis-app.de to search engines (`SITE` in [`build.mjs`](build.mjs)), with the same page in the other language; after a change of domain run that workflow once, so the showcase is built for the new one.

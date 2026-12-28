# Changelog

## [2.1.0](https://github.com/motom001/basis-app/compare/workflows/v2.0.0...workflows/v2.1.0) (2026-12-28)


### Features

* **packages:** add a small code kit for packages with code ([#551](https://github.com/motom001/basis-app/issues/551)) ([d3959b4](https://github.com/motom001/basis-app/commit/d3959b4ad48ba41b2eaba2129a37fbc60ccf71be))
* **postgres:** database layer for PostgreSQL ([#511](https://github.com/motom001/basis-app/issues/511)) ([4d03e39](https://github.com/motom001/basis-app/commit/4d03e39777dd2067f97f4daa3ebef115397961c0)), refs [#510](https://github.com/motom001/basis-app/issues/510)
* **server:** set up an app from home without a code, or from a file ([#523](https://github.com/motom001/basis-app/issues/523)) ([806578f](https://github.com/motom001/basis-app/commit/806578fb0b5e1641c9ee8f92daf6718404f9716b)), refs [#522](https://github.com/motom001/basis-app/issues/522)
* **ui:** keep the buttons of a step always in the same place ([#550](https://github.com/motom001/basis-app/issues/550)) ([fb2a84b](https://github.com/motom001/basis-app/commit/fb2a84b618b6a4b6710797dc1dfba05f57a8f589)), refs [#549](https://github.com/motom001/basis-app/issues/549)
* **workbench:** say plainly that hidden areas can be shown ([#539](https://github.com/motom001/basis-app/issues/539)) ([3d0be7f](https://github.com/motom001/basis-app/commit/3d0be7fb1310c788a01d4651a10337a338493e2b)), refs [#538](https://github.com/motom001/basis-app/issues/538)

## [2.0.0](https://github.com/motom001/basis-app/compare/workflows/v1.0.1...workflows/v2.0.0) (2026-12-26)


### ⚠ BREAKING CHANGES

* **workbench:** ReadRulesPage, READ_RULES_AREA and their helpers are gone. RightsPage needs the table of @basis-app/server (GET /api/rights with `table`). CallPage no longer takes readRulesHref, readRuleAppOf is now rightsColumnOf, and DEMO_RIGHTS is now createDemoRights().

### Features

* **ci:** find dead code and unused packages with knip ([#456](https://github.com/motom001/basis-app/issues/456)) ([48fc718](https://github.com/motom001/basis-app/commit/48fc7189dcb65964b1b3184e887c1c9588afe15f)), refs [#365](https://github.com/motom001/basis-app/issues/365)
* **ci:** look for secrets and personal data in every pull request ([#457](https://github.com/motom001/basis-app/issues/457)) ([6198449](https://github.com/motom001/basis-app/commit/61984495f7a7b3c57959423fd9b8092bc5696ab1)), refs [#363](https://github.com/motom001/basis-app/issues/363)
* **create:** placeholder logo from an app's name and one colour ([#455](https://github.com/motom001/basis-app/issues/455)) ([b337b5b](https://github.com/motom001/basis-app/commit/b337b5b4d5d538e55f2e9fee20c479b7f5eb9bce)), refs [#356](https://github.com/motom001/basis-app/issues/356)
* **create:** start a new app with one command ([#458](https://github.com/motom001/basis-app/issues/458)) ([f8026ef](https://github.com/motom001/basis-app/commit/f8026efff056d6bad6011b104cb95e3194ad7bb1)), refs [#355](https://github.com/motom001/basis-app/issues/355) [#357](https://github.com/motom001/basis-app/issues/357)
* **packages:** run package code in its own process ([#477](https://github.com/motom001/basis-app/issues/477)) ([0f86bf6](https://github.com/motom001/basis-app/commit/0f86bf62c32381e2a118e27e86bf4346fa0af3c8)), refs [#476](https://github.com/motom001/basis-app/issues/476)
* **tooling:** baseline of existing findings, so stricter rules can start ([#454](https://github.com/motom001/basis-app/issues/454)) ([f39934d](https://github.com/motom001/basis-app/commit/f39934d1185cbf36f09a38168867b26a06127017)), refs [#362](https://github.com/motom001/basis-app/issues/362)
* **ui:** a button that carries its whole action ([#449](https://github.com/motom001/basis-app/issues/449)) ([616ceec](https://github.com/motom001/basis-app/commit/616ceec1ec95d7f2d44a2a6e92fd8532f5688e03)), refs [#448](https://github.com/motom001/basis-app/issues/448)
* **ui:** the save bar takes the delete button as data ([#451](https://github.com/motom001/basis-app/issues/451)) ([ff1555e](https://github.com/motom001/basis-app/commit/ff1555ead7f6aa66132c25cf1d752856fcdf464f)), refs [#450](https://github.com/motom001/basis-app/issues/450)
* **workbench:** list of areas without React and server code ([#502](https://github.com/motom001/basis-app/issues/502)) ([e6ad8b1](https://github.com/motom001/basis-app/commit/e6ad8b16fd7d5be2920d34665aa71956a5c76bf8))
* **workbench:** order the groups and areas of the navigation ([#496](https://github.com/motom001/basis-app/issues/496)) ([a777fb6](https://github.com/motom001/basis-app/commit/a777fb639b05750e58184f8d8655fc56cdecb3fc))
* **workbench:** rights as one table with create, read, update, delete and execute ([#483](https://github.com/motom001/basis-app/issues/483)) ([48c0d33](https://github.com/motom001/basis-app/commit/48c0d339b7a8daea83ccf30f2be4c516bee999c3))


### Bug Fixes

* **ci:** fewer false alarms in the search for personal data ([#462](https://github.com/motom001/basis-app/issues/462)) ([867608a](https://github.com/motom001/basis-app/commit/867608a44197cc7b7fadf4a2ab553fefb597ac1d))
* **workbench:** bring @basis-app/packages along in a version that fits ([#470](https://github.com/motom001/basis-app/issues/470)) ([8b2ba21](https://github.com/motom001/basis-app/commit/8b2ba216c446a8e66d923354f1d3875110814ba7))
* **workbench:** no two files that differ only in upper and lower case ([#507](https://github.com/motom001/basis-app/issues/507)) ([6dd1f7f](https://github.com/motom001/basis-app/commit/6dd1f7f1e91eeb557b9ae2f4669c5a449df05312))

## [1.0.1](https://github.com/motom001/basis-app/compare/workflows/v1.0.0...workflows/v1.0.1) (2026-12-22)


### Bug Fixes

* close the code scanning alerts of the images and the server ([#427](https://github.com/motom001/basis-app/issues/427)) ([b13fd70](https://github.com/motom001/basis-app/commit/b13fd7072a0d16e4328ebe6cd2b8023a751f87bd))

## 1.0.0 (2026-12-19)


### Features

* a settings type for address ranges, and Test connection shows what it did ([#387](https://github.com/motom001/basis-app/issues/387)) ([4572799](https://github.com/motom001/basis-app/commit/457279989fe6298b02a6a31b6b8a8033e9283cad))
* **ci:** issue lifecycle with GitHub's issue status and an issue check ([#391](https://github.com/motom001/basis-app/issues/391)) ([6993d0a](https://github.com/motom001/basis-app/commit/6993d0a281450654553484080d783387ecf9304f))
* **demo:** log route, second-factor test and one command to run ([#345](https://github.com/motom001/basis-app/issues/345)) ([e63ecb2](https://github.com/motom001/basis-app/commit/e63ecb2023a86b84c3350869f4232c9981248e59))
* **demo:** run the demo with Docker and a Cloudflare tunnel ([#165](https://github.com/motom001/basis-app/issues/165)) ([ef183a1](https://github.com/motom001/basis-app/commit/ef183a1054f2e056ebfde65b30a591d1a47e11df))
* **packages:** search for new versions and update all packages with one preview ([#139](https://github.com/motom001/basis-app/issues/139)) ([a836e09](https://github.com/motom001/basis-app/commit/a836e098152544f282d36950cf04ff2149756164))
* **packages:** settings per user for packages ([#402](https://github.com/motom001/basis-app/issues/402)) ([4b13f36](https://github.com/motom001/basis-app/commit/4b13f3653a92a3f3ed04b8b25b4858094e300788))
* read rules per system for connected apps ([#234](https://github.com/motom001/basis-app/issues/234)) ([d43c82e](https://github.com/motom001/basis-app/commit/d43c82e360948d3217723404751572dffb8463a1))
* **repo:** one label set for the family, exclusive groups and a weekly list ([#376](https://github.com/motom001/basis-app/issues/376)) ([8118e86](https://github.com/motom001/basis-app/commit/8118e867feca736c1da0067143d3f9999f776f01)), closes [#358](https://github.com/motom001/basis-app/issues/358) [#359](https://github.com/motom001/basis-app/issues/359) [#360](https://github.com/motom001/basis-app/issues/360)
* **server:** serve MCP tools with rights, preview and audit log ([#196](https://github.com/motom001/basis-app/issues/196)) ([89ea41a](https://github.com/motom001/basis-app/commit/89ea41af2e2fd72cd3797668a97893b67916e802)), closes [#191](https://github.com/motom001/basis-app/issues/191)
* **server:** serve MCP with the 2.x SDK ([#222](https://github.com/motom001/basis-app/issues/222)) ([e254068](https://github.com/motom001/basis-app/commit/e2540687de60f4fafcbea0e2efe56eb53ff3ab0f))
* **server:** sign in with a passkey ([#143](https://github.com/motom001/basis-app/issues/143)) ([e9ada55](https://github.com/motom001/basis-app/commit/e9ada55b4f4f875742739796f0c3c70d3abb2e12))
* **server:** start containers as the owner of their data folder ([#240](https://github.com/motom001/basis-app/issues/240)) ([e0cfbeb](https://github.com/motom001/basis-app/commit/e0cfbeb6fabbc5fa01e4a2d5af373c0bddfa0eb5)), closes [#238](https://github.com/motom001/basis-app/issues/238)
* **showcase:** an app on basis-app in the browser and as an image, with a manual ([#168](https://github.com/motom001/basis-app/issues/168)) ([b221771](https://github.com/motom001/basis-app/commit/b221771b8df3f60bc9c8b11158bb3c214e1c8413))
* **showcase:** hidden areas, support link, plain sample values ([#171](https://github.com/motom001/basis-app/issues/171)) ([c9ce766](https://github.com/motom001/basis-app/commit/c9ce76655acac88011772eb1c2dbc2d224de253d)), closes [#170](https://github.com/motom001/basis-app/issues/170)
* **showcase:** real sign-in and users in the image ([#207](https://github.com/motom001/basis-app/issues/207)) ([a199a2d](https://github.com/motom001/basis-app/commit/a199a2d92a00ac5f79fa41a1f2d406bbdb11a05f)), closes [#174](https://github.com/motom001/basis-app/issues/174)
* **tooling:** shared configuration as the package @basis-app/tooling ([#377](https://github.com/motom001/basis-app/issues/377)) ([02d9e21](https://github.com/motom001/basis-app/commit/02d9e21187928cb591e35a8c2b5cf7117311dadf)), closes [#361](https://github.com/motom001/basis-app/issues/361)
* **ui:** icons in the side navigation of the Workbench and My account ([#417](https://github.com/motom001/basis-app/issues/417)) ([46f1663](https://github.com/motom001/basis-app/commit/46f1663055583176e1f4de3f7cca8e3ce84015f5)), closes [#415](https://github.com/motom001/basis-app/issues/415)
* **workbench:** check for a newer image on the app's channel ([#267](https://github.com/motom001/basis-app/issues/267)) ([9b1012a](https://github.com/motom001/basis-app/commit/9b1012a38756d7039370744570ce9c43b59399e8)), closes [#266](https://github.com/motom001/basis-app/issues/266)
* **workbench:** pages for packages: catalogue, preview, updates, upload and code ([#152](https://github.com/motom001/basis-app/issues/152)) ([1b7105d](https://github.com/motom001/basis-app/commit/1b7105d5c356aabcfca7de869823a9ce46be967a))
* **workbench:** tours and tips from the app, packages and admins ([#157](https://github.com/motom001/basis-app/issues/157)) ([f87767b](https://github.com/motom001/basis-app/commit/f87767b7137dc5b5b0718150caf3984b91f7369a)), closes [#60](https://github.com/motom001/basis-app/issues/60) [#61](https://github.com/motom001/basis-app/issues/61)


### Bug Fixes

* align the glossary with Ablago (KI-Assistent, Berechtigungsstufe, Ausprobieren) ([#276](https://github.com/motom001/basis-app/issues/276)) ([68420bb](https://github.com/motom001/basis-app/commit/68420bb5579d26ad906b93a68ddd3887c2165d6a))
* **ci:** images carry their version, commit and build time ([#246](https://github.com/motom001/basis-app/issues/246)) ([b750348](https://github.com/motom001/basis-app/commit/b7503480090db7367f4a900028fd26df2430103a)), closes [#245](https://github.com/motom001/basis-app/issues/245)
* **ci:** let the release token write the workflows' version file ([#425](https://github.com/motom001/basis-app/issues/425)) ([8047b13](https://github.com/motom001/basis-app/commit/8047b139a1cd06a304d0a32fc2e6360383cc9393))
* **ci:** lint without own config no longer meets basis-app's nested config ([#392](https://github.com/motom001/basis-app/issues/392)) ([4cb6222](https://github.com/motom001/basis-app/commit/4cb6222e4b8003a2631fd1f327d4e2e94eda4992))
* **ci:** nightly next publishes a package that is not on npm yet ([#249](https://github.com/motom001/basis-app/issues/249)) ([f8c0d7c](https://github.com/motom001/basis-app/commit/f8c0d7c3386b23f04e002c1061e92ca098385640))
* **ci:** nightly next publishes the other packages when one fails ([#395](https://github.com/motom001/basis-app/issues/395)) ([69e0662](https://github.com/motom001/basis-app/commit/69e06623604102fd7014f1bfdffeee518d98c847))
* German screens say Berechtigungen, Systemkonto and verbundener Assistent ([#265](https://github.com/motom001/basis-app/issues/265)) ([05a88ba](https://github.com/motom001/basis-app/commit/05a88ba6f4bc9f5d027e0fe45b6d193bf49bdb2e))

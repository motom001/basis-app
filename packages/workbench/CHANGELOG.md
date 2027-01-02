# Changelog

## [0.15.0](https://github.com/motom001/basis-app/compare/workbench-v0.14.2...workbench-v0.15.0) (2027-01-02)


### Features

* sign in again in a window, without losing what was entered ([#868](https://github.com/motom001/basis-app/issues/868)) ([f52b627](https://github.com/motom001/basis-app/commit/f52b6279f6e9602e5a0ac791ad7eef308f45802a)), refs [#866](https://github.com/motom001/basis-app/issues/866)


### Bug Fixes

* the last small controls of My account, logging and packages take a finger ([#848](https://github.com/motom001/basis-app/issues/848)) ([4766069](https://github.com/motom001/basis-app/commit/47660696d035194c7bbad2a8be322db0a67423bf)), refs [#845](https://github.com/motom001/basis-app/issues/845)
* **workbench:** ask before unsaved settings of a connection are lost ([#867](https://github.com/motom001/basis-app/issues/867)) ([10344ac](https://github.com/motom001/basis-app/commit/10344ac1244304bccdafcc786c386b76d48ae647))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @basis-app/ui bumped from ^0.14.0 to ^0.15.0

## [0.14.2](https://github.com/motom001/basis-app/compare/workbench-v0.14.1...workbench-v0.14.2) (2027-01-02)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @basis-app/ui bumped from ^0.13.0 to ^0.14.0

## [0.14.1](https://github.com/motom001/basis-app/compare/workbench-v0.14.0...workbench-v0.14.1) (2027-01-02)


### Bug Fixes

* **server:** the readable file beside a backup says person or schedule ([#834](https://github.com/motom001/basis-app/issues/834)) ([8b5c432](https://github.com/motom001/basis-app/commit/8b5c432a66b3d79ef1115a58d7924c02c1c6c4d3))

## [0.14.0](https://github.com/motom001/basis-app/compare/workbench-v0.13.1...workbench-v0.14.0) (2027-01-02)


### Features

* a package links to its page in the catalogue ([#811](https://github.com/motom001/basis-app/issues/811)) ([9b7e6e4](https://github.com/motom001/basis-app/commit/9b7e6e465a8be5233599d33cdb0cd864539589e1)), refs [#810](https://github.com/motom001/basis-app/issues/810)
* entries of a setting can be chosen from a list ([#807](https://github.com/motom001/basis-app/issues/807)) ([08e916c](https://github.com/motom001/basis-app/commit/08e916c63b2e66b2791e3177a2687b0407698bdf)), refs [#805](https://github.com/motom001/basis-app/issues/805)
* the list of a setting is a table to sort and filter ([#817](https://github.com/motom001/basis-app/issues/817)) ([3767f0d](https://github.com/motom001/basis-app/commit/3767f0d5e95011b74469fdd0ea34746be6234d0d)), refs [#814](https://github.com/motom001/basis-app/issues/814)
* **workbench:** set up a connection step by step in one window ([#821](https://github.com/motom001/basis-app/issues/821)) ([9793ba0](https://github.com/motom001/basis-app/commit/9793ba0349039daf90a95d3371df60676d08e0d1)), refs [#820](https://github.com/motom001/basis-app/issues/820)
* **workbench:** test the tools of a connection on its page ([#812](https://github.com/motom001/basis-app/issues/812)) ([669606c](https://github.com/motom001/basis-app/commit/669606c660e283d9fda2bb73bc0611274dcbeb0e)), refs [#813](https://github.com/motom001/basis-app/issues/813)


### Bug Fixes

* **ui:** ask before unsaved changes are lost within the app ([#831](https://github.com/motom001/basis-app/issues/831)) ([995db93](https://github.com/motom001/basis-app/commit/995db931d0d8c5b3404ce423a9cf82c9935a7e5d)), refs [#830](https://github.com/motom001/basis-app/issues/830)
* **workbench:** the way back takes a finger on a phone ([#829](https://github.com/motom001/basis-app/issues/829)) ([49055e4](https://github.com/motom001/basis-app/commit/49055e4746a758aa54dcb71832f1d120241ad5c0)), refs [#828](https://github.com/motom001/basis-app/issues/828)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @basis-app/packages bumped from ^0.16.1 to ^0.17.0
    * @basis-app/ui bumped from ^0.12.1 to ^0.13.0

## [0.13.1](https://github.com/motom001/basis-app/compare/workbench-v0.13.0...workbench-v0.13.1) (2027-01-01)


### Bug Fixes

* everything can be tapped on a phone ([#799](https://github.com/motom001/basis-app/issues/799)) ([ab1b0d5](https://github.com/motom001/basis-app/commit/ab1b0d5de4daf3995bb885eb89384427e665dcf1)), refs [#797](https://github.com/motom001/basis-app/issues/797)
* notice when notifications fail and try again ([#793](https://github.com/motom001/basis-app/issues/793)) ([a5553d9](https://github.com/motom001/basis-app/commit/a5553d9a7c980fe9b9a940ca5877e49d773ca3e5)), refs [#792](https://github.com/motom001/basis-app/issues/792)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @basis-app/packages bumped from ^0.16.0 to ^0.16.1
    * @basis-app/ui bumped from ^0.12.0 to ^0.12.1

## [0.13.0](https://github.com/motom001/basis-app/compare/workbench-v0.12.0...workbench-v0.13.0) (2027-01-01)


### ⚠ BREAKING CHANGES

* **workbench:** `CallList` has no `settings`, `CallPage` no `api` and no entry "settings", and `CALLS_SETTINGS` is gone. Add `CALL_LOG_AREA` to the areas and show `CallsSettingsPage` there. The routes of the settings need the right for the area `call-log`.
* WebAccess, webAccessGuard, webAccessRoutes, OUTSIDE_PATHS, WebAccessSetting, web-access.css and localOnly of approvalRoutes are gone. Where the setting was on, the web interface answers every address after the update; tell the admins first, so that they can close the way from outside in the reverse proxy or use a VPN.

### Features

* a picture beside the name and a search over the Workbench in every app ([#582](https://github.com/motom001/basis-app/issues/582)) ([e9a0bbf](https://github.com/motom001/basis-app/commit/e9a0bbf8e5770516376d690aa3f3c1997de9786b))
* a reload button and a tile that reloads itself ([#762](https://github.com/motom001/basis-app/issues/762)) ([1f64525](https://github.com/motom001/basis-app/commit/1f64525eb36899a28a5abc9ab42a138873fccc28)), refs [#757](https://github.com/motom001/basis-app/issues/757)
* allowing a package for an AI assistant can open its locked tools too ([#718](https://github.com/motom001/basis-app/issues/718)) ([1f4c0ea](https://github.com/motom001/basis-app/commit/1f4c0eaf037d037c6b8c44f1747227d403c6cfc5)), refs [#717](https://github.com/motom001/basis-app/issues/717)
* ask before reading, where the rights say so ([#593](https://github.com/motom001/basis-app/issues/593)) ([bfc9e93](https://github.com/motom001/basis-app/commit/bfc9e93960b8e3425d95f0639254caa92fd38538))
* **create:** new apps bring the notices about the work of others ([#754](https://github.com/motom001/basis-app/issues/754)) ([0d29e53](https://github.com/motom001/basis-app/commit/0d29e531b154c5fc39dfc100f708a1b1f454791d)), refs [#753](https://github.com/motom001/basis-app/issues/753)
* disable a connection for a while ([#655](https://github.com/motom001/basis-app/issues/655)) ([6e46243](https://github.com/motom001/basis-app/commit/6e462434bfb3d55e5b5c555131db0257a637dea1)), refs [#653](https://github.com/motom001/basis-app/issues/653)
* every app with users brings the whole sign-in protection ([#731](https://github.com/motom001/basis-app/issues/731)) ([4fa1e84](https://github.com/motom001/basis-app/commit/4fa1e8455687e261472f48a36018c24912ffac47)), refs [#719](https://github.com/motom001/basis-app/issues/719) [#740](https://github.com/motom001/basis-app/issues/740)
* every Workbench brings the standard areas and maintenance mode ([#737](https://github.com/motom001/basis-app/issues/737)) ([cc95307](https://github.com/motom001/basis-app/commit/cc9530772991fbc7b742bb90915d06c27c051c74)), refs [#727](https://github.com/motom001/basis-app/issues/727) [#728](https://github.com/motom001/basis-app/issues/728)
* lines of the log in the language of whoever reads them ([#747](https://github.com/motom001/basis-app/issues/747)) ([7c67cba](https://github.com/motom001/basis-app/commit/7c67cba4ad03543cc0bb2c81942dd6fb23841536)), refs [#739](https://github.com/motom001/basis-app/issues/739)
* list connections by state, their packages in the navigation ([#658](https://github.com/motom001/basis-app/issues/658)) ([0d3dbbb](https://github.com/motom001/basis-app/commit/0d3dbbbc70b8eeea2f3f08e57c9242c237ca8ee9)), refs [#656](https://github.com/motom001/basis-app/issues/656)
* maintenance mode with Workbench page and notice bar ([#558](https://github.com/motom001/basis-app/issues/558)) ([4f3fb65](https://github.com/motom001/basis-app/commit/4f3fb659c96510b145915bc743a458acba43def2)), refs [#557](https://github.com/motom001/basis-app/issues/557)
* My account as a window, a work area next to the Workbench, passkeys in every app ([#581](https://github.com/motom001/basis-app/issues/581)) ([b19a236](https://github.com/motom001/basis-app/commit/b19a23699d3e5c12c0c67d4e4df484c67b2d1854))
* no connection until somebody adds one ([#660](https://github.com/motom001/basis-app/issues/660)) ([e2bc22b](https://github.com/motom001/basis-app/commit/e2bc22bc77f65ed9a679f697c8dc8a06de27f8a2)), refs [#657](https://github.com/motom001/basis-app/issues/657)
* **packages:** connect a device by pressing its button ([#564](https://github.com/motom001/basis-app/issues/564)) ([175d48a](https://github.com/motom001/basis-app/commit/175d48a09ed1263fbfddd9ab304deaeabb63b6f1)), refs [#563](https://github.com/motom001/basis-app/issues/563)
* remove the setting for the local network ([#615](https://github.com/motom001/basis-app/issues/615)) ([24fb3e2](https://github.com/motom001/basis-app/commit/24fb3e21c1c0fcdd26da5b7a6b15f96f138f2454))
* report an error and About in the account menu of every app ([#738](https://github.com/motom001/basis-app/issues/738)) ([c5c0441](https://github.com/motom001/basis-app/commit/c5c0441d80ade5bae61195ce3fb1eb0df9ef22c0)), refs [#732](https://github.com/motom001/basis-app/issues/732)
* the app itself asks the person before an AI assistant changes something ([#562](https://github.com/motom001/basis-app/issues/562)) ([9157948](https://github.com/motom001/basis-app/commit/9157948709a3bc6ad743fe9b06a43045a5fca844)), refs [#561](https://github.com/motom001/basis-app/issues/561)
* the log tells the normal course, and admins choose how it is kept ([#735](https://github.com/motom001/basis-app/issues/735)) ([afba3a2](https://github.com/motom001/basis-app/commit/afba3a2b400ca3e2d1aacfff2819bef82f5a8a6e)), refs [#720](https://github.com/motom001/basis-app/issues/720) [#721](https://github.com/motom001/basis-app/issues/721)
* the search of the Workbench finds the manual and shows results with a preview ([#744](https://github.com/motom001/basis-app/issues/744)) ([4d90385](https://github.com/motom001/basis-app/commit/4d903856714241e64fc15668feb0c52e0af1c624)), refs [#733](https://github.com/motom001/basis-app/issues/733)
* tidy the AI assistants area and say who is responsible ([#675](https://github.com/motom001/basis-app/issues/675)) ([5317322](https://github.com/motom001/basis-app/commit/53173227dd16ab15fc51c2c340774a3bd4a3cf37))
* **workbench:** call log as an area of its own under Settings ([#679](https://github.com/motom001/basis-app/issues/679)) ([3045c19](https://github.com/motom001/basis-app/commit/3045c19c812503f26bb0b0b59cd004b3d763aa7e))
* **workbench:** open, sort and trace the components of a build ([#683](https://github.com/motom001/basis-app/issues/683)) ([0bbe45e](https://github.com/motom001/basis-app/commit/0bbe45ecc7bc1f57dcf5dad588645bf0658fd10b)), refs [#681](https://github.com/motom001/basis-app/issues/681)
* **workbench:** questions and switches in the look of the app ([#703](https://github.com/motom001/basis-app/issues/703)) ([abb99e6](https://github.com/motom001/basis-app/commit/abb99e6d8fd3b1eb2576080ae2f2592540479279)), refs [#642](https://github.com/motom001/basis-app/issues/642)
* **workbench:** show the rights and calls of an AI assistant on its page ([#674](https://github.com/motom001/basis-app/issues/674)) ([ae8d413](https://github.com/motom001/basis-app/commit/ae8d413c328c5fee417ee9dbebf46ac34bca36d4))
* **workbench:** support the project at the bottom left of every app ([#734](https://github.com/motom001/basis-app/issues/734)) ([dd26751](https://github.com/motom001/basis-app/commit/dd26751d6a0f168999c3673cc1f7bceca3c4e7cb)), refs [#729](https://github.com/motom001/basis-app/issues/729) [#730](https://github.com/motom001/basis-app/issues/730)
* **workbench:** support the project in the window About ([#746](https://github.com/motom001/basis-app/issues/746)) ([715e1f1](https://github.com/motom001/basis-app/commit/715e1f10335ea57df040b203527d47bca6de35eb)), refs [#742](https://github.com/motom001/basis-app/issues/742)
* **workbench:** system health in every app, with processes, server and folders ([#736](https://github.com/motom001/basis-app/issues/736)) ([0c205d1](https://github.com/motom001/basis-app/commit/0c205d1c2cfbe064dc9533595aafb725c725f86f)), refs [#724](https://github.com/motom001/basis-app/issues/724)
* **workbench:** the overview names broken connections and failed calls ([#695](https://github.com/motom001/basis-app/issues/695)) ([0a096b0](https://github.com/motom001/basis-app/commit/0a096b0b948165974df119d3e36225e8fdafc72c)), refs [#694](https://github.com/motom001/basis-app/issues/694)


### Bug Fixes

* a failed call says why it failed and what to do ([#697](https://github.com/motom001/basis-app/issues/697)) ([3f6d1f6](https://github.com/motom001/basis-app/commit/3f6d1f62b905d6f53d18c50b461e29f4069e698d)), refs [#696](https://github.com/motom001/basis-app/issues/696)
* allow a right beside one that the person allows less of ([#560](https://github.com/motom001/basis-app/issues/560)) ([c616b86](https://github.com/motom001/basis-app/commit/c616b863d6057f7af80cf7c349d650b77f87a194)), refs [#559](https://github.com/motom001/basis-app/issues/559)
* every package brings its licence text and the notices of others ([#687](https://github.com/motom001/basis-app/issues/687)) ([9f9f32e](https://github.com/motom001/basis-app/commit/9f9f32e5ac343f097693bff57db683a8e501d1f4))
* fetching the catalogue keeps the tab, its button spins only when pressed ([#678](https://github.com/motom001/basis-app/issues/678)) ([3ebe883](https://github.com/motom001/basis-app/commit/3ebe883c70e7958fd906836ad1aa25350014ec6c))
* offer the first connection of a package that allows only one ([#662](https://github.com/motom001/basis-app/issues/662)) ([16358b6](https://github.com/motom001/basis-app/commit/16358b6ad189d255d8b2df7774eefd83d815bc01))
* **server:** count a call as failed when the tool says so ([#554](https://github.com/motom001/basis-app/issues/554)) ([7d39c45](https://github.com/motom001/basis-app/commit/7d39c45d8ecbd2749a09be5c62712f1288a3b059)), refs [#553](https://github.com/motom001/basis-app/issues/553)
* **ui:** notice a new version or a lost server without a click ([#573](https://github.com/motom001/basis-app/issues/573)) ([6f2fadc](https://github.com/motom001/basis-app/commit/6f2fadc2ef2144675fff66136bec103d53ea7639)), refs [#572](https://github.com/motom001/basis-app/issues/572)
* **workbench:** connections of packages without code show what the app hands in ([#700](https://github.com/motom001/basis-app/issues/700)) ([516bbcd](https://github.com/motom001/basis-app/commit/516bbcdf0c356bd2f2b4f63e94477774ba6af5c7)), refs [#597](https://github.com/motom001/basis-app/issues/597)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @basis-app/packages bumped from ^0.15.0 to ^0.16.0
    * @basis-app/ui bumped from ^0.11.0 to ^0.12.0

## [0.12.0](https://github.com/motom001/basis-app/compare/workbench-v0.11.0...workbench-v0.12.0) (2026-12-28)


### Features

* **workbench:** let an app bring its own parts to the backup page ([#531](https://github.com/motom001/basis-app/issues/531)) ([529d519](https://github.com/motom001/basis-app/commit/529d5197ee9883f7f18d21df79f0d5d76e0a3add))
* **workbench:** say plainly that hidden areas can be shown ([#539](https://github.com/motom001/basis-app/issues/539)) ([3d0be7f](https://github.com/motom001/basis-app/commit/3d0be7fb1310c788a01d4651a10337a338493e2b)), refs [#538](https://github.com/motom001/basis-app/issues/538)


### Bug Fixes

* **workbench:** full tap area for "Customise Workbench" on touch screens ([#548](https://github.com/motom001/basis-app/issues/548)) ([87fa813](https://github.com/motom001/basis-app/commit/87fa8130f8032a81559229b631636cd793bd72b7))
* **workbench:** one space needed on the backup page, calm links on the phone ([#533](https://github.com/motom001/basis-app/issues/533)) ([cb4bcde](https://github.com/motom001/basis-app/commit/cb4bcdefce7d5c43e4a8b823e4de6d240c8d4dfb))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @basis-app/packages bumped from ^0.14.0 to ^0.15.0
    * @basis-app/ui bumped from ^0.10.0 to ^0.11.0

## [0.11.0](https://github.com/motom001/basis-app/compare/workbench-v0.10.0...workbench-v0.11.0) (2026-12-26)


### ⚠ BREAKING CHANGES

* **workbench:** ReadRulesPage, READ_RULES_AREA and their helpers are gone. RightsPage needs the table of @basis-app/server (GET /api/rights with `table`). CallPage no longer takes readRulesHref, readRuleAppOf is now rightsColumnOf, and DEMO_RIGHTS is now createDemoRights().

### Features

* an update shows what it changes about the rights of a tool ([#486](https://github.com/motom001/basis-app/issues/486)) ([98a8113](https://github.com/motom001/basis-app/commit/98a8113739c88c40d5d9ce23d42063b242316f3b)), refs [#485](https://github.com/motom001/basis-app/issues/485)
* **ci:** find dead code and unused packages with knip ([#456](https://github.com/motom001/basis-app/issues/456)) ([48fc718](https://github.com/motom001/basis-app/commit/48fc7189dcb65964b1b3184e887c1c9588afe15f)), refs [#365](https://github.com/motom001/basis-app/issues/365)
* **create:** placeholder logo from an app's name and one colour ([#455](https://github.com/motom001/basis-app/issues/455)) ([b337b5b](https://github.com/motom001/basis-app/commit/b337b5b4d5d538e55f2e9fee20c479b7f5eb9bce)), refs [#356](https://github.com/motom001/basis-app/issues/356)
* **create:** start a new app with one command ([#458](https://github.com/motom001/basis-app/issues/458)) ([f8026ef](https://github.com/motom001/basis-app/commit/f8026efff056d6bad6011b104cb95e3194ad7bb1)), refs [#355](https://github.com/motom001/basis-app/issues/355) [#357](https://github.com/motom001/basis-app/issues/357)
* packages say what each action of a tool needs ([#484](https://github.com/motom001/basis-app/issues/484)) ([a556bc4](https://github.com/motom001/basis-app/commit/a556bc4d9c2d4732ecf2faac89677da3530c4073))
* **ui:** drag the whole line between columns, usual widths per place ([#494](https://github.com/motom001/basis-app/issues/494)) ([f2a9142](https://github.com/motom001/basis-app/commit/f2a9142ec941aff2780c54b3d47a30a05a3ae960))
* **ui:** the search field clears with × and Esc ([#465](https://github.com/motom001/basis-app/issues/465)) ([f670534](https://github.com/motom001/basis-app/commit/f670534b904ec1369d1adc1dec68c0e96ca5604e))
* **workbench:** list of areas without React and server code ([#502](https://github.com/motom001/basis-app/issues/502)) ([e6ad8b1](https://github.com/motom001/basis-app/commit/e6ad8b16fd7d5be2920d34665aa71956a5c76bf8))
* **workbench:** order the groups and areas of the navigation ([#496](https://github.com/motom001/basis-app/issues/496)) ([a777fb6](https://github.com/motom001/basis-app/commit/a777fb639b05750e58184f8d8655fc56cdecb3fc))
* **workbench:** overview and customise parts for apps with their own page ([#508](https://github.com/motom001/basis-app/issues/508)) ([d72ab2c](https://github.com/motom001/basis-app/commit/d72ab2c7c6d22016e450452c8d2e0bea925644ad))
* **workbench:** own addresses, icons and hints in the navigation ([#504](https://github.com/motom001/basis-app/issues/504)) ([a6c60e0](https://github.com/motom001/basis-app/commit/a6c60e09b3343e8a2f8f7d5a1435f657ab23dbe4))
* **workbench:** rights as one table with create, read, update, delete and execute ([#483](https://github.com/motom001/basis-app/issues/483)) ([48c0d33](https://github.com/motom001/basis-app/commit/48c0d339b7a8daea83ccf30f2be4c516bee999c3))
* **workbench:** search every kept call and leave space below pages ([#490](https://github.com/motom001/basis-app/issues/490)) ([7408ce1](https://github.com/motom001/basis-app/commit/7408ce156978dc32110f99763f9e6d00f6667626)), refs [#488](https://github.com/motom001/basis-app/issues/488) [#489](https://github.com/motom001/basis-app/issues/489)
* **workbench:** words, finished jobs, own search and phone tabs in the navigation ([#498](https://github.com/motom001/basis-app/issues/498)) ([b736332](https://github.com/motom001/basis-app/commit/b736332fce4aef7f2980618a77f55e3659cbf913))


### Bug Fixes

* **workbench:** bring @basis-app/packages along in a version that fits ([#470](https://github.com/motom001/basis-app/issues/470)) ([8b2ba21](https://github.com/motom001/basis-app/commit/8b2ba216c446a8e66d923354f1d3875110814ba7))
* **workbench:** no two files that differ only in upper and lower case ([#507](https://github.com/motom001/basis-app/issues/507)) ([6dd1f7f](https://github.com/motom001/basis-app/commit/6dd1f7f1e91eeb557b9ae2f4669c5a449df05312))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @basis-app/packages bumped from ^0.13.0 to ^0.14.0
    * @basis-app/ui bumped from ^0.9.0 to ^0.10.0

## [0.10.0](https://github.com/motom001/basis-app/compare/workbench-v0.9.0...workbench-v0.10.0) (2026-12-22)


### Features

* **server:** name the protocol and session of each MCP call in the log ([#430](https://github.com/motom001/basis-app/issues/430)) ([90a0719](https://github.com/motom001/basis-app/commit/90a0719ed92cba97f2c9c611c449b0f02d680e4d)), closes [#429](https://github.com/motom001/basis-app/issues/429)


### Bug Fixes

* close the code scanning alerts of the images and the server ([#427](https://github.com/motom001/basis-app/issues/427)) ([b13fd70](https://github.com/motom001/basis-app/commit/b13fd7072a0d16e4328ebe6cd2b8023a751f87bd))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @basis-app/rules bumped from ^1.0.0 to ^1.1.0
    * @basis-app/ui bumped from ^0.8.0 to ^0.9.0

## [0.9.0](https://github.com/motom001/basis-app/compare/workbench-v0.8.0...workbench-v0.9.0) (2026-12-19)


### Features

* a settings type for address ranges, and Test connection shows what it did ([#387](https://github.com/motom001/basis-app/issues/387)) ([4572799](https://github.com/motom001/basis-app/commit/457279989fe6298b02a6a31b6b8a8033e9283cad))
* **packages:** anchors of the shared UI for tours and tips ([#370](https://github.com/motom001/basis-app/issues/370)) ([50ac347](https://github.com/motom001/basis-app/commit/50ac347a4dd18140bcc062bf4107367550ac497c)), closes [#59](https://github.com/motom001/basis-app/issues/59)
* **packages:** keep the raw requests of a package to its device in the call log ([#412](https://github.com/motom001/basis-app/issues/412)) ([a6606c1](https://github.com/motom001/basis-app/commit/a6606c1399913c6743e6e503817cd7d953cd941b)), closes [#411](https://github.com/motom001/basis-app/issues/411)
* **packages:** settings per user for packages ([#402](https://github.com/motom001/basis-app/issues/402)) ([4b13f36](https://github.com/motom001/basis-app/commit/4b13f3653a92a3f3ed04b8b25b4858094e300788))
* **packages:** tools locked for AI assistants until allowed ([#374](https://github.com/motom001/basis-app/issues/374)) ([4f5009a](https://github.com/motom001/basis-app/commit/4f5009af86471d5f677a64e3fa0ca5af06a9337f)), closes [#344](https://github.com/motom001/basis-app/issues/344)
* **server,workbench:** sign in as another person, visibly and logged ([#382](https://github.com/motom001/basis-app/issues/382)) ([3286a0c](https://github.com/motom001/basis-app/commit/3286a0ccbe424411aba706ee79290b1d9b608995)), closes [#347](https://github.com/motom001/basis-app/issues/347)
* **server:** API keys with an extra right the app defines ([#381](https://github.com/motom001/basis-app/issues/381)) ([879fca0](https://github.com/motom001/basis-app/commit/879fca09734db34b3563e460a4c035287479ce78)), closes [#349](https://github.com/motom001/basis-app/issues/349)
* **server:** switch the password off for one person, and a password hint ([#380](https://github.com/motom001/basis-app/issues/380)) ([2acd102](https://github.com/motom001/basis-app/commit/2acd102e5b6e98c8eee829cfc8a9ff0a2787ce69)), closes [#348](https://github.com/motom001/basis-app/issues/348)
* **server:** trusted people on the emergency sheet ([#384](https://github.com/motom001/basis-app/issues/384)) ([5ba383c](https://github.com/motom001/basis-app/commit/5ba383c43ae8af988658f64417e2d4786e067524)), closes [#350](https://github.com/motom001/basis-app/issues/350)
* **ui:** icons in the side navigation of the Workbench and My account ([#417](https://github.com/motom001/basis-app/issues/417)) ([46f1663](https://github.com/motom001/basis-app/commit/46f1663055583176e1f4de3f7cca8e3ce84015f5)), closes [#415](https://github.com/motom001/basis-app/issues/415)
* **ui:** one log view for every log, with live ([#409](https://github.com/motom001/basis-app/issues/409)) ([71fe907](https://github.com/motom001/basis-app/commit/71fe9075cf5f141c91c8c575189228aeec68aec7)), closes [#406](https://github.com/motom001/basis-app/issues/406)
* **workbench:** admins see and revoke every API key ([#343](https://github.com/motom001/basis-app/issues/343)) ([754ae89](https://github.com/motom001/basis-app/commit/754ae8915ec6254077bb015e85f59251d852d9eb)), closes [#319](https://github.com/motom001/basis-app/issues/319)
* **workbench:** AI assistants appear as accounts under Users ([#352](https://github.com/motom001/basis-app/issues/352)) ([e5b6cb2](https://github.com/motom001/basis-app/commit/e5b6cb2c6083c7899acaee9ed10de7a3a437d299)), closes [#318](https://github.com/motom001/basis-app/issues/318)
* **workbench:** allowed ranges as a list with found networks to pick ([#405](https://github.com/motom001/basis-app/issues/405)) ([5960a61](https://github.com/motom001/basis-app/commit/5960a61701d9f383378194b7d2dd245d89994303))
* **workbench:** history per connection and rules of removed connections ([#354](https://github.com/motom001/basis-app/issues/354)) ([8ccaf15](https://github.com/motom001/basis-app/commit/8ccaf15ec9efb975000ed11df55517685ffd3206)), closes [#233](https://github.com/motom001/basis-app/issues/233)
* **workbench:** package list with three tabs, flows in the large dialog ([#421](https://github.com/motom001/basis-app/issues/421)) ([1bbe22e](https://github.com/motom001/basis-app/commit/1bbe22e5f34d865ba536273e5cc326c2b0e73aec)), closes [#416](https://github.com/motom001/basis-app/issues/416)
* **workbench:** rights overview without role columns, with a column per API key ([#373](https://github.com/motom001/basis-app/issues/373)) ([36ba5a5](https://github.com/motom001/basis-app/commit/36ba5a561ceed589d9c1d334044a999900f79d96)), closes [#321](https://github.com/motom001/basis-app/issues/321)
* **workbench:** the Connections tab looks the same for every package ([#410](https://github.com/motom001/basis-app/issues/410)) ([b0f147b](https://github.com/motom001/basis-app/commit/b0f147bddea94efea263aced2ae32f8d28c263f1)), closes [#408](https://github.com/motom001/basis-app/issues/408)
* **workbench:** the overview suggests packages that may fit ([#369](https://github.com/motom001/basis-app/issues/369)) ([81b2d72](https://github.com/motom001/basis-app/commit/81b2d723a74b95ba5fcf5375a7bd7d76a978799a)), closes [#311](https://github.com/motom001/basis-app/issues/311)


### Bug Fixes

* **workbench:** link the app's image page on the versions page ([#389](https://github.com/motom001/basis-app/issues/389)) ([833aa51](https://github.com/motom001/basis-app/commit/833aa512f8a1202ac95c8f1fca2432469e8307d2))
* **workbench:** name an app's own content kind by its text in the package preview ([#424](https://github.com/motom001/basis-app/issues/424)) ([138f684](https://github.com/motom001/basis-app/commit/138f684702f5308670cb1e8621d298bdec757616))
* **workbench:** the steps of a call say what the run is and what is counted ([#407](https://github.com/motom001/basis-app/issues/407)) ([e05a076](https://github.com/motom001/basis-app/commit/e05a07679c728ffe9e522010b12c91d39be6d73e))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @basis-app/ui bumped from ^0.7.0 to ^0.8.0
  * devDependencies
    * @basis-app/packages bumped from 0.12.0 to 0.13.0
  * peerDependencies
    * @basis-app/packages bumped from >=0.11.0 to >=0.13.0

## [0.8.0](https://github.com/motom001/basis-app/compare/workbench-v0.7.0...workbench-v0.8.0) (2026-12-14)


### Features

* **backup:** upload a downloaded backup back into the folder ([#214](https://github.com/motom001/basis-app/issues/214)) ([fbec090](https://github.com/motom001/basis-app/commit/fbec0909a46f5fad598d078b3d4f60d3d07392ae)), closes [#204](https://github.com/motom001/basis-app/issues/204)
* choose what the call log keeps ([#339](https://github.com/motom001/basis-app/issues/339)) ([951417d](https://github.com/motom001/basis-app/commit/951417d38b2ee6a5e4feb25af5183fcd87c20353)), closes [#338](https://github.com/motom001/basis-app/issues/338)
* copy backups off site, with the off-site section and the emergency-sheet key on the backup page ([#215](https://github.com/motom001/basis-app/issues/215)) ([23ab930](https://github.com/motom001/basis-app/commit/23ab93010f1723cd6cdb1e717554d9aa10c10673))
* downloading a backup needs a fresh sign-in ([#220](https://github.com/motom001/basis-app/issues/220)) ([422de66](https://github.com/motom001/basis-app/commit/422de6632cf3e3797af8cd154f348784a0c4b871))
* **packages:** a connection refused again and again switches itself off ([#328](https://github.com/motom001/basis-app/issues/328)) ([8827155](https://github.com/motom001/basis-app/commit/88271554a5d8461492b55c77b84982aab1bf9a2c))
* **packages:** check and trust the certificate of a service address ([#213](https://github.com/motom001/basis-app/issues/213)) ([efb077d](https://github.com/motom001/basis-app/commit/efb077d5ef84c2f559d3450698e7e787980a926c)), closes [#193](https://github.com/motom001/basis-app/issues/193)
* **packages:** history with usage and a test on a sample file ([#189](https://github.com/motom001/basis-app/issues/189)) ([5f6984d](https://github.com/motom001/basis-app/commit/5f6984dddfb99c901380ff1318f69fd1c5709b43)), closes [#177](https://github.com/motom001/basis-app/issues/177) [#178](https://github.com/motom001/basis-app/issues/178)
* **packages:** package settings from the manifest ([#194](https://github.com/motom001/basis-app/issues/194)) ([0570e42](https://github.com/motom001/basis-app/commit/0570e42df59146d0eb15cf4e369b59f94a2f1329)), closes [#176](https://github.com/motom001/basis-app/issues/176)
* **packages:** README and CHANGELOG in German ([#260](https://github.com/motom001/basis-app/issues/260)) ([967ac92](https://github.com/motom001/basis-app/commit/967ac92d0044aba658921bf02791ea8a54c6d665)), closes [#259](https://github.com/motom001/basis-app/issues/259)
* **packages:** show new versions after fetching the catalogue and update them ([#282](https://github.com/motom001/basis-app/issues/282)) ([7896240](https://github.com/motom001/basis-app/commit/7896240912f60ed4f08b94f574492d88d23012e9))
* **packages:** trust a certificate once for every address it names ([#278](https://github.com/motom001/basis-app/issues/278)) ([06feabe](https://github.com/motom001/basis-app/commit/06feabe9f7f7f54cc83d5a2cb1c3ea24a43b0461)), closes [#277](https://github.com/motom001/basis-app/issues/277)
* **packages:** warn in the preview when tours and tips miss an allowed language ([#159](https://github.com/motom001/basis-app/issues/159)) ([98fd575](https://github.com/motom001/basis-app/commit/98fd57521efe2761750df6e1b15ba3f209c0c6d5))
* read rules per system for connected apps ([#234](https://github.com/motom001/basis-app/issues/234)) ([d43c82e](https://github.com/motom001/basis-app/commit/d43c82e360948d3217723404751572dffb8463a1))
* REST API with OpenAPI from the tools, and the Workbench area Tools ([#308](https://github.com/motom001/basis-app/issues/308)) ([3b5e290](https://github.com/motom001/basis-app/commit/3b5e2908d40212402125dbf65cace7b361e03a04))
* **rights:** API keys are apps of the read rules ([#329](https://github.com/motom001/basis-app/issues/329)) ([2ad7fe3](https://github.com/motom001/basis-app/commit/2ad7fe31c9fd9dbb2abc4ec591e61e2d2f426925))
* **server:** accept new AI assistants only while pairing is open ([#304](https://github.com/motom001/basis-app/issues/304)) ([c230a01](https://github.com/motom001/basis-app/commit/c230a01525c47b495a4e26a9811334c08d1b8a47)), closes [#299](https://github.com/motom001/basis-app/issues/299)
* **server:** keep the web interface local while MCP stays reachable ([#306](https://github.com/motom001/basis-app/issues/306)) ([0c08d84](https://github.com/motom001/basis-app/commit/0c08d84fe25b851ce4c4aee1b13434f542160479)), closes [#301](https://github.com/motom001/basis-app/issues/301)
* **server:** read rules alone hide tools from apps, None of the matrix moves into them ([#303](https://github.com/motom001/basis-app/issues/303)) ([c677199](https://github.com/motom001/basis-app/commit/c6771991a60bf1fc9b17376aea39f5bbdd0d5375))
* **server:** tell connected AI assistants when the tool list changes ([#284](https://github.com/motom001/basis-app/issues/284)) ([e38a1b7](https://github.com/motom001/basis-app/commit/e38a1b76d1479b83fe38762f7011d958d9400a0a)), closes [#283](https://github.com/motom001/basis-app/issues/283)
* **showcase:** an app on basis-app in the browser and as an image, with a manual ([#168](https://github.com/motom001/basis-app/issues/168)) ([b221771](https://github.com/motom001/basis-app/commit/b221771b8df3f60bc9c8b11158bb3c214e1c8413))
* **showcase:** hidden areas, support link, plain sample values ([#171](https://github.com/motom001/basis-app/issues/171)) ([c9ce766](https://github.com/motom001/basis-app/commit/c9ce76655acac88011772eb1c2dbc2d224de253d)), closes [#170](https://github.com/motom001/basis-app/issues/170)
* start page, connection bar and new-version hint from Ablago ([#156](https://github.com/motom001/basis-app/issues/156)) ([99f6758](https://github.com/motom001/basis-app/commit/99f675836d6c8c91a010efeb5dfb0845073a3017))
* **ui:** show Markdown safely; package description and changes use it ([#252](https://github.com/motom001/basis-app/issues/252)) ([fcc6f05](https://github.com/motom001/basis-app/commit/fcc6f055f07944970c3ebcb76d15d7d2a0af80c7)), closes [#250](https://github.com/motom001/basis-app/issues/250)
* **workbench:** a "?" after each page title opens the manual in the interface's language ([#289](https://github.com/motom001/basis-app/issues/289)) ([e66ca90](https://github.com/motom001/basis-app/commit/e66ca90e1f72150e94bd4b0024e406a8695f65d0))
* **workbench:** a click on +R or −R in the overview turns it around ([#327](https://github.com/motom001/basis-app/issues/327)) ([b91dfb3](https://github.com/motom001/basis-app/commit/b91dfb3b13b0ca10fabe9b230c38942a19340efa)), closes [#320](https://github.com/motom001/basis-app/issues/320)
* **workbench:** a mark behind every connection: works, to do or failed ([#292](https://github.com/motom001/basis-app/issues/292)) ([2aac807](https://github.com/motom001/basis-app/commit/2aac8071acc954e1436fc5eb3a59fe074f92cffc))
* **workbench:** a new connection filled in from a finding ([#264](https://github.com/motom001/basis-app/issues/264)) ([1b7e9ba](https://github.com/motom001/basis-app/commit/1b7e9ba1e81756d74033fb3de13a21a6b95de330))
* **workbench:** AI assistants area to connect and disconnect them ([#281](https://github.com/motom001/basis-app/issues/281)) ([9ad73bc](https://github.com/motom001/basis-app/commit/9ad73bcc6012033d6c80cdb677aab6255af9b2a7)), closes [#280](https://github.com/motom001/basis-app/issues/280)
* **workbench:** AI assistants in three columns, each like a user ([#330](https://github.com/motom001/basis-app/issues/330)) ([cf99d8b](https://github.com/motom001/basis-app/commit/cf99d8be7a7df23f906320a237dec7b08e2a1bd3)), closes [#324](https://github.com/motom001/basis-app/issues/324)
* **workbench:** assistant at the bottom right with tips, manual and questions ([#188](https://github.com/motom001/basis-app/issues/188)) ([ae9cb9a](https://github.com/motom001/basis-app/commit/ae9cb9a6fffeba9793373391bbb92ab3ff78b352)), closes [#180](https://github.com/motom001/basis-app/issues/180)
* **workbench:** backup page ([#210](https://github.com/motom001/basis-app/issues/210)) ([991e6f2](https://github.com/motom001/basis-app/commit/991e6f2a3892dd927991ecf0c1eadd946a8ea932))
* **workbench:** basis-components writes the component list while the image is built ([#290](https://github.com/motom001/basis-app/issues/290)) ([5292a9a](https://github.com/motom001/basis-app/commit/5292a9a124a3d4cefaebfb7cebb045adca5f8a1a))
* **workbench:** block a tool or connection from a call ([#340](https://github.com/motom001/basis-app/issues/340)) ([4804e2c](https://github.com/motom001/basis-app/commit/4804e2c8de996f9813ec00d61dcb9469bb47e91a)), closes [#323](https://github.com/motom001/basis-app/issues/323)
* **workbench:** Calls, every tool call like the network panel of a browser ([#335](https://github.com/motom001/basis-app/issues/335)) ([d00953b](https://github.com/motom001/basis-app/commit/d00953b8438614cfd0ba76e28e8dd60efc2265e7)), closes [#322](https://github.com/motom001/basis-app/issues/322)
* **workbench:** check for a newer image on the app's channel ([#267](https://github.com/motom001/basis-app/issues/267)) ([9b1012a](https://github.com/motom001/basis-app/commit/9b1012a38756d7039370744570ce9c43b59399e8)), closes [#266](https://github.com/motom001/basis-app/issues/266)
* **workbench:** connection page folds like Users, with Help on top ([#333](https://github.com/motom001/basis-app/issues/333)) ([6f7cbca](https://github.com/motom001/basis-app/commit/6f7cbca0e399d0de5c13ac4f6f756cb04d5e3165))
* **workbench:** connections, one per device of a package ([#239](https://github.com/motom001/basis-app/issues/239)) ([d0819d6](https://github.com/motom001/basis-app/commit/d0819d67ef0a8a7b9181939ea7c40d0c9801318f))
* **workbench:** counts in the navigation for things to do and something new ([#291](https://github.com/motom001/basis-app/issues/291)) ([780a8fd](https://github.com/motom001/basis-app/commit/780a8fdc6908ef6cdebf9f940e3aa94889500281))
* **workbench:** empty the only connection, link where a key comes from, open it right away ([#326](https://github.com/motom001/basis-app/issues/326)) ([4a81d2a](https://github.com/motom001/basis-app/commit/4a81d2afb3aed2b566ee6263bf94cdad6134aba7))
* **workbench:** every connection under Connections, with search, chips and a connection test ([#279](https://github.com/motom001/basis-app/issues/279)) ([97dd136](https://github.com/motom001/basis-app/commit/97dd13658a9f94733a26b74b527dd26125727afb))
* **workbench:** every package page has the tabs Overview, Settings and History ([#182](https://github.com/motom001/basis-app/issues/182)) ([5263346](https://github.com/motom001/basis-app/commit/5263346d6ff71112d7f84e8fa4e9ae4de0a9c1c4)), closes [#175](https://github.com/motom001/basis-app/issues/175)
* **workbench:** export flipRead for other pages that change read rules ([#336](https://github.com/motom001/basis-app/issues/336)) ([b82bdf2](https://github.com/motom001/basis-app/commit/b82bdf2022d6bda932266593e4fa112e21c9c306))
* **workbench:** install preview speaks to a home user ([#263](https://github.com/motom001/basis-app/issues/263)) ([abdbfe6](https://github.com/motom001/basis-app/commit/abdbfe65b999cc3f454c046ffed1198d431e6f1d)), closes [#261](https://github.com/motom001/basis-app/issues/261)
* **workbench:** my account in three columns like Ablago ([#258](https://github.com/motom001/basis-app/issues/258)) ([43b1611](https://github.com/motom001/basis-app/commit/43b1611faf62683f582df271ff84ff7ef69a1dec)), closes [#256](https://github.com/motom001/basis-app/issues/256)
* **workbench:** My account with security and interfaces as two sections ([#162](https://github.com/motom001/basis-app/issues/162)) ([0b3deff](https://github.com/motom001/basis-app/commit/0b3deffa830c22b1829d139ad02fd352acf39b99))
* **workbench:** pages for packages: catalogue, preview, updates, upload and code ([#152](https://github.com/motom001/basis-app/issues/152)) ([1b7105d](https://github.com/motom001/basis-app/commit/1b7105d5c356aabcfca7de869823a9ce46be967a))
* **workbench:** rights matrix page ([#208](https://github.com/motom001/basis-app/issues/208)) ([b63036b](https://github.com/motom001/basis-app/commit/b63036b27c17dbd4938b8ca04465bbe40819be8d)), closes [#198](https://github.com/motom001/basis-app/issues/198)
* **workbench:** switch the second-factor requirement in the Workbench ([#305](https://github.com/motom001/basis-app/issues/305)) ([5c39acd](https://github.com/motom001/basis-app/commit/5c39acd81bdddd24d4277e8fa078b0c23086235d)), closes [#300](https://github.com/motom001/basis-app/issues/300)
* **workbench:** the user page leaves out the absence where the server has none ([#302](https://github.com/motom001/basis-app/issues/302)) ([51b5ee4](https://github.com/motom001/basis-app/commit/51b5ee4cab10318060bd0ba05e456b0ac58b021a))
* **workbench:** tours and tips from the app, packages and admins ([#157](https://github.com/motom001/basis-app/issues/157)) ([f87767b](https://github.com/motom001/basis-app/commit/f87767b7137dc5b5b0718150caf3984b91f7369a)), closes [#60](https://github.com/motom001/basis-app/issues/60) [#61](https://github.com/motom001/basis-app/issues/61)
* **workbench:** users and system accounts ([#185](https://github.com/motom001/basis-app/issues/185)) ([c12bff1](https://github.com/motom001/basis-app/commit/c12bff1b23a904348269f2586146d20dab8f9002)), closes [#174](https://github.com/motom001/basis-app/issues/174)


### Bug Fixes

* align the glossary with Ablago (KI-Assistent, Berechtigungsstufe, Ausprobieren) ([#276](https://github.com/motom001/basis-app/issues/276)) ([68420bb](https://github.com/motom001/basis-app/commit/68420bb5579d26ad906b93a68ddd3887c2165d6a))
* German screens say Benutzerkonto and zugelassener Assistent ([#274](https://github.com/motom001/basis-app/issues/274)) ([1b8d999](https://github.com/motom001/basis-app/commit/1b8d99914b2941edf89804341c5ee86a2b08da3e))
* German screens say Berechtigungen, Systemkonto and verbundener Assistent ([#265](https://github.com/motom001/basis-app/issues/265)) ([05a88ba](https://github.com/motom001/basis-app/commit/05a88ba6f4bc9f5d027e0fe45b6d193bf49bdb2e))
* **ui:** keep the save bar's buttons together when it wraps ([#241](https://github.com/motom001/basis-app/issues/241)) ([0a22c5d](https://github.com/motom001/basis-app/commit/0a22c5d250a4fbaa2062385726ab320799dc2bff))
* **workbench:** an uploaded file in no catalogue no longer shows as official ([#219](https://github.com/motom001/basis-app/issues/219)) ([5307477](https://github.com/motom001/basis-app/commit/53074775a7c67da9c4ca6ca43c1f5381154a3c51)), closes [#218](https://github.com/motom001/basis-app/issues/218)
* **workbench:** count new errors at once, list heads and search fields ([#173](https://github.com/motom001/basis-app/issues/173)) ([a2fef4c](https://github.com/motom001/basis-app/commit/a2fef4c672cefd6193eabdba69fe8e07890901a7)), closes [#172](https://github.com/motom001/basis-app/issues/172)
* **workbench:** flaky tests from form resets and effects racing the first render ([#144](https://github.com/motom001/basis-app/issues/144)) ([aaa6d02](https://github.com/motom001/basis-app/commit/aaa6d0243cdc01112452d45b8dc9fdca89d8af38))
* **workbench:** no passkey wording in sign-in protection without passkeys ([#307](https://github.com/motom001/basis-app/issues/307)) ([94245a3](https://github.com/motom001/basis-app/commit/94245a3e9f32772e8d01a3f98bcc250bae030af1))
* **workbench:** one notice with the reason when packages cannot be loaded ([#255](https://github.com/motom001/basis-app/issues/255)) ([3df5b27](https://github.com/motom001/basis-app/commit/3df5b277b3e27a49ed3ce839eaaf8d12612b7549)), closes [#254](https://github.com/motom001/basis-app/issues/254)
* **workbench:** pages no longer load again after every render ([#273](https://github.com/motom001/basis-app/issues/273)) ([79f6925](https://github.com/motom001/basis-app/commit/79f6925802ba8f9206494fe34829ce9aa775bb71))
* **workbench:** the note on unsaved settings names the tab Try out ([#287](https://github.com/motom001/basis-app/issues/287)) ([2fe99cc](https://github.com/motom001/basis-app/commit/2fe99ccf514e67e19b36ba5ae856c316c15c3eb9))
* **workbench:** user sections start folded, backup fields line up ([#242](https://github.com/motom001/basis-app/issues/242)) ([93d7919](https://github.com/motom001/basis-app/commit/93d79192ba32e19c4cf113b80bf088fab83667b5))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @basis-app/rules bumped from ^0.0.0 to ^1.0.0
    * @basis-app/ui bumped from ^0.6.0 to ^0.7.0
  * devDependencies
    * @basis-app/packages bumped from * to 0.12.0
  * peerDependencies
    * @basis-app/packages bumped from >=0.11.0 to >=0.12.0

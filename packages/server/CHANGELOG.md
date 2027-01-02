# Changelog

## [2.2.0](https://github.com/motom001/basis-app/compare/server-v2.1.2...server-v2.2.0) (2027-01-02)


### Features

* sign in again in a window, without losing what was entered ([#868](https://github.com/motom001/basis-app/issues/868)) ([f52b627](https://github.com/motom001/basis-app/commit/f52b6279f6e9602e5a0ac791ad7eef308f45802a)), refs [#866](https://github.com/motom001/basis-app/issues/866)


### Bug Fixes

* **server:** only the app shows its pages in a frame ([#869](https://github.com/motom001/basis-app/issues/869)) ([5db466d](https://github.com/motom001/basis-app/commit/5db466d4b9d218ebd58a741be68487c028f01122))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @basis-app/ui bumped from ^0.14.0 to ^0.15.0

## [2.1.2](https://github.com/motom001/basis-app/compare/server-v2.1.1...server-v2.1.2) (2027-01-02)


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @basis-app/ui bumped from ^0.13.0 to ^0.14.0

## [2.1.1](https://github.com/motom001/basis-app/compare/server-v2.1.0...server-v2.1.1) (2027-01-02)


### Bug Fixes

* **server:** the readable file beside a backup says person or schedule ([#834](https://github.com/motom001/basis-app/issues/834)) ([8b5c432](https://github.com/motom001/basis-app/commit/8b5c432a66b3d79ef1115a58d7924c02c1c6c4d3))

## [2.1.0](https://github.com/motom001/basis-app/compare/server-v2.0.1...server-v2.1.0) (2027-01-02)


### Features

* **server:** a restore can exchange the database of a running app ([#822](https://github.com/motom001/basis-app/issues/822)) ([6ed7b99](https://github.com/motom001/basis-app/commit/6ed7b99662e73ca3bfe1e4f31ff390068a8c5590)), refs [#818](https://github.com/motom001/basis-app/issues/818)
* **workbench:** test the tools of a connection on its page ([#812](https://github.com/motom001/basis-app/issues/812)) ([669606c](https://github.com/motom001/basis-app/commit/669606c660e283d9fda2bb73bc0611274dcbeb0e)), refs [#813](https://github.com/motom001/basis-app/issues/813)


### Bug Fixes

* **server:** take changes only from pages of the app ([#832](https://github.com/motom001/basis-app/issues/832)) ([6703108](https://github.com/motom001/basis-app/commit/67031088252b652eb6ea5fd459b3a7eb9be3c411))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @basis-app/ui bumped from ^0.12.1 to ^0.13.0

## [2.0.1](https://github.com/motom001/basis-app/compare/server-v2.0.0...server-v2.0.1) (2027-01-01)


### Bug Fixes

* notice when notifications fail and try again ([#793](https://github.com/motom001/basis-app/issues/793)) ([a5553d9](https://github.com/motom001/basis-app/commit/a5553d9a7c980fe9b9a940ca5877e49d773ca3e5)), refs [#792](https://github.com/motom001/basis-app/issues/792)


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @basis-app/ui bumped from ^0.12.0 to ^0.12.1

## [2.0.0](https://github.com/motom001/basis-app/compare/server-v1.4.0...server-v2.0.0) (2027-01-01)


### ⚠ BREAKING CHANGES

* WebAccess, webAccessGuard, webAccessRoutes, OUTSIDE_PATHS, WebAccessSetting, web-access.css and localOnly of approvalRoutes are gone. Where the setting was on, the web interface answers every address after the update; tell the admins first, so that they can close the way from outside in the reverse proxy or use a VPN.

### Features

* a new app starts with a setup assistant in the browser ([#669](https://github.com/motom001/basis-app/issues/669)) ([1b08a5a](https://github.com/motom001/basis-app/commit/1b08a5af8e6c9c3156287b9e7f4a63281559b878)), refs [#665](https://github.com/motom001/basis-app/issues/665)
* a picture beside the name and a search over the Workbench in every app ([#582](https://github.com/motom001/basis-app/issues/582)) ([e9a0bbf](https://github.com/motom001/basis-app/commit/e9a0bbf8e5770516376d690aa3f3c1997de9786b))
* allowing a package for an AI assistant can open its locked tools too ([#718](https://github.com/motom001/basis-app/issues/718)) ([1f4c0ea](https://github.com/motom001/basis-app/commit/1f4c0eaf037d037c6b8c44f1747227d403c6cfc5)), refs [#717](https://github.com/motom001/basis-app/issues/717)
* ask before reading, where the rights say so ([#593](https://github.com/motom001/basis-app/issues/593)) ([bfc9e93](https://github.com/motom001/basis-app/commit/bfc9e93960b8e3425d95f0639254caa92fd38538))
* every app with users brings the whole sign-in protection ([#731](https://github.com/motom001/basis-app/issues/731)) ([4fa1e84](https://github.com/motom001/basis-app/commit/4fa1e8455687e261472f48a36018c24912ffac47)), refs [#719](https://github.com/motom001/basis-app/issues/719) [#740](https://github.com/motom001/basis-app/issues/740)
* every Workbench brings the standard areas and maintenance mode ([#737](https://github.com/motom001/basis-app/issues/737)) ([cc95307](https://github.com/motom001/basis-app/commit/cc9530772991fbc7b742bb90915d06c27c051c74)), refs [#727](https://github.com/motom001/basis-app/issues/727) [#728](https://github.com/motom001/basis-app/issues/728)
* maintenance mode with Workbench page and notice bar ([#558](https://github.com/motom001/basis-app/issues/558)) ([4f3fb65](https://github.com/motom001/basis-app/commit/4f3fb659c96510b145915bc743a458acba43def2)), refs [#557](https://github.com/motom001/basis-app/issues/557)
* remove the setting for the local network ([#615](https://github.com/motom001/basis-app/issues/615)) ([24fb3e2](https://github.com/motom001/basis-app/commit/24fb3e21c1c0fcdd26da5b7a6b15f96f138f2454))
* saved versions of an entry, compared and restored ([#643](https://github.com/motom001/basis-app/issues/643)) ([0c313a6](https://github.com/motom001/basis-app/commit/0c313a601133ef5b6d729f3288f91834ddc1b467))
* **server:** an app takes its settings from Home Assistant ([#699](https://github.com/motom001/basis-app/issues/699)) ([696ef8f](https://github.com/motom001/basis-app/commit/696ef8fa2973e6857f781701df6dd858ee40b773)), refs [#608](https://github.com/motom001/basis-app/issues/608)
* **server:** hide secrets in every answer of every tool ([#594](https://github.com/motom001/basis-app/issues/594)) ([f157ebc](https://github.com/motom001/basis-app/commit/f157ebc1f6a0983737848e3c99d989b9e2d5f9aa))
* **server:** restore a backup without a second copy on disk ([#566](https://github.com/motom001/basis-app/issues/566)) ([cb5c581](https://github.com/motom001/basis-app/commit/cb5c5810a0b083834e4461e9430c1b06cd378b1a)), refs [#565](https://github.com/motom001/basis-app/issues/565)
* **server:** use the sign-in checks one by one ([#570](https://github.com/motom001/basis-app/issues/570)) ([04fcb83](https://github.com/motom001/basis-app/commit/04fcb83d05f6ff21a90f232f35629d1cd1cb0a68)), refs [#569](https://github.com/motom001/basis-app/issues/569)
* the app itself asks the person before an AI assistant changes something ([#562](https://github.com/motom001/basis-app/issues/562)) ([9157948](https://github.com/motom001/basis-app/commit/9157948709a3bc6ad743fe9b06a43045a5fca844)), refs [#561](https://github.com/motom001/basis-app/issues/561)
* the log tells the normal course, and admins choose how it is kept ([#735](https://github.com/motom001/basis-app/issues/735)) ([afba3a2](https://github.com/motom001/basis-app/commit/afba3a2b400ca3e2d1aacfff2819bef82f5a8a6e)), refs [#720](https://github.com/motom001/basis-app/issues/720) [#721](https://github.com/motom001/basis-app/issues/721)
* tidy the AI assistants area and say who is responsible ([#675](https://github.com/motom001/basis-app/issues/675)) ([5317322](https://github.com/motom001/basis-app/commit/53173227dd16ab15fc51c2c340774a3bd4a3cf37))


### Bug Fixes

* a failed call says why it failed and what to do ([#697](https://github.com/motom001/basis-app/issues/697)) ([3f6d1f6](https://github.com/motom001/basis-app/commit/3f6d1f62b905d6f53d18c50b461e29f4069e698d)), refs [#696](https://github.com/motom001/basis-app/issues/696)
* allow a right beside one that the person allows less of ([#560](https://github.com/motom001/basis-app/issues/560)) ([c616b86](https://github.com/motom001/basis-app/commit/c616b863d6057f7af80cf7c349d650b77f87a194)), refs [#559](https://github.com/motom001/basis-app/issues/559)
* allowing a package for an API key opens its locked tools too ([#715](https://github.com/motom001/basis-app/issues/715)) ([e0e8fd3](https://github.com/motom001/basis-app/commit/e0e8fd3681a5318ec1bc7160a5c88fae6f059f0b)), refs [#713](https://github.com/motom001/basis-app/issues/713)
* end a call when its preview refuses the change, before anybody is asked ([#743](https://github.com/motom001/basis-app/issues/743)) ([2b7bc68](https://github.com/motom001/basis-app/commit/2b7bc68122732612daa78ac6c77a5127e4827953))
* every package brings its licence text and the notices of others ([#687](https://github.com/motom001/basis-app/issues/687)) ([9f9f32e](https://github.com/motom001/basis-app/commit/9f9f32e5ac343f097693bff57db683a8e501d1f4))
* **server:** ask the person itself when an API key calls ([#630](https://github.com/motom001/basis-app/issues/630)) ([0dd9177](https://github.com/motom001/basis-app/commit/0dd91770720352cc09edd1b3a9730cf7fbc72e66)), refs [#629](https://github.com/motom001/basis-app/issues/629)
* **server:** count a call as failed when the tool says so ([#554](https://github.com/motom001/basis-app/issues/554)) ([7d39c45](https://github.com/motom001/basis-app/commit/7d39c45d8ecbd2749a09be5c62712f1288a3b059)), refs [#553](https://github.com/motom001/basis-app/issues/553)
* **server:** send large bodies at the pace of the client ([#596](https://github.com/motom001/basis-app/issues/596)) ([082e4de](https://github.com/motom001/basis-app/commit/082e4de5e81bdb110a9f56f71cb365219c41322c))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @basis-app/rules bumped from ^1.1.0 to ^1.1.1
  * devDependencies
    * @basis-app/ui bumped from ^0.11.0 to ^0.12.0

## [1.4.0](https://github.com/motom001/basis-app/compare/server-v1.3.0...server-v1.4.0) (2026-12-28)


### Features

* **postgres:** back up and restore a PostgreSQL database ([#516](https://github.com/motom001/basis-app/issues/516)) ([af23332](https://github.com/motom001/basis-app/commit/af233321188f834f749200e3e33c0b2b7ae475dd)), refs [#514](https://github.com/motom001/basis-app/issues/514)
* **server:** backup with own file names, as a ZIP and once across processes ([#513](https://github.com/motom001/basis-app/issues/513)) ([1a96d00](https://github.com/motom001/basis-app/commit/1a96d0058d40d7d338fe134452c19206f11727a7)), refs [#512](https://github.com/motom001/basis-app/issues/512)
* **server:** let an app word the messages of its setup file ([#527](https://github.com/motom001/basis-app/issues/527)) ([ab900e1](https://github.com/motom001/basis-app/commit/ab900e17acfcb64e5c0532ea1831cac2a71a6e2f)), refs [#526](https://github.com/motom001/basis-app/issues/526)
* **server:** off-site copies made by packages ([#517](https://github.com/motom001/basis-app/issues/517)) ([9914b8b](https://github.com/motom001/basis-app/commit/9914b8b90b85cad2df187bb504d51f7c208e99c3)), refs [#515](https://github.com/motom001/basis-app/issues/515)
* **server:** set up an app from home without a code, or from a file ([#523](https://github.com/motom001/basis-app/issues/523)) ([806578f](https://github.com/motom001/basis-app/commit/806578fb0b5e1641c9ee8f92daf6718404f9716b)), refs [#522](https://github.com/motom001/basis-app/issues/522)


### Bug Fixes

* **server:** clear final when an off-site copy is tried again ([#521](https://github.com/motom001/basis-app/issues/521)) ([cf75cde](https://github.com/motom001/basis-app/commit/cf75cdea4baaced30ea53a2f62a8b7334d27aef3))
* **server:** keep a backup done when an old one cannot be deleted ([#537](https://github.com/motom001/basis-app/issues/537)) ([997d5f0](https://github.com/motom001/basis-app/commit/997d5f0c0666dfc970ce6a4363bb9b0e7a90794c))
* **server:** load SQLite only for a backup that needs it ([#519](https://github.com/motom001/basis-app/issues/519)) ([d355f0c](https://github.com/motom001/basis-app/commit/d355f0c7ef46dbfedb2893d6f012d4abbb263c0a))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @basis-app/ui bumped from ^0.10.0 to ^0.11.0

## [1.3.0](https://github.com/motom001/basis-app/compare/server-v1.2.0...server-v1.3.0) (2026-12-26)


### Features

* an update shows what it changes about the rights of a tool ([#486](https://github.com/motom001/basis-app/issues/486)) ([98a8113](https://github.com/motom001/basis-app/commit/98a8113739c88c40d5d9ce23d42063b242316f3b)), refs [#485](https://github.com/motom001/basis-app/issues/485)
* **ci:** find dead code and unused packages with knip ([#456](https://github.com/motom001/basis-app/issues/456)) ([48fc718](https://github.com/motom001/basis-app/commit/48fc7189dcb65964b1b3184e887c1c9588afe15f)), refs [#365](https://github.com/motom001/basis-app/issues/365)
* **create:** placeholder logo from an app's name and one colour ([#455](https://github.com/motom001/basis-app/issues/455)) ([b337b5b](https://github.com/motom001/basis-app/commit/b337b5b4d5d538e55f2e9fee20c479b7f5eb9bce)), refs [#356](https://github.com/motom001/basis-app/issues/356)
* **create:** start a new app with one command ([#458](https://github.com/motom001/basis-app/issues/458)) ([f8026ef](https://github.com/motom001/basis-app/commit/f8026efff056d6bad6011b104cb95e3194ad7bb1)), refs [#355](https://github.com/motom001/basis-app/issues/355) [#357](https://github.com/motom001/basis-app/issues/357)
* packages say what each action of a tool needs ([#484](https://github.com/motom001/basis-app/issues/484)) ([a556bc4](https://github.com/motom001/basis-app/commit/a556bc4d9c2d4732ecf2faac89677da3530c4073))
* **server:** one table of rights with create, read, update, delete and execute ([#482](https://github.com/motom001/basis-app/issues/482)) ([2138892](https://github.com/motom001/basis-app/commit/21388928587e3f6c21d4f25637577d2583dbf4ca))


### Bug Fixes

* **server:** keep field names readable in the request log ([#487](https://github.com/motom001/basis-app/issues/487)) ([83c7a4a](https://github.com/motom001/basis-app/commit/83c7a4a84531f1d199b2c9efae3b1b29084c49ef))


### Dependencies

* The following workspace dependencies were updated
  * devDependencies
    * @basis-app/ui bumped from ^0.9.0 to ^0.10.0

## [1.2.0](https://github.com/motom001/basis-app/compare/server-v1.1.0...server-v1.2.0) (2026-12-22)


### Features

* **server:** name the protocol and session of each MCP call in the log ([#430](https://github.com/motom001/basis-app/issues/430)) ([90a0719](https://github.com/motom001/basis-app/commit/90a0719ed92cba97f2c9c611c449b0f02d680e4d)), closes [#429](https://github.com/motom001/basis-app/issues/429)


### Bug Fixes

* close the code scanning alerts of the images and the server ([#427](https://github.com/motom001/basis-app/issues/427)) ([b13fd70](https://github.com/motom001/basis-app/commit/b13fd7072a0d16e4328ebe6cd2b8023a751f87bd))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @basis-app/rules bumped from ^1.0.0 to ^1.1.0
    * @basis-app/ui bumped from ^0.8.0 to ^0.9.0

## [1.1.0](https://github.com/motom001/basis-app/compare/server-v1.0.0...server-v1.1.0) (2026-12-19)


### Features

* **packages:** keep the raw requests of a package to its device in the call log ([#412](https://github.com/motom001/basis-app/issues/412)) ([a6606c1](https://github.com/motom001/basis-app/commit/a6606c1399913c6743e6e503817cd7d953cd941b)), closes [#411](https://github.com/motom001/basis-app/issues/411)
* **packages:** tools locked for AI assistants until allowed ([#374](https://github.com/motom001/basis-app/issues/374)) ([4f5009a](https://github.com/motom001/basis-app/commit/4f5009af86471d5f677a64e3fa0ca5af06a9337f)), closes [#344](https://github.com/motom001/basis-app/issues/344)
* **server,workbench:** sign in as another person, visibly and logged ([#382](https://github.com/motom001/basis-app/issues/382)) ([3286a0c](https://github.com/motom001/basis-app/commit/3286a0ccbe424411aba706ee79290b1d9b608995)), closes [#347](https://github.com/motom001/basis-app/issues/347)
* **server:** API keys with an extra right the app defines ([#381](https://github.com/motom001/basis-app/issues/381)) ([879fca0](https://github.com/motom001/basis-app/commit/879fca09734db34b3563e460a4c035287479ce78)), closes [#349](https://github.com/motom001/basis-app/issues/349)
* **server:** start problems on the page instead of a stopped container ([#390](https://github.com/motom001/basis-app/issues/390)) ([6dd7ab3](https://github.com/motom001/basis-app/commit/6dd7ab362f5b0c1a0624c0f756cb9f796a8c8118)), closes [#388](https://github.com/motom001/basis-app/issues/388)
* **server:** switch the password off for one person, and a password hint ([#380](https://github.com/motom001/basis-app/issues/380)) ([2acd102](https://github.com/motom001/basis-app/commit/2acd102e5b6e98c8eee829cfc8a9ff0a2787ce69)), closes [#348](https://github.com/motom001/basis-app/issues/348)
* **server:** take over accounts and sign-in data from an app's own store ([#378](https://github.com/motom001/basis-app/issues/378)) ([56f41a5](https://github.com/motom001/basis-app/commit/56f41a59db23301c2cc271455dabfdc4689d4f54)), closes [#346](https://github.com/motom001/basis-app/issues/346)
* **server:** the RESCUE file takes the keyword of the app's earlier version ([#383](https://github.com/motom001/basis-app/issues/383)) ([4ebb69e](https://github.com/motom001/basis-app/commit/4ebb69e0717e161ad8e65e598b48be6cb9eada35)), closes [#351](https://github.com/motom001/basis-app/issues/351)
* **server:** trusted people on the emergency sheet ([#384](https://github.com/motom001/basis-app/issues/384)) ([5ba383c](https://github.com/motom001/basis-app/commit/5ba383c43ae8af988658f64417e2d4786e067524)), closes [#350](https://github.com/motom001/basis-app/issues/350)
* **workbench:** admins see and revoke every API key ([#343](https://github.com/motom001/basis-app/issues/343)) ([754ae89](https://github.com/motom001/basis-app/commit/754ae8915ec6254077bb015e85f59251d852d9eb)), closes [#319](https://github.com/motom001/basis-app/issues/319)
* **workbench:** rights overview without role columns, with a column per API key ([#373](https://github.com/motom001/basis-app/issues/373)) ([36ba5a5](https://github.com/motom001/basis-app/commit/36ba5a561ceed589d9c1d334044a999900f79d96)), closes [#321](https://github.com/motom001/basis-app/issues/321)


### Bug Fixes

* **packages:** a connection test is red when the tool says it failed, and a setting's help is shown whole ([#401](https://github.com/motom001/basis-app/issues/401)) ([33ebd79](https://github.com/motom001/basis-app/commit/33ebd79866a3556e199efa19589dfa22861092b6))
* **server:** check e-mail and IP addresses without slow regular expressions ([#394](https://github.com/motom001/basis-app/issues/394)) ([e86b035](https://github.com/motom001/basis-app/commit/e86b0352e1fa02d74f3a0cf7c1398f5d082781e0))
* **server:** the structured answer of a tool carries its text ([#404](https://github.com/motom001/basis-app/issues/404)) ([835eac7](https://github.com/motom001/basis-app/commit/835eac709e767ad2c355275dc9c254dfbc6b75b8))


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @basis-app/ui bumped from ^0.7.0 to ^0.8.0

## 1.0.0 (2026-12-14)


### Features

* **backup:** upload a downloaded backup back into the folder ([#214](https://github.com/motom001/basis-app/issues/214)) ([fbec090](https://github.com/motom001/basis-app/commit/fbec0909a46f5fad598d078b3d4f60d3d07392ae)), closes [#204](https://github.com/motom001/basis-app/issues/204)
* choose what the call log keeps ([#339](https://github.com/motom001/basis-app/issues/339)) ([951417d](https://github.com/motom001/basis-app/commit/951417d38b2ee6a5e4feb25af5183fcd87c20353)), closes [#338](https://github.com/motom001/basis-app/issues/338)
* copy backups off site, with the off-site section and the emergency-sheet key on the backup page ([#215](https://github.com/motom001/basis-app/issues/215)) ([23ab930](https://github.com/motom001/basis-app/commit/23ab93010f1723cd6cdb1e717554d9aa10c10673))
* downloading a backup needs a fresh sign-in ([#220](https://github.com/motom001/basis-app/issues/220)) ([422de66](https://github.com/motom001/basis-app/commit/422de6632cf3e3797af8cd154f348784a0c4b871))
* read rules per system for connected apps ([#234](https://github.com/motom001/basis-app/issues/234)) ([d43c82e](https://github.com/motom001/basis-app/commit/d43c82e360948d3217723404751572dffb8463a1))
* REST API with OpenAPI from the tools, and the Workbench area Tools ([#308](https://github.com/motom001/basis-app/issues/308)) ([3b5e290](https://github.com/motom001/basis-app/commit/3b5e2908d40212402125dbf65cace7b361e03a04))
* **rights:** API keys are apps of the read rules ([#329](https://github.com/motom001/basis-app/issues/329)) ([2ad7fe3](https://github.com/motom001/basis-app/commit/2ad7fe31c9fd9dbb2abc4ec591e61e2d2f426925))
* **server:** a tool may ask whether its caller may use another tool ([#337](https://github.com/motom001/basis-app/issues/337)) ([3b189fa](https://github.com/motom001/basis-app/commit/3b189fada85a7e369271c034b392a8713ff4005b))
* **server:** accept new AI assistants only while pairing is open ([#304](https://github.com/motom001/basis-app/issues/304)) ([c230a01](https://github.com/motom001/basis-app/commit/c230a01525c47b495a4e26a9811334c08d1b8a47)), closes [#299](https://github.com/motom001/basis-app/issues/299)
* **server:** account and log routes with log retention ([#158](https://github.com/motom001/basis-app/issues/158)) ([22218cd](https://github.com/motom001/basis-app/commit/22218cd0cafaf5f058199f731a57f80ab592ceda))
* **server:** account pages, second factor setup, admin accounts and brand colours ([#161](https://github.com/motom001/basis-app/issues/161)) ([e7b5c38](https://github.com/motom001/basis-app/commit/e7b5c3869e4fb45aac44bba6cb595cb9543a4a54))
* **server:** account status, admin rights per area, absence and per-device sign-out ([#179](https://github.com/motom001/basis-app/issues/179)) ([1df1893](https://github.com/motom001/basis-app/commit/1df189385803028d94db143f7053fc173ada4161))
* **server:** admin mode, admin rights only when switched on ([#141](https://github.com/motom001/basis-app/issues/141)) ([3edd1cd](https://github.com/motom001/basis-app/commit/3edd1cdeaac2987ef75cb725ddb3343e276a85d3))
* **server:** an app's mark on the server's pages ([#272](https://github.com/motom001/basis-app/issues/272)) ([e8abcff](https://github.com/motom001/basis-app/commit/e8abcff62129222785136f56f9d2c29db0b678af))
* **server:** API keys for programs ([#142](https://github.com/motom001/basis-app/issues/142)) ([5f807fd](https://github.com/motom001/basis-app/commit/5f807fd1dacb737b34b9f7afd09922a1c836f6cb))
* **server:** fresh sign-in and password links for provider-only accounts ([#150](https://github.com/motom001/basis-app/issues/150)) ([2aa4bff](https://github.com/motom001/basis-app/commit/2aa4bfff957bcd3420fb827ee2efad2eb6ca16fd))
* **server:** invitations and password links ([#140](https://github.com/motom001/basis-app/issues/140)) ([c0484fc](https://github.com/motom001/basis-app/commit/c0484fc0b0f4289c0108685f94d673ebfaf09bcb)), closes [#41](https://github.com/motom001/basis-app/issues/41)
* **server:** keep the web interface local while MCP stays reachable ([#306](https://github.com/motom001/basis-app/issues/306)) ([0c08d84](https://github.com/motom001/basis-app/commit/0c08d84fe25b851ce4c4aee1b13434f542160479)), closes [#301](https://github.com/motom001/basis-app/issues/301)
* **server:** log preview, result and app of write tools ([#295](https://github.com/motom001/basis-app/issues/295)) ([5cad382](https://github.com/motom001/basis-app/commit/5cad382f3c88857ad8c11a93f3c49a39363bca44)), closes [#293](https://github.com/motom001/basis-app/issues/293)
* **server:** provider sign-in on the sign-in pages, and single sign-on tested end to end ([#149](https://github.com/motom001/basis-app/issues/149)) ([8c627cd](https://github.com/motom001/basis-app/commit/8c627cdac79a8eae597e4c13ecf013c518a5aab4))
* **server:** read rules alone hide tools from apps, None of the matrix moves into them ([#303](https://github.com/motom001/basis-app/issues/303)) ([c677199](https://github.com/motom001/basis-app/commit/c6771991a60bf1fc9b17376aea39f5bbdd0d5375))
* **server:** restore with the key from the emergency sheet ([#212](https://github.com/motom001/basis-app/issues/212)) ([b29f835](https://github.com/motom001/basis-app/commit/b29f8359b20c22edb089542c4dc532755942d688))
* **server:** rights per connected app and per group of tools ([#205](https://github.com/motom001/basis-app/issues/205)) ([5f6eb7b](https://github.com/motom001/basis-app/commit/5f6eb7baee7b2c679a143fbab7f80d0c26efa214))
* **server:** rights, read rules and log per package instance ([#237](https://github.com/motom001/basis-app/issues/237)) ([83c8f1d](https://github.com/motom001/basis-app/commit/83c8f1d8cd32f615a97748335365ec09f103c6d5))
* **server:** serve MCP tools with rights, preview and audit log ([#196](https://github.com/motom001/basis-app/issues/196)) ([89ea41a](https://github.com/motom001/basis-app/commit/89ea41af2e2fd72cd3797668a97893b67916e802)), closes [#191](https://github.com/motom001/basis-app/issues/191)
* **server:** serve MCP with the 2.x SDK ([#222](https://github.com/motom001/basis-app/issues/222)) ([e254068](https://github.com/motom001/basis-app/commit/e2540687de60f4fafcbea0e2efe56eb53ff3ab0f))
* **server:** serve the server pages under a path prefix ([#203](https://github.com/motom001/basis-app/issues/203)) ([f702020](https://github.com/motom001/basis-app/commit/f7020200028ffd201f5806fa3fa1d06b726a218d)), closes [#160](https://github.com/motom001/basis-app/issues/160)
* **server:** service accounts for packages and programs ([#145](https://github.com/motom001/basis-app/issues/145)) ([311eeb2](https://github.com/motom001/basis-app/commit/311eeb215e8820bbd6a1d955fee614094fa2c3a9))
* **server:** setup code of the first start instead of a setup link ([#253](https://github.com/motom001/basis-app/issues/253)) ([7025df3](https://github.com/motom001/basis-app/commit/7025df342ce9cb0497612c036c7e9d0179f80b70)), closes [#251](https://github.com/motom001/basis-app/issues/251)
* **server:** sign in once for several apps, one app as identity provider ([#146](https://github.com/motom001/basis-app/issues/146)) ([41e43e2](https://github.com/motom001/basis-app/commit/41e43e296c8e1aaa8bbd70de6309f21006d7ffc1))
* **server:** sign in through an OpenID Connect provider ([#134](https://github.com/motom001/basis-app/issues/134)) ([79160f3](https://github.com/motom001/basis-app/commit/79160f33a5123b73e0fb2b6bd580dd4d09841c79))
* **server:** sign in with a passkey ([#143](https://github.com/motom001/basis-app/issues/143)) ([e9ada55](https://github.com/motom001/basis-app/commit/e9ada55b4f4f875742739796f0c3c70d3abb2e12))
* **server:** start containers as the owner of their data folder ([#240](https://github.com/motom001/basis-app/issues/240)) ([e0cfbeb](https://github.com/motom001/basis-app/commit/e0cfbeb6fabbc5fa01e4a2d5af373c0bddfa0eb5)), closes [#238](https://github.com/motom001/basis-app/issues/238)
* **server:** tell connected AI assistants when the tool list changes ([#284](https://github.com/motom001/basis-app/issues/284)) ([e38a1b7](https://github.com/motom001/basis-app/commit/e38a1b76d1479b83fe38762f7011d958d9400a0a)), closes [#283](https://github.com/motom001/basis-app/issues/283)
* sign-in page variants and the way back to it when signed out ([#187](https://github.com/motom001/basis-app/issues/187)) ([fae0200](https://github.com/motom001/basis-app/commit/fae0200d6803d03ea940659e7770759270cbaaca))
* start page, connection bar and new-version hint from Ablago ([#156](https://github.com/motom001/basis-app/issues/156)) ([99f6758](https://github.com/motom001/basis-app/commit/99f675836d6c8c91a010efeb5dfb0845073a3017))
* **workbench:** AI assistants area to connect and disconnect them ([#281](https://github.com/motom001/basis-app/issues/281)) ([9ad73bc](https://github.com/motom001/basis-app/commit/9ad73bcc6012033d6c80cdb677aab6255af9b2a7)), closes [#280](https://github.com/motom001/basis-app/issues/280)
* **workbench:** Calls, every tool call like the network panel of a browser ([#335](https://github.com/motom001/basis-app/issues/335)) ([d00953b](https://github.com/motom001/basis-app/commit/d00953b8438614cfd0ba76e28e8dd60efc2265e7)), closes [#322](https://github.com/motom001/basis-app/issues/322)
* **workbench:** counts in the navigation for things to do and something new ([#291](https://github.com/motom001/basis-app/issues/291)) ([780a8fd](https://github.com/motom001/basis-app/commit/780a8fdc6908ef6cdebf9f940e3aa94889500281))
* **workbench:** rights matrix page ([#208](https://github.com/motom001/basis-app/issues/208)) ([b63036b](https://github.com/motom001/basis-app/commit/b63036b27c17dbd4938b8ca04465bbe40819be8d)), closes [#198](https://github.com/motom001/basis-app/issues/198)
* **workbench:** switch the second-factor requirement in the Workbench ([#305](https://github.com/motom001/basis-app/issues/305)) ([5c39acd](https://github.com/motom001/basis-app/commit/5c39acd81bdddd24d4277e8fa078b0c23086235d)), closes [#300](https://github.com/motom001/basis-app/issues/300)


### Bug Fixes

* align the glossary with Ablago (KI-Assistent, Berechtigungsstufe, Ausprobieren) ([#276](https://github.com/motom001/basis-app/issues/276)) ([68420bb](https://github.com/motom001/basis-app/commit/68420bb5579d26ad906b93a68ddd3887c2165d6a))
* German screens say Benutzerkonto and zugelassener Assistent ([#274](https://github.com/motom001/basis-app/issues/274)) ([1b8d999](https://github.com/motom001/basis-app/commit/1b8d99914b2941edf89804341c5ee86a2b08da3e))
* German screens say Berechtigungen, Systemkonto and verbundener Assistent ([#265](https://github.com/motom001/basis-app/issues/265)) ([05a88ba](https://github.com/motom001/basis-app/commit/05a88ba6f4bc9f5d027e0fe45b6d193bf49bdb2e))
* **server:** approve an AI assistant once and list it once ([#286](https://github.com/motom001/basis-app/issues/286)) ([17ca9a6](https://github.com/motom001/basis-app/commit/17ca9a6bd4b08a08c4b708ef85bf3ece1e6481f7)), closes [#285](https://github.com/motom001/basis-app/issues/285)
* **server:** pages use the defined colour tokens; pageAssets serves their styles ([#244](https://github.com/motom001/basis-app/issues/244)) ([6ac76e2](https://github.com/motom001/basis-app/commit/6ac76e24bf947e22cb991c745999a3dc801e797a)), closes [#243](https://github.com/motom001/basis-app/issues/243)
* **server:** remove a setting when it is set to undefined or null ([#248](https://github.com/motom001/basis-app/issues/248)) ([d46fd16](https://github.com/motom001/basis-app/commit/d46fd16c9b074b943a9f08da71570d2a7375a309)), closes [#247](https://github.com/motom001/basis-app/issues/247)


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @basis-app/rules bumped from ^0.0.0 to ^1.0.0
    * @basis-app/ui bumped from ^0.6.0 to ^0.7.0

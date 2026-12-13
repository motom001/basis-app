# Glossary

**English** · [Deutsch](glossary.de.md)

The words the family uses, one per thing, with what they mean, how plain they are and who meets them. Screens, manuals, help texts, issues and release notes use exactly these words.

This page is written from [`glossary.yml`](glossary.yml) by `node scripts/glossary.mjs`; change the file, not the page. A new word comes with the pull request that brings it to a screen. An app keeps its own glossary for its own words (Ablago: `docs/glossar.yml`); where it says something different, the app wins for that app.

**Plain** rates how well Sam and Lea ([personas](personas.md)) understand the word without help: _everyday_ at once, _explain_ with one line on the screen, _technical_ only with an explanation or only for developers.

Updated: 2026-12-13

## Basics

| Word | Meaning | Plain | Meets | Not | Code |
| --- | --- | --- | --- | --- | --- |
| <a id="word-area"></a>**Area** (Bereich) | One entry in the navigation of the Workbench, such as Packages or Backup. Each area fills the middle and right columns. → [Workbench](#word-workbench) | everyday | Sam, Dana |  | `WorkbenchArea`, `workbench.area.<id>` |
| <a id="word-history"></a>**History** (Verlauf) | What happened with one thing, newest first, such as the calls and changes of a package. The Workbench-wide record is the log. → [Log](#word-log) | everyday | Sam, Dana |  | `history` |
| <a id="word-log"></a>**Log** (Protokoll) | The record of who did what and when across the whole app, people, connected apps and packages alike. Nothing in it can be changed. → [History](#word-history) | everyday | Sam, Dana, Mo | Audit trail (on screens) | `Log`, `AuditLog` |
| <a id="word-settings"></a>**Settings** (Einstellungen) | The values of a form that change how something behaves, such as the address and password of a connection, or the region of the app. Settings always belong to something; say whose ("settings of the connection Garage"). → [Connection](#word-connection), [Secret](#word-secret) | everyday | Sam, Lea, Dana | Configuration, Config (on screens) | `code.settings`, `settings` |
| <a id="word-workbench"></a>**Workbench** (Werkbank) | The place for running the app, open to admins. Packages, connections, accounts, rights, backup and the log are looked after here. → [Area](#word-area) | explain | Sam, Dana, Mo | Admin panel, Settings (for the whole Workbench) | `@basis-app/workbench` |

## Packages and connections

| Word | Meaning | Plain | Meets | Not | Code |
| --- | --- | --- | --- | --- | --- |
| <a id="word-catalogue"></a>**Catalogue** (Katalog) | The list of packages the app can install, read from a registry over HTTPS. The official catalogue comes first; an admin can add further sources. Also known as: registry, app store. → [Package](#word-package), [Publisher](#word-publisher) | everyday | Sam, Dana, Mo | Store, Marketplace | `catalogue`, `registry.yaml` |
| <a id="word-clear-match"></a>**Clear match** (Eindeutig erkannt) | A find that surely fits a package, such as a Docker container with a known image. Says how sure the match is, nothing about safety; whether the package is installed stands beside it. Only in CustosHome. → [Found](#word-found), [Hint only](#word-hint-only) | everyday | Sam | Safe, Sure, Certain (for a match) | `confidence` |
| <a id="word-connection"></a>**Connection** (Verbindung) | One device or service a package talks to, with its own name, address and access, such as the wallbox "Garage". Every installed package has at least one; a package that allows several shows "+ Connection". Also known as: instance, device, endpoint. → [Package](#word-package), [Settings](#word-settings), [Secret](#word-secret), [Test](#word-test) | everyday | Sam, Assistant, Dana | Instance (on screens), System, Account (for a device) | `instance`, `PackageInstance`, `code.instances`, `<package>.@<instance>.<tool>` |
| <a id="word-found"></a>**Found** (Gefunden) | Devices and services the app has found in the home network, each with the package that fits. Finding only reads; installing and entering access stay with you. Also known as: discovery, network scan. Only in CustosHome. → [Package](#word-package), [Connection](#word-connection), [Clear match](#word-clear-match), [Hint only](#word-hint-only) | everyday | Sam | Scan results, Discovered (as a heading) | `discovery`, `found` |
| <a id="word-hint-only"></a>**Hint only** (Nur Hinweis) | A find that may fit a package, judged only by a port or by the maker of a network card. Worth a look before installing. Only in CustosHome. → [Found](#word-found), [Clear match](#word-clear-match) | everyday | Sam | Unsafe, Uncertain, Maybe | `confidence` |
| <a id="word-package"></a>**Package** (Paket) | What you install from the catalogue to teach the app something new, such as Docker, Philips Hue or a wallbox. It knows how to find and talk to one kind of device or service; the connections say which ones. Installed once, however many devices you have. Also known as: integration, plugin, add-on, app. → [Connection](#word-connection), [Catalogue](#word-catalogue), [Tool](#word-tool) | explain | Sam, Assistant, Dana, Mo | System, Integration, Plugin, Add-on, Extension | `InstalledPackage`, `@basis-app/packages` |
| <a id="word-publisher"></a>**Publisher** (Herausgeber) | Who made a package, as the package itself says. Not checked unless the catalogue vouches for it. → [Catalogue](#word-catalogue) | everyday | Sam, Dana |  | `publisher` |
| <a id="word-secret"></a>**Secret** (Geheimnis) | A password, token or key in the settings of a connection. It is sealed when saved, never shown again and never reaches the assistant or the log; leaving the field empty keeps the stored one. Also known as: password, token, API key, credentials. → [Settings](#word-settings), [Connection](#word-connection) | explain | Sam, Dana | Credential (on screens) | `secret`, `type: secret` |
| <a id="word-test"></a>**Test** (Testen) | A button on a package or connection that tries the settings in the form, before they are saved, and says what came back. A test only reads. → [Connection](#word-connection), [Settings](#word-settings) | everyday | Sam, Dana | Dry run, Trial run (for this) | `code.test` |

## Assistant and rights

| Word | Meaning | Plain | Meets | Not | Code |
| --- | --- | --- | --- | --- | --- |
| <a id="word-assistant"></a>**Assistant** (Assistent) | An AI such as Claude that works with the app on someone's behalf, through a connected app. → [Connected app](#word-connected-app), [Tool](#word-tool) | everyday | Sam, Lea, Assistant |  |  |
| <a id="word-connected-app"></a>**Connected app** (Zugelassener Assistent) | A program a person has allowed to act for them, such as Claude via MCP. It gets at most what the person may do and what they agreed to when connecting. Also known as: connector, integration. → [Assistant](#word-assistant), [Rights](#word-rights), [Connection](#word-connection) | everyday | Sam, Lea, Assistant, Dana | Client, OAuth client (on screens), Connection (this is not a package connection) | `OAuth client`, `connection (rights column)` |
| <a id="word-level"></a>**Level** (Stufe) | How far a right goes, from None over Read and Write after confirmation to Write. → [Rights](#word-rights) | explain | Sam, Dana |  | `level` |
| <a id="word-read-rule"></a>**Read rule** (Leseregel) | A rule that decides which connected app may read which package at all, before any level is looked at. → [Rule](#word-rule), [Rights](#word-rights) | explain | Sam, Dana |  | `read rules` |
| <a id="word-rights"></a>**Rights** (Berechtigungen) | Who may do what with which package, per connected app, role and person. Rows are packages with their groups and tools; a level set on a package holds for everything below it. Also known as: permissions, access. → [Level](#word-level), [Rule](#word-rule), [Tool](#word-tool) | everyday | Sam, Dana | Permissions (as the area name), Access control | `Rights`, `authorize` |
| <a id="word-rule"></a>**Rule** (Regel) | A sentence of conditions that narrows or widens rights, such as "an app may read the camera only at night". Rules belong to a package and can name one of its connections. → [Rights](#word-rights), [Read rule](#word-read-rule) | everyday | Sam, Dana |  | `@basis-app/rules`, `Rule` |
| <a id="word-tool"></a>**Tool** (Werkzeug) | One thing the assistant can ask the app to do, such as "list containers". Tools come with packages; their names are package.tool. → [Package](#word-package), [Rights](#word-rights), [Level](#word-level) | explain | Sam, Assistant, Dana | Function, Command, Action (for a tool) | `code.tools`, `<package>.<tool>` |

## Accounts

| Word | Meaning | Plain | Meets | Not | Code |
| --- | --- | --- | --- | --- | --- |
| <a id="word-account"></a>**Account** (Benutzerkonto) | What a person signs in with: name, password or passkey, second factor and role. → [Service account](#word-service-account) | everyday | Sam, Lea, Dana | Profile, Login (for the account) | `Accounts`, `account` |
| <a id="word-service-account"></a>**Service account** (Systemkonto) | The account a package with code or a connected program works under. Nobody can sign in with it; it is there so the log shows who acted. Listed in the folded group "System accounts". → [Account](#word-account), [Package](#word-package), [Log](#word-log) | explain | Sam, Dana | Technical user, Bot account | `ServiceAccounts` |

## Operations

| Word | Meaning | Plain | Meets | Not | Code |
| --- | --- | --- | --- | --- | --- |
| <a id="word-backup"></a>**Backup** (Sicherung) | A copy of all data of the app, encrypted, to restore from. "Backup off-site" sends it to a second place. → [Recycle bin](#word-recycle-bin) | everyday | Sam, Mo |  | `backup` |
| <a id="word-recycle-bin"></a>**Recycle bin** (Papierkorb) | Where removed things wait before they are gone for good, so they can be brought back. → [Backup](#word-backup) | everyday | Sam, Lea | Trash, Deleted items | `recycle bin` |
| <a id="word-system-health"></a>**System health** (Systemzustand) | How the computer and the app are doing, such as load, memory and disk. "System" means the computer here, never a package. | everyday | Sam, Mo |  | `health` |

## Decisions

A word that was in question stays here with the answer, so it is not asked again.

- **2026-12-13:** Package, system, instance, connection and settings name the same few things in different places. "Package" (Paket) is what you install; "System" is no longer a word for it (CustosHome's area "Systeme" becomes "Pakete", the rights matrix says "Paket"). "Connection" (Verbindung) is one device or service of a package; "Instance" stays in code (`instance`) and ADR 0004, not on screens. The package tab "Settings" (Einstellungen) is the settings of its connection and is named after it. "System" only in compounds that mean the computer or the app itself (System health, System accounts).
- **2026-12-13:** "Rechte" can be read as the right-hand side, and "Dienstkonto" and "Systemkonten" named the same thing twice. German screens say "Berechtigungen" (one: "Berechtigung") instead of "Rechte", and "Systemkonto" instead of "Dienstkonto". English stays "Rights" and "Service account".
- **2026-12-13:** "Verbundene App" left open what an app is and where it comes from. German screens say "zugelassener Assistent" for a program like Claude that a person connected over MCP. "App" stays the word for the app itself (Ablago, CustosHome). English stays "Connected app".
- **2026-12-13:** "Verbindung" (to a device) and "verbundener Assistent" sounded like the same thing; "Konto" did not pair with "Systemkonto". An assistant a person lets in is a "zugelassener Assistent" (letting it in is "zulassen", taking it back "trennen"); "Verbindung" stays for devices. Headings, columns and buttons say "Benutzerkonto"; "Mein Konto" and "dein Konto" in sentences stay short. English is unchanged.

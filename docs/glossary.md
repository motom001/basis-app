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
| <a id="word-customise-workbench"></a>**Customise Workbench** (Werkbank anpassen) | Sets which areas stand in the Workbench navigation, by a level and with exceptions; for everyone who administers. → [Level (of the Workbench)](#word-workbench-level), [Workbench](#word-workbench) | explain | Sam |  |  |
| <a id="word-design"></a>**Design** (Design) | How the screens look: logo, colours (light, dark, high contrast or by device) and own CSS. Admins create designs; everyone picks theirs under Display. → [Display](#word-display) | everyday | Sam, Lea | Theme |  |
| <a id="word-display"></a>**Display** (Darstellung) | The part of My account where everyone sets how the app looks for them: design, font size and the width of the columns (per device). → [Design](#word-design) | everyday | Sam, Lea | Theme, View (for the look) |  |
| <a id="word-history"></a>**History** (Verlauf) | What happened with one thing, newest first, such as the calls and changes of a package. The Workbench-wide record is the log. → [Log](#word-log) | everyday | Sam, Dana |  | `history` |
| <a id="word-identifier"></a>**Identifier** (Kennung) | The fixed technical name of something, such as a package id or the short name of a connection (garage). It never changes after saving, so rules and links keep pointing at it. → [Key](#word-key) | technical | Sam, Dana | Key (for this) |  |
| <a id="word-workbench-level"></a>**Level (of the Workbench)** (Stufe) | How much the Workbench navigation shows; each level holds the one before. Only order in the navigation, never a right. → [Customise Workbench](#word-customise-workbench), [Level](#word-level) | everyday | Sam | Expert mode (for the navigation) |  |
| <a id="word-link"></a>**Link** (Link) | An address of a page, for example from "Copy link". "Link" only stands for addresses. | everyday | Sam, Lea |  |  |
| <a id="word-log"></a>**Log** (Protokoll) | The record of who did what and when across the whole app, people, connected apps and packages alike. Nothing in it can be changed. → [History](#word-history) | everyday | Sam, Dana, Mo | Audit trail (on screens) | `Log`, `AuditLog` |
| <a id="word-region"></a>**Region** (Region) | Where the app is at home: country, state and time zone. Holidays, "today" and every time of day follow it. | explain | Sam | Locale, Location |  |
| <a id="word-settings"></a>**Settings** (Einstellungen) | The values of a form that change how something behaves, such as the address and password of a connection, or the region of the app. Settings always belong to something; say whose ("settings of the connection Garage"). → [Connection](#word-connection), [Secret](#word-secret) | everyday | Sam, Lea, Dana | Configuration, Config (on screens) | `code.settings`, `settings` |
| <a id="word-tip"></a>**Tip** (Tipp) | One sentence that shows what else you can do, at most one new a day in the assistant; "Show me" leads to the place. → [Tour](#word-tour), [Assistant](#word-assistant) | everyday | Sam, Lea |  |  |
| <a id="word-tour"></a>**Tour** (Rundgang) | A short guided walk over the real screen in a few steps, each step highlighting one place. → [Tip](#word-tip), [Assistant](#word-assistant) | everyday | Sam, Lea |  |  |
| <a id="word-workbench"></a>**Workbench** (Werkbank) | The place for running the app, open to admins. Packages, connections, accounts, rights, backup and the log are looked after here. → [Area](#word-area) | explain | Sam, Dana, Mo | Admin panel, Settings (for the whole Workbench) | `@basis-app/workbench` |

## Packages and connections

| Word | Meaning | Plain | Meets | Not | Code |
| --- | --- | --- | --- | --- | --- |
| <a id="word-catalogue"></a>**Catalogue** (Paketkatalog) | The list of packages the app can install, read from a registry over HTTPS. The official catalogue comes first; an admin can add further sources. Also known as: registry, app store. → [Package](#word-package), [Publisher](#word-publisher) | everyday | Sam, Dana, Mo | Store, Marketplace | `catalogue`, `registry.yaml` |
| <a id="word-clear-match"></a>**Clear match** (Eindeutig erkannt) | A find that surely fits a package, such as a Docker container with a known image. Says how sure the match is, nothing about safety; whether the package is installed stands beside it. Only in CustosHome. → [Found](#word-found), [Hint only](#word-hint-only) | everyday | Sam | Safe, Sure, Certain (for a match) | `confidence` |
| <a id="word-connection"></a>**Connection** (Verbindung) | One device or service a package talks to, with its own name, address and access, such as the wallbox "Garage". Every installed package has at least one; a package that allows several shows "+ Connection". Also known as: instance, device, endpoint. → [Package](#word-package), [Settings](#word-settings), [Secret](#word-secret), [Try out](#word-test) | everyday | Sam, Assistant, Dana | Instance (on screens), System, Account (for a device) | `instance`, `PackageInstance`, `code.instances`, `<package>.@<instance>.<tool>` |
| <a id="word-expert-mode"></a>**Expert mode** (Expertenmodus) | A folding section under Workbench → Packages with further sources and package upload, for package developers and apps without internet. → [Catalogue](#word-catalogue) | technical | Dana, Sam |  |  |
| <a id="word-found"></a>**Found** (Gefunden) | Devices and services the app has found in the home network, each with the package that fits. Finding only reads; installing and entering access stay with you. Also known as: discovery, network scan. Only in CustosHome. → [Package](#word-package), [Connection](#word-connection), [Clear match](#word-clear-match), [Hint only](#word-hint-only) | everyday | Sam | Scan results, Discovered (as a heading) | `discovery`, `found` |
| <a id="word-hint-only"></a>**Hint only** (Nur Hinweis) | A find that may fit a package, judged only by a port or by the maker of a network card. Worth a look before installing. Only in CustosHome. → [Found](#word-found), [Clear match](#word-clear-match) | everyday | Sam | Unsafe, Uncertain, Maybe | `confidence` |
| <a id="word-package"></a>**Package** (Paket) | What you install from the catalogue to teach the app something new, such as Docker, Philips Hue or a wallbox. It knows how to find and talk to one kind of device or service; the connections say which ones. Installed once, however many devices you have. Also known as: integration, plugin, add-on, app. → [Connection](#word-connection), [Catalogue](#word-catalogue), [Tool](#word-tool) | explain | Sam, Assistant, Dana, Mo | System, Integration, Plugin, Add-on, Extension | `InstalledPackage`, `@basis-app/packages` |
| <a id="word-package-runner"></a>**Package runner** (Paket-Läufer) | The part of the app that runs the code of packages, sealed off with limits on memory and time and only with the rights confirmed at installation. → [Package](#word-package), [Service account](#word-service-account) | technical | Dana, Mo | Plugin host |  |
| <a id="word-publisher"></a>**Publisher** (Herausgeber) | Who made a package, as the package itself says. Not checked unless the catalogue vouches for it. → [Catalogue](#word-catalogue) | everyday | Sam, Dana |  | `publisher` |
| <a id="word-secret"></a>**Secret** (Geheimnis) | A password, token or key in the settings of a connection. It is sealed when saved, never shown again and never reaches the assistant or the log; leaving the field empty keeps the stored one. Also known as: password, token, API key, credentials. → [Settings](#word-settings), [Connection](#word-connection) | explain | Sam, Dana | Credential (on screens) | `secret`, `type: secret` |
| <a id="word-test"></a>**Try out** (Ausprobieren) | The tab of a package that offers it, where you hand it a sample file, with the settings in the form even before they are saved, and see what it would do. Nothing in the app changes; the file is thrown away afterwards. → [Connection](#word-connection), [Settings](#word-settings) | everyday | Sam, Dana | Test (for this), Dry run | `code.test` |

## Assistant and rights

| Word | Meaning | Plain | Meets | Not | Code |
| --- | --- | --- | --- | --- | --- |
| <a id="word-ai-assistant"></a>**AI assistant** (KI-Assistent) | An AI such as Claude that works with the app on someone's behalf, once that person has let it in as a connected app. → [Connected app](#word-connected-app), [Tool](#word-tool), [Assistant](#word-assistant) | everyday | Sam, Lea, Assistant |  |  |
| <a id="word-assistant"></a>**Assistant** (Assistent) | The round button at the bottom right of every page with the panel "Questions · Tips · Manual". It never opens by itself. An AI such as Claude is an AI assistant. → [AI assistant](#word-ai-assistant), [Tour](#word-tour), [Tip](#word-tip) | everyday | Sam, Lea | Chatbot, Helper | `@basis-app/workbench assistant` |
| <a id="word-connected-app"></a>**Connected app** (Zugelassener KI-Assistent) | A program a person has allowed to act for them, such as Claude via MCP. It gets at most what the person may do and what they agreed to when connecting. Also known as: connector, integration. → [AI assistant](#word-ai-assistant), [Rights](#word-rights), [Connection](#word-connection) | everyday | Sam, Lea, Assistant, Dana | Client, OAuth client (on screens), Connection (this is not a package connection) | `OAuth client`, `connection (rights column)` |
| <a id="word-level"></a>**Level** (Berechtigungsstufe) | How far a right goes, from None over Read and Write after confirmation to Write. → [Rights](#word-rights) | explain | Sam, Dana |  | `level` |
| <a id="word-read-rule"></a>**Read rule** (Leseregel) | A rule that decides which connected app may read which package at all, before any level is looked at. → [Rule](#word-rule), [Rights](#word-rights) | explain | Sam, Dana |  | `read rules` |
| <a id="word-rights"></a>**Rights** (Berechtigungen) | Who may do what with which package, per connected app, role and person. Rows are packages with their groups and tools; a level set on a package holds for everything below it. Also known as: permissions, access. → [Level](#word-level), [Rule](#word-rule), [Tool](#word-tool) | everyday | Sam, Dana | Permissions (as the area name), Access control | `Rights`, `authorize` |
| <a id="word-rule"></a>**Rule** (Regel) | A sentence of conditions that narrows or widens rights, such as "an app may read the camera only at night". Rules belong to a package and can name one of its connections. → [Rights](#word-rights), [Read rule](#word-read-rule) | everyday | Sam, Dana |  | `@basis-app/rules`, `Rule` |
| <a id="word-test-run"></a>**Test run** (Testlauf) | Shows step by step which rule decides for an assistant and a tool, and what it ends up with. → [Rule](#word-rule), [Read rule](#word-read-rule) | explain | Sam |  |  |
| <a id="word-tool"></a>**Tool** (Werkzeug) | One thing the assistant can ask the app to do, such as "list containers". Tools come with packages; their names are package.tool. → [Package](#word-package), [Rights](#word-rights), [Level](#word-level) | explain | Sam, Assistant, Dana | Function, Command, Action (for a tool) | `code.tools`, `<package>.<tool>` |

## Accounts

| Word | Meaning | Plain | Meets | Not | Code |
| --- | --- | --- | --- | --- | --- |
| <a id="word-account"></a>**Account** (Benutzerkonto) | What a person signs in with: name, password or passkey, second factor and role. → [Service account](#word-service-account) | everyday | Sam, Lea, Dana | Profile, Login (for the account) | `Accounts`, `account` |
| <a id="word-passkey"></a>**Passkey** (Passkey) | Signing in without a password, with fingerprint, face or the PIN of phone or computer. Only for the address it was made on, only over HTTPS. → [Two-factor sign-in](#word-two-factor), [Account](#word-account) | explain | Sam, Lea | WebAuthn, FIDO2 key (on screens) |  |
| <a id="word-reproduce-problem"></a>**Reproduce a problem** (Fehler nachstellen) | An admin works for a while under someone else's user account to see a fault. "Back to my own account" ends it. → [Account](#word-account) | explain | Sam | Impersonation |  |
| <a id="word-service-account"></a>**Service account** (Systemkonto) | The account a package with code or a connected program works under. Nobody can sign in with it; it is there so the log shows who acted. Listed in the folded group "System accounts". → [Account](#word-account), [Package](#word-package), [Log](#word-log) | explain | Sam, Dana | Technical user, Bot account | `ServiceAccounts` |
| <a id="word-sign-in-protection"></a>**Sign-in protection** (Anmeldeschutz) | Lock after failed tries, blocked addresses, rules for two-factor sign-in and passkeys, and sign-in through a provider. → [Two-factor sign-in](#word-two-factor), [Passkey](#word-passkey), [Sign-in through a provider](#word-sign-in-provider) | explain | Sam |  |  |
| <a id="word-sign-in-provider"></a>**Sign-in through a provider** (Anmeldung über einen Anbieter) | Signing in with an account elsewhere, for example Microsoft 365 (OpenID Connect). → [Account](#word-account) | explain | Sam, Lea | SSO, OIDC (on screens) |  |
| <a id="word-two-factor"></a>**Two-factor sign-in** (Zwei-Faktor-Anmeldung) | An extra code from an app at sign-in. → [Passkey](#word-passkey), [Account](#word-account) | explain | Sam, Lea | 2FA, MFA (on screens) |  |

## Operations

| Word | Meaning | Plain | Meets | Not | Code |
| --- | --- | --- | --- | --- | --- |
| <a id="word-backup"></a>**Backup** (Sicherung) | A copy of all data of the app, encrypted, to restore from. "Backup off-site" sends it to a second place. → [Recycle bin](#word-recycle-bin) | everyday | Sam, Mo |  | `backup` |
| <a id="word-emergency-sheet"></a>**Emergency sheet** (Notfallblatt) | A PDF with the key and instructions for restoring. → [Key](#word-key), [Restore](#word-restore) | everyday | Sam |  |  |
| <a id="word-key"></a>**Key** (Schlüssel) | The secret key that secrets and backups are encrypted with. It never lies in the database. The fixed name of a thing is its identifier. → [Emergency sheet](#word-emergency-sheet), [Backup](#word-backup), [Identifier](#word-identifier) | explain | Sam | Key (for an identifier) |  |
| <a id="word-maintenance-mode"></a>**Maintenance mode** (Wartungsmodus) | A short, announced lock for users, for example during a restore. → [Restore](#word-restore) | explain | Sam, Lea |  |  |
| <a id="word-recycle-bin"></a>**Recycle bin** (Papierkorb) | Where removed things wait before they are gone for good, so they can be brought back. → [Backup](#word-backup) | everyday | Sam, Lea | Trash, Deleted items | `recycle bin` |
| <a id="word-reported-errors"></a>**Reported errors** (Gemeldete Fehler) | Errors that people sent in with "Report an error". → [Log](#word-log) | everyday | Sam, Mo | Error messages (for these) |  |
| <a id="word-restore"></a>**Restore** (Wiederherstellen) | Bringing a backup back into the app. → [Backup](#word-backup), [Trial restore](#word-trial-restore) | everyday | Sam |  |  |
| <a id="word-saved-version"></a>**Saved version** (Fassung) | A saved state of a Workbench entry, such as the settings of a connection, with time and who saved it; an earlier one can be brought back. → [History](#word-history), [Settings](#word-settings) | explain | Sam | Revision |  |
| <a id="word-setup-code"></a>**Setup code** (Einrichtungscode) | The code from the container log (and the file SETUP_CODE) that unlocks the first start. | explain | Sam, Mo |  |  |
| <a id="word-storage"></a>**Storage** (Speicherplatz) | How full the data folders are, with thresholds for warnings (under System health). → [System health](#word-system-health) | everyday | Sam, Mo |  |  |
| <a id="word-system-health"></a>**System health** (Systemzustand) | How the computer and the app are doing, such as load, memory and disk. "System" means the computer here, never a package. | everyday | Sam, Mo |  | `health` |
| <a id="word-trial-restore"></a>**Trial restore** (Probe-Wiederherstellung) | Checks a backup without touching the real data. → [Backup](#word-backup), [Restore](#word-restore) | explain | Sam |  |  |

## Decisions

A word that was in question stays here with the answer, so it is not asked again.

- **2026-12-13:** Package, system, instance, connection and settings name the same few things in different places. "Package" (Paket) is what you install; "System" is no longer a word for it (CustosHome's area "Systeme" becomes "Pakete", the rights matrix says "Paket"). "Connection" (Verbindung) is one device or service of a package; "Instance" stays in code (`instance`) and ADR 0004, not on screens. The package tab "Settings" (Einstellungen) is the settings of its connection and is named after it. "System" only in compounds that mean the computer or the app itself (System health, System accounts).
- **2026-12-13:** "Rechte" can be read as the right-hand side, and "Dienstkonto" and "Systemkonten" named the same thing twice. German screens say "Berechtigungen" (one: "Berechtigung") instead of "Rechte", and "Systemkonto" instead of "Dienstkonto". English stays "Rights" and "Service account".
- **2026-12-13:** "Verbundene App" left open what an app is and where it comes from. German screens say "zugelassener Assistent" for a program like Claude that a person connected over MCP. "App" stays the word for the app itself (Ablago, CustosHome). English stays "Connected app".
- **2026-12-13:** "Verbindung" (to a device) and "verbundener Assistent" sounded like the same thing; "Konto" did not pair with "Systemkonto". An assistant a person lets in is a "zugelassener Assistent" (letting it in is "zulassen", taking it back "trennen"); "Verbindung" stays for devices. Headings, columns and buttons say "Benutzerkonto"; "Mein Konto" and "dein Konto" in sentences stay short. English is unchanged.
- **2026-12-13:** Compared with Ablago's glossary, "Assistent" and "Stufe" had two meanings each, and the package tab said "Testen" where Ablago says "Ausprobieren". "Assistent" stays the help button; Claude and the like are "KI-Assistenten" ("zugelassener KI-Assistent"). "Stufe" stays the level of the Workbench navigation; how far a right goes is the "Berechtigungsstufe". The package tab is "Ausprobieren", the catalogue "Paketkatalog". Shared words of the base (backup, passkey, tour …) are written as in Ablago. Ablago keeps "Benutzer", "Verwaltungsrecht" and, until it follows, "Dienstkonto".

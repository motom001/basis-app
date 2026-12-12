# ADR 0002: The Workbench and packages come from Ablago

**English** · [Deutsch](0002-workbench-from-ablago.de.md)

- **Status:** accepted
- **Date:** 2026-12-12
- **Milestone:** "workbench: the standard from Ablago"
- **Issue:** #49

## Context

Ablago's Workbench is the most complete admin area of the family: overview with notices, package manager with signed catalogues and a WebAssembly package runner, tours and tips that packages bring, languages, region, designs, system health, versions and components, log, maintenance mode, a Workbench each admin can trim, and "Support the project" and the manual at the foot. It has been used and tested for months. DomusVox, laserlog and CustosHome need the same, and should look and behave the same.

Rebuilding it per app costs time and drifts apart. So Ablago is the reference: its generic parts move into basis-app packages, and the apps (Ablago included) take them back as dependencies. Code moves into the shared package; it is never copied from one app to another.

This repository only **reads** Ablago (`motom001/dms`, `motom001/dms-registry`). Changes inside Ablago, including switching it to the packages, are done by Ablago's own maintainers once a package version is out.

## Decisions

### 1. Move the code, do not rebuild it

For each module below, the Ablago source is the starting point. Moving means:

1. Take the files listed in the map, with their tests.
2. Rename identifiers and files to English (rule of the family); keep the logic. German UI texts move verbatim into the German dictionary, English texts into the English one.
3. Replace every reach into Ablago's core (`kern`, `dienst`, `einstellungen`, `protokoll`, `t()`, rights checks, the database) with a small **port** the app passes in (section 3).
4. Leave out what is Ablago's own (section 5) and add an extension point where Ablago plugs it back in.

Ablago and basis-app are both Apache-2.0 by the same author; each moved file keeps a line "From Ablago (motom001/dms), path …" in its header until the move is done.

### 2. Three packages

| Package                | What it holds                                                                                                                                                                                                                                                                     |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@basis-app/workbench` | The Workbench in the browser (React API, Preact through `preact/compat`) and its JSON routes on the server (`@basis-app/workbench/server`, Web `Request` → `Response` as in ADR 0001): frame, overview, customise, foot, region, languages, designs, system health, versions, log |
| `@basis-app/packages`  | Package manager on the server: catalogues and signatures, publisher, install, update, remove, update check, offline bundle; the WebAssembly runner; content kinds (tours, tips, language, region); tools for package registries                                                   |
| `@basis-app/server`    | Accounts, sign-in protection, emergency access, OAuth, rights, audit log (milestone 1); backup, recycle bin, e-mail and address, maintenance mode, encryption and emergency sheet, service accounts (milestone "server: operations")                                              |

The package manager is its own package because an app without a Workbench (a hub, a command-line tool) may still install packages, and because the runner is the most security-sensitive code here. Its pages live in `@basis-app/workbench`.

### 3. Ports instead of Ablago's core

Every server part receives what it needs from the app, nothing else:

| Port       | What it does                                                                                    | Default                                |
| ---------- | ----------------------------------------------------------------------------------------------- | -------------------------------------- |
| `Store`    | Settings, package state, overrides of tours and tips, error reports; same interface as ADR 0001 | SQLite through `node:sqlite`           |
| `Logger`   | Levels, modules, who did it (from the request context), ring buffer for the live view           | from `@basis-app/server`               |
| `Texts`    | `t(key, values)` with the account's language, fallback English then German                      | dictionaries of the package            |
| `Rights`   | "may this account see or change area X?"                                                        | `authorize()` from `@basis-app/server` |
| `AppInfo`  | name, version, repository, manual URL, sponsor URL, catalogue URL, public key of the catalogue  | none, the app must set it              |
| `Areas`    | the app's own Workbench areas and overview cards                                                | none                                   |
| `Contents` | the app's own content kinds in packages (Ablago: folder types, views, numbering, automations)   | none                                   |

### 4. Map: what moves where

Paths are in `motom001/dms` unless stated otherwise. `web/` is the browser, `server/` the server, `shared/` both.

| Area (Ablago)                                     | Ablago source                                                                                                                                                                                                                                                                                      | Target                                                        | Issue         |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------- |
| Frame: groups, areas, counts, search, phone       | `shared/src/werkbankansicht.ts`, `web/src/werkbank/Werkbank.tsx`, `Kopf.tsx`, `rahmen/`, `uebersicht/WerkbankNavigation.tsx`, `uebersicht/HandyBereiche.tsx`, `server/src/werkbank/werkbankzahlen.ts`, `verwaltungsbereiche.ts`                                                                    | workbench (uses `SideNav`, `ThreeColumns` of `@basis-app/ui`) | #50           |
| Overview with notices and reload                  | `web/src/werkbank/uebersicht/` (`Uebersicht.tsx`, `hinweise*.tsx`, `zustand.ts`, `Akzeptieren.tsx`), `server/src/werkbank/meldungen.ts`, `betriebszustand.routen.ts`                                                                                                                               | workbench                                                     | #51           |
| Customise the Workbench                           | `web/src/werkbank/Ansicht.tsx`, `server/src/werkbank/werkbank.dienst.ts`, presets in `werkbankansicht.ts`                                                                                                                                                                                          | workbench                                                     | #52           |
| Support the project, manual                       | foot of `Werkbank.tsx`, `server/src/oberflaeche/hilfe.ts`, `shared/src/hilfe.ts`, `web/src/begleiter/Handbuch.tsx`                                                                                                                                                                                 | workbench                                                     | #53           |
| Package manager: catalogues, signature, publisher | `server/src/pakete/katalogsignatur.ts`, `projektschluessel.ts`, `verwaltung/kataloge.ts`, `abruf.ts`, `herkunft.ts`, `shared/src/pakete/katalog.ts`, `versionen.ts`, `stufe.ts`                                                                                                                    | packages                                                      | #54           |
| Install, update, remove with preview              | `server/src/pakete/installation.ts`, `paketpruefung.ts`, `mitkommt.ts`, `verwaltung/{planen*,plan,installieren,entfernen,zip-lesen,inhalt-pruefen,update-neu,uploads,hochladen}.ts`; pages `web/src/werkbank/Pakete*.tsx`, `PaketVorschau.tsx`, `PaketMitkommt.tsx`, `PaketVerlauf.tsx`, `pakete/` | packages + workbench                                          | #55           |
| Update check, update all with one preview         | `server/src/pakete/update-werte.ts`, `verwaltung/update-neu.ts`, `web/src/werkbank/PaketeAlle.tsx`, `paketeZustand.ts`                                                                                                                                                                             | packages + workbench                                          | #56           |
| Offline bundle file                               | `server/src/pakete/verwaltung/sammeldatei.ts`; registry `werkzeuge/sammeldatei.py`, `schema/sammeldatei.schema.json`                                                                                                                                                                               | packages                                                      | #57           |
| Package runner (WebAssembly)                      | `server/src/laeufer/` (all), `shared/src/pakete/code.ts`, `rechtepunkte.ts`, `schnittstellen.ts`, `server/src/paketaktionen/`, `server/src/paketdaten/`                                                                                                                                            | packages                                                      | #58           |
| Registry tools                                    | `motom001/dms-registry`: `schema/`, `werkzeuge/{pruefen,katalog,signieren,webseite,sammeldatei,sprachen,bauen}.py`, `vorlage/`, `REGELN.md`                                                                                                                                                        | packages (`registry/` tools and a reusable workflow)          | #59           |
| Tours                                             | `web/src/werkbank/Rundgaenge.tsx`, `AnkerHilfe.tsx`, `shared/src/entdecken*.ts`, `server/src/entdecken/`, `web/src/entdecken/`, registry `werkzeuge/anker.yaml`                                                                                                                                    | packages (content kind) + workbench                           | #60           |
| Tips                                              | `web/src/werkbank/TippsWerkbank.tsx`, `web/src/begleiter/Tipps.tsx`, `shared/src/entdecken*.ts`                                                                                                                                                                                                    | packages (content kind) + workbench                           | #61           |
| Languages and language packs                      | `server/src/sprache/`, `shared/src/sprache.ts`, `sprachpaket.ts`, `shared/src/sprachen/`, `web/src/werkbank/Sprachen.tsx`                                                                                                                                                                          | workbench + packages (content kind)                           | #62           |
| Region, formats, holidays                         | `web/src/werkbank/Region.tsx`, `RegionFormate.tsx`, `shared/src/region.ts`, `feiertage.ts`, `feiertagsquelle.ts`, `regionspaket.ts`, `shared/regionen/de.yaml`                                                                                                                                     | workbench + packages (content kind)                           | #63           |
| Designs                                           | `server/src/oberflaeche/designs.ts`, `auslieferer.ts`, `web/src/werkbank/Designs.tsx`                                                                                                                                                                                                              | workbench (tokens from `@basis-app/ui`)                       | #64           |
| System health: load, storage, workers             | `server/src/system/systemlast.ts`, `system.ts`, `shared/src/systemlast.ts`, `web/src/werkbank/Auslastung.tsx`, `Speicherplatz.tsx`, `Datenbank.tsx`                                                                                                                                                | workbench                                                     | #65           |
| External services                                 | `server/src/system/externmessung.ts`, `web/src/werkbank/ExterneDienste.tsx`                                                                                                                                                                                                                        | workbench                                                     | #66           |
| Versions, updates, components and licences        | `web/src/werkbank/Technik.tsx`, `server/src/system/system.ts` (update check against GitHub, endoflife.date, npm), `server/src/systemausstattung/`, `server/lizenzen/`, `docs/handbuch/admin/docs/bestandteile.md`                                                                                  | workbench                                                     | #67           |
| Log view, live, per account, level                | `server/src/protokoll/protokoll.ts`, `debugmodus.ts`, `alleprozesse.ts`, `web/src/werkbank/Protokoll.tsx`                                                                                                                                                                                          | server (logger) + workbench (view)                            | #68           |
| Reported errors                                   | `server/src/system/fehlermeldungen.ts`, `web/src/werkbank/Fehlermeldungen.tsx`                                                                                                                                                                                                                     | workbench                                                     | #69           |
| My account: profile, security, devices, display   | `web/src/profil/` (`Profil.tsx`, `KontoTeil.tsx`, `SicherheitTeil.tsx`, `Passkeys.tsx`, `Zweifaktor.tsx`, `DarstellungTeil.tsx`, `ApiSchluessel.tsx`)                                                                                                                                              | workbench (page) + server (#15, #16, #19, #44, #45)           | #75           |
| Developer mode with timing                        | `shared/src/zeitmessung.ts`, `web/src/messung.ts`, `web/src/Messpanel.tsx`, `server/src/http/http.ts`                                                                                                                                                                                              | workbench + server                                            | #76           |
| Report a problem, prefilled GitHub issue          | `web/src/profil/FehlerMelden.tsx`, `MeineMeldungen.tsx`                                                                                                                                                                                                                                            | workbench                                                     | #77           |
| Maintenance mode                                  | `server/src/wartung/`, `web/src/werkbank/Wartungsmodus.tsx`                                                                                                                                                                                                                                        | server (#36) + workbench page                                 | #36           |
| Backup, restore, test restore, schedule           | `server/src/sicherung/`, `web/src/werkbank/Sicherung*.tsx`, `sicherung/`, `Wiederherstellung.tsx`                                                                                                                                                                                                  | server (#33)                                                  | #33           |
| Recycle bin                                       | `server/src/loeschen/`, `web/src/werkbank/DatenEinstellungen.tsx`                                                                                                                                                                                                                                  | server (#34)                                                  | #34           |
| E-mail and address, help online or offline        | `server/src/mail/`, `web/src/werkbank/MailVersand.tsx`, `Betrieb.tsx`                                                                                                                                                                                                                              | server (#35); help switch in the foot issue                   | #35           |
| Sign-in protection, locked sign-ins               | `server/src/anmeldung/`, `web/src/werkbank/Anmeldeschutz.tsx`, `GesperrteAnmeldungen.tsx`                                                                                                                                                                                                          | server (#17)                                                  | #17           |
| Second factor, passkeys, provider (OIDC)          | `server/src/anmeldung/`, `server/src/konten/`                                                                                                                                                                                                                                                      | server (#16, #44, #39)                                        | #16, #44, #39 |
| Emergency access and emergency sheet              | `server/src/notfall/`, `server/src/geheimnisse/`                                                                                                                                                                                                                                                   | server (#18, #71)                                             | #18, #71      |
| Encryption overview                               | `web/src/werkbank/Verschluesselung.tsx`, `tresor/`, `server/src/geheimnisse/`                                                                                                                                                                                                                      | server ("server: operations")                                 | #71           |
| Accounts, service accounts linked to packages     | `web/src/werkbank/Benutzer*.tsx`, `Systemkonten.tsx`, `server/src/konten/`                                                                                                                                                                                                                         | server (#14, #46, #72)                                        | #14, #72      |

### 5. What stays in Ablago

Folder types (Mappentypen), views (Sichten), numbering, automations and their templates, sample filing, stamps, mailboxes, inbox folder, WebDAV, text recognition, data-protection requests and deletion concept, archive mode, AI costs and budget. Ablago plugs the package parts back in through the `Contents` port (its content kinds in packages) and its areas through the `Areas` port. AI costs are left out on purpose: in the other apps the AI calls the app (MCP), so the app cannot see the cost.

### 6. Storage: SQLite by default, PostgreSQL where it already runs, files for the app's own data

This answers "do we need a database for all apps?":

- **Not a database server.** The Workbench and the package manager keep little: settings, installed packages and their versions, overrides of tours and tips, error reports, health samples. Load and log samples stay in memory (as in Ablago: 60 minutes of load, 24 hours or 10,000 log lines).
- **SQLite** through the built-in `node:sqlite` is the default, through the same `Store` interface as ADR 0001: one file in the data folder, nothing to run, atomic, and a backup is a copy. It is ample for a household or a small office.
- **PostgreSQL** stays where it already runs and pays off: Ablago (JSON indexes, German full-text search, several processes and servers). Ablago passes a PostgreSQL store behind the same interface.
- **Files** stay for what an app keeps as documents of its own (DomusVox's house model as IFCX layers). Plain JSON files are not used for settings and package state: they give no atomic "only once" and no safe parallel writes.
- "Slow database queries" in system health is shown when the store can measure it (SQLite: a timing wrapper; PostgreSQL: `pg_stat_statements` as in Ablago) and hidden otherwise.

### 7. Order

1. Frame, overview, customise, foot: the visible shell every app sees first.
2. Region, languages, designs: settings that every app needs and that do not need the package manager yet (built-in German and English, built-in German holidays).
3. Package manager, runner, registry tools, then tours, tips, language and region packs as content kinds.
4. System health, external services, versions and components, log view, reported errors.
5. CustosHome uses the Workbench first; DomusVox and laserlog follow; Ablago switches over through its own maintainers.

## Consequences

- One Workbench for every app: same groups, same overview, same pages, same texts in German and English.
- Ablago's code moves rather than being rewritten, so its months of testing carry over; renaming to English and the ports are the main work.
- Every package registry of the family (Ablago, DomusVox, CustosHome) uses the same tools, schema, signature and runner ABI; app-specific content kinds stay with the app.
- Ablago keeps running unchanged until its maintainers switch it to a package version.

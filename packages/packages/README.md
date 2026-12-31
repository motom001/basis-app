# @basis-app/packages

**English** · [Deutsch](README.de.md)

The package manager on the server, shared by Ablago, DomusVox, laserlog and CustosHome. Its pages live in `@basis-app/workbench`.

## What is in it

- **The package manager:** reads signed catalogues, shows a preview, installs, updates and removes.
- **The package runner:** runs the code of packages as WebAssembly in a process of its own, with limits on memory and time and only the rights a person confirmed.
- **Offline bundles** for apps without internet access.
- **Tools for package authors:** the command `basis-registry` checks, builds and signs a catalogue and makes its website; the code kit helps to write package code.
- **Single checks** to use alone: addresses, archives, downloads, signatures.

## What it is for

With packages an app learns something new without a new version of itself, such as talking to another device. Other people may write them. That is why the manager checks where a package comes from, says what it may do, and keeps its code apart from the app.

A package here is something a person installs **in the running app**. The npm packages `@basis-app/*` on these pages are something else: a developer builds them in.

## When you need it

- **When people should extend your app themselves,** or you want to publish additions apart from the app.
- **When you run a catalogue:** then you need the tools for registries.
- **Not** when your app brings everything it can do. The Workbench installs this package along, because it uses its checks for tours and tips; you have nothing to do for that.

The pages for it, with catalogue, preview and settings, are in [`@basis-app/workbench`](../workbench/README.md#packages).

## Fetch the catalogue

It holds signed catalogues, their sources and the publisher rules, install, update and remove with a preview, the update check, the WebAssembly runner, the offline bundle and the registry tools.

```ts
import { Catalogues, packageTexts } from "@basis-app/packages";

const catalogues = new Catalogues({
  store, // Store port: get/set of JSON values
  logger, // Logger port
  texts: packageTexts("de"),
  app: {
    name: "CustosHome",
    version: "0.3.0",
    catalogueUrl: "https://catalogue.example.org/catalogue.json",
    catalogueKeys: [{ role: "signing", pem: "-----BEGIN PUBLIC KEY-----…" }],
    publisher: "org.example",
  },
});

// Only on a button press ("Fetch catalogue"); nothing is fetched in the background.
const { catalogue, check } = await catalogues.fetchCatalogue();
```

## Catalogues and signatures

- `catalogue.json` (schema in `schema/catalogue.schema.json`) lists every package with all versions, the needed app version, dependencies, a content summary per content kind, whether it brings code, the archive with SHA-256 and size, and links. The reader also takes Ablago's German `katalog.json`.
- A catalogue may also say for which `countries` a package is made, its `badges` (maintenance, fits the newest app version, tests) and per version its `access` (hosts, addresses to fill in, built-in helpers), where it can `help` and the `service` it talks to with provider, costs and privacy policy. All of it is optional; what is not valid counts as missing.
- `catalogue.sig` holds an Ed25519 signature over the exact bytes of the catalogue. Only `node:crypto` checks it.
- The official catalogue is official only when signed by one of the app's project keys (`AppInfo.catalogueKeys`, built into the app, never from settings). Unsigned, not valid or not fetchable: the origin must be confirmed.
- Further catalogues are added by address. If one publishes `catalogue.key`, the admin confirms its fingerprint first. A new key counts only when `catalogue.key.sig` signs it with the previous key; otherwise the catalogue is locked until an admin confirms the new key.
- A signed catalogue older than the newest one seen from the same address is refused.

## Packages that may fit

A package names the packages it goes well with in its manifest (`goes_with: [weather, heating]`, at most ten ids, not its own); the catalogue carries them as `goesWith`. `suggestPackages(catalogue, { installed, hints, dismissed })` picks from a catalogue the packages not installed yet that may fit, strongest reason first: a hint of the app (e.g. a system it found), a relation with an installed package (read in both directions), the catalogue's packages "for the start" while little is installed. Add-ons whose main package is missing and language packs are left out; nothing is fetched. `catalogues.suggest(options)` does the same with the official catalogue last fetched, and gives none before a fetch. The Workbench shows them on the overview (`createPackagesServer(…).overview`).

## Address check for the app's own calls

The runner's address check is there for an app's own calls too (a webhook, a picture from an address someone typed), without loading the package manager:

```ts
import { AddressBlocked, checkingLookup } from "@basis-app/packages/addresses";
import { registrableDomain } from "@basis-app/packages/public-suffix";

// `false`: public addresses only. Checked on connect, so DNS rebinding does not work.
https.request(url, { agent: false, lookup: checkingLookup(false) });
```

- A `lookup` runs only for host names. When the address holds an IP itself, ask `addressAllowed(ip, home)` first.
- `AddressBlocked` carries the `host`, so the app words its own message. Do not retry it.
- `registrableDomain("p42-caldav.icloud.com")` is `icloud.com`, after the built-in Public Suffix List (`scripts/public-suffix.mjs` renews it).

## Archive, download and signature on their own

An app with a package manager of its own (Ablago) uses the same checks without loading this one:

```ts
import { PACKAGE_ZIP_LIMITS, readZip, ZipError } from "@basis-app/packages/archive";
import { fetchBytes, FetchError } from "@basis-app/packages/download";
import { readPublicKey, verifySignature } from "@basis-app/packages/signature";

const data = await fetchBytes(url, { max, userAgent: "garden (https://example.org)" });
const files = readZip(data); // at most 500 files, 20 MB, and 128 MB under code/
```

- `limits.parts` lets files count toward a limit of their own: `{ path: /^samples\//, max, key }`. Without `parts` every file counts toward `unpacked`. Your parts replace the default ones, so name `code/` again if it should keep its own limit.
- Errors carry a `key` and `values`; the app words its own message or uses `packageTexts(language)` of `@basis-app/packages/texts`.

## Module check and worker on their own

An app that runs package code in a process of its own (Ablago) uses the same check and the same worker there:

```ts
import { CallStopped, runInWorker } from "@basis-app/packages/call";
import { loadModule } from "@basis-app/packages/module";

const { module, check } = loadModule(bytes, { abi: "dms" }); // throws a ModuleError with key and values
const r = await runInWorker({
  module,
  check,
  input: { kind: "event", json },
  limits: { memoryMB: 256, seconds: 120, stackMB: 32 },
  host: async (request) => answer(request), // decides everything the package may do
});
if (!r.ok) show(r.reason ? texts(r.reason.key, r.reason.values) : r.error);
```

- A module brings no memory of its own, and its tables have a maximum (100,000 entries together).
- Leave `execArgv` out unless the worker needs other Node options than the process.
- The worker grants nothing. Every wish of the module reaches `host`; a `CallStopped` thrown there ends the call.
- An app that bundles its server builds a second file whose entry is `import "@basis-app/packages/worker"` and passes its address as `workerUrl`.

## The process of the packages

`PackageRunner` runs the code of packages in a process of its own (`ProcessEngine`). With Node's permission model it reads only its own files and may start worker threads: no writing, no other processes, no keys and data of the app, and since Node 25 no network. It decides nothing: each request of a module (API, network, storage, files) comes to the app, which answers it as before. A crash fails only the calls that were running; the process starts again with the same packages, with growing pauses from 1 to 60 seconds. A process that hangs is replaced 10 seconds after the time limit of the call.

An app that starts the installed package needs to do nothing. An app that **bundles** its server builds two more files into one folder and names the first:

```ts
// package-process.ts → dist/packages/process.mjs
import "@basis-app/packages/process";
// package-worker.ts → dist/packages/worker.mjs
import "@basis-app/packages/worker";
```

```ts
import { PackageRunner, ProcessEngine } from "@basis-app/packages";

const engine = new ProcessEngine({
  file: new URL("./packages/process.mjs", import.meta.url), // the process may read only this folder
  logger,
  started: (pid) => os.setPriority(pid, 10), // optional
});
const runner = new PackageRunner({ ...options, engine });
```

Without these files the app starts, but the code of packages does not run, and an error is logged. `LocalEngine` runs the code in worker threads of the app instead, for tests from source. Call `runner.stop()` when the app stops.

`IsolatedProcess` (`@basis-app/packages/isolated`) is the part that starts, restricts, restarts and stops such a process, for an app with a file of its own.

## Publishers

- An installed package is never replaced by one with the same id from another publisher.
- The app's own publisher id counts only from the signed official catalogue; other publishers show as "publisher according to the package, not checked".
- An add-on with a dot in its id (`garden.herbs`) must share the publisher of its main package.

## Ports

| Port       | Used for                                              |
| ---------- | ----------------------------------------------------- |
| `Store`    | catalogue sources and the newest catalogue time seen  |
| `Logger`   | who added, switched or removed a source; key changes  |
| `Texts`    | messages; `packageTexts("de")` brings German, English |
| `AppInfo`  | official catalogue, project keys, own publisher id    |
| `Rights`   | asked by the routes in `@basis-app/workbench`         |
| `Contents` | the app's own content kinds (install issue)           |

`memoryStore()` and `memoryLogger()` serve tests.

## Install, update, remove

Plan first, then run. A plan is a preview with everything that needs a confirmation; `run` uses exactly the archives the plan fetched and checked.

```ts
import { PackageManager, memoryBlobs } from "@basis-app/packages";

const manager = new PackageManager({
  store,
  blobs,
  logger,
  app,
  catalogues,
  contents,
  runnerApp,
  runner,
});

const plan = await manager.planInstall([{ id: "garden" }], actor); // or planUpload(file, actor), planRemove(ids, actor)
// plan.items: per package what comes, changes and goes per content kind, rights of its code, dependencies, size.
// plan.confirm: ids whose origin, code rights or first publisher the person must confirm.
const result = await manager.run(plan.id, { origin: true, rights: true }, actor);
```

- Several packages in one step; dependencies come along unless a fitting version is installed. Install order: dependencies first.
- Archive checks: size and ZIP limits, paths, SHA-256 and size against the catalogue, manifest, needed app version, every content file parsed and checked by its kind, and the code section with its module.
- Uploads: a single package or an offline bundle. A file whose checksum is not in the official catalogue (or the bundle's signed catalogue) needs its origin confirmed; an upload never gets the app's own publisher.
- Each package is applied all or nothing (in the app's `transaction` if it passes one, else by applying the earlier contents again); a failed package does not stop the others, only those that depend on it are skipped.
- Remove: preview of what goes and what stays; data made with a package is kept unless the person chooses otherwise (`keepData: false`). A package that others need cannot be removed alone.
- History per package (installed, updated, removed, by whom) in the store and the log.
- Content kinds are the extension point: the app's `Contents` port lists its kinds with `check`, `preview`, `apply` and `kept`. Built-in kinds (tours, tips, language, region) are checked here and kept in the store, where the app reads them (`manager.contents(id)`).

## New versions

```ts
import { PackageUpdates } from "@basis-app/packages";

const updates = new PackageUpdates({ manager, catalogues, store, logger, app });
const { updates: found } = await updates.search(); // "Search for new versions": every enabled catalogue
const plan = await updates.planAll(actor); // "Update all (3)": one shared preview, then manager.run(plan.id, …)
updates.startDaily(); // the daily check does nothing until an admin switches it on
```

- An installed package is marked when the catalogue it came from has a newer version that fits the app; versions pinned in `no_update` are never offered, and a package that moved to a new id (`replaces`) counts too.
- "Update all" plans every marked package in one preview; it stays locked (`plan.confirm`) until new rights, a new origin or a first publisher are confirmed. A failed package does not stop the others; only packages that depend on it are skipped, and the result names each one.
- The daily check is off by default (`setDaily(true, actor)` switches it on). It only fetches catalogues and leaves a notice for the overview (`notice()`); updating stays a click.

## Offline bundle

An app without internet access gets its packages from one bundle file, put together on the catalogue website: `bundle.json` (schema in `schema/bundle.schema.json`, shared with the registry tools), the unchanged archives under `packages/`, and the signed `catalogue.json` with `catalogue.sig`.

```ts
import { isBundle, readBundle } from "@basis-app/packages";

if (isBundle(upload)) {
  const bundle = readBundle(upload, {
    keys: app.catalogueKeys,
    official: catalogues.officialCatalogue(),
  });
  // bundle.packages: checked archives in install order; bundle.check.confirm is false with a valid signature.
}
```

All or nothing: foreign files are refused; every archive is checked for size and SHA-256 against the index, against the signed catalogue inside and against the official catalogue if it was fetched. Nothing is installed here; the install step takes each package with the same checks as a single upload. Ablago's `sammeldatei.json` is read too.

## Disabling a connection for a while

`manager.enableInstance(id, instance, false, actor)` disables a connection, `true` enables it again; a package with one connection has the instance `default`. Settings, sealed secrets and name stay, `instances(id)` marks it with `disabled: { at, by }`. The runner offers no tools of it and calls nothing. An app that connects by itself with the settings of a package without code (`onSettings`) reads `disabled` and closes its own connection.

## Instances of users

A package with `code.instances: "user"` has one instance per person who connected it, e.g. their own calendar. Its settings with `scope: "public"` (addresses only) take public https addresses; one in the home network only when the admin allows its host (`setHomeHosts`). Each person reads and saves only their own (`userSettings`, `saveUserSettings`, `disconnectUser`); the admin sees who connected it (`connectedUsers`), never their details. The runner sends events to each person's instance and bundles calls: `runner.request(id, instance, event, reason)` calls at the earliest 2 minutes after the last request, at most every 10 minutes. Tools of such packages are not offered to AI assistants.

## MCP tools of packages

A package can bring tools for AI assistants (`code.tools`, see [ABI.md](ABI.md#mcp-tools)). The runner offers the tools of every loaded package as `runner.tools()`, each in the shape `McpTools.add` of `@basis-app/server` takes, with the full name `<package>.<tool>`, `run` and, for write tools, `preview` on a read-only host. After every load and unload `onTools` hands over the whole list; `toolSync` keeps an `McpTools` in step and never removes the app's own tools:

```ts
import { toolSync } from "@basis-app/packages";

runner.onTools(toolSync(mcpTools)); // mcpTools = new McpTools(rights) of @basis-app/server
```

Rights, confirmation and the log then work for package tools exactly as for the app's own. The install preview lists every tool with whether it reads or changes something.

## Code kit

`kit/` holds C sources a package compiles into its own module: JSON, text with a limit, log, result and answer, for ABI 1 and with `-DKIT_DMS` for Ablago's names. `basis-registry build` passes the folder as `BASIS_KIT`; other build tools get it from `codeKit()` of `@basis-app/packages/registry`. Guide: [the code kit](https://github.com/motom001/basis-app/blob/main/docs/guides/code-kit.md); start from `kit/example/`.

## Registry tools

A package registry (a repository with one folder per package) uses the same code as the app, from `@basis-app/packages/registry` and the command `basis-registry`:

```sh
basis-registry check                     # every folder under packages/
basis-registry build --out built --unpublished   # package code from source (WASI SDK), checked against the ABI
basis-registry catalogue --out site --built built  # catalogue.json and deterministic archives
basis-registry website --out site        # catalogue website in German and English
BASIS_REGISTRY_KEY="$(cat key.pem)" basis-registry sign site/catalogue.json
basis-registry bundle --site site --out garden.zip garden   # offline bundle with dependencies
```

- The check covers the required files (`manifest.yaml`, `README.md`, `LICENSE`, `CHANGELOG.md`, `tests/`), no ready-made program files, sizes, the manifest (schema in `schema/manifest.schema.json`, German name and description, id = folder; `README.de.md` and `CHANGELOG.de.md` go into the catalogue as `de`), the licence text, the code section and made-up addresses only in contents and samples. Apps add checks of their content kinds (`kindChecks`).
- Built-in content kinds have schemas in `schema/contents/` (tours, tips, language, region) and checks in `kinds.ts`. Tours and tips point only at anchor points the app exports (`anchors` in `registry.yaml`, element attribute `data-anchor`): one file or a list of files that add up, where a name starting with `@` is a file of an installed npm package. `@basis-app/ui` and `@basis-app/workbench` export the anchors of their parts as `anchors.yaml` (a test keeps each list in line with the code); patterns like `settings.section:<key>` are allowed. Categories come from a fixed list in `registry.yaml`.
- Package code is built from source with `code/build.sh` (environment `WASI_SDK`, `BUILD`, `BASIS_KIT`); module and `code/data/` go to the output folder, not into the package folder, and the module is checked against the ABI. `scripts/wasi-sdk.sh` fetches the WASI SDK in a fixed version with a checked checksum.
- A published version never changes: a rebuild with other content under the same version fails. For packages with code the sources are compared with the published archive, since a module need not build to the same bytes twice.
- The catalogue website (`website.ts`, browser files in `site/`) has an overview with "for the start", category filters and search, a page per package with "install in my app", and a page that puts an offline bundle together in the browser. Every page is in German and English and readable without JavaScript. The page of a package lists the contents of each kind by name, in German where the entry gives one (`de: { name }`, or `title.de`), and names the same name once with how often it comes ("AVM network card (39 times)"). The app version comes only in the fragment (`#app=X.Y.Z`); the app address stays in the browser.
- An app with a website of its own can give the catalogue the same head and foot: `website.frame` in `registry.yaml` names a folder with `header.de.html`, `header.en.html`, `footer.de.html` and `footer.en.html`, and next to them the styles and pictures they use. Those files are published in `frame/`, and every `.css` is linked in all pages, in the order of their names. In the HTML, `{{ROOT}}` becomes the way to the root of the catalogue (`{{ROOT}}frame/logo.svg`), `{{DE}}` and `{{EN}}` the same page in the other language, and `{{EXTRA}}` (for the foot) the links to the rules, `catalogue.json` and the licence of the icons. The catalogue's own links (offline bundle, registry, address of the app) then stand in a row above the foot, `.site-links`, styled by the app; `home` and `manual` are not shown, the app's own head links them. Without `frame` the catalogue keeps its built-in head and foot.
- The private key comes only from the environment variable `BASIS_REGISTRY_KEY`, never from an argument or a file in the registry.
- The reusable workflow `.github/workflows/registry.yml` checks pull requests and, on the default branch, builds, signs and publishes to GitHub Pages. A template for a new registry with its rules is in `registry/` of this repository.

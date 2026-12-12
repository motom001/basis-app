# @basis-app/packages

The package manager on the server, shared by Ablago, DomusVox, laserlog and CustosHome (ADR 0002). Its pages live in `@basis-app/workbench`.

This first version holds signed catalogues, their sources and the publisher rules. Install, update and remove with a preview, the update check, the offline bundle, the WebAssembly runner and the registry tools follow.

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
- `catalogue.sig` holds an Ed25519 signature over the exact bytes of the catalogue. Only `node:crypto` checks it.
- The official catalogue is official only when signed by one of the app's project keys (`AppInfo.catalogueKeys`, built into the app, never from settings). Unsigned, not valid or not fetchable: the origin must be confirmed.
- Further catalogues are added by address. If one publishes `catalogue.key`, the admin confirms its fingerprint first. A new key counts only when `catalogue.key.sig` signs it with the previous key; otherwise the catalogue is locked until an admin confirms the new key.
- A signed catalogue older than the newest one seen from the same address is refused.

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

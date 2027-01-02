# basis-app package ABI 1

How a package's WebAssembly code talks to the app. Compatible with Ablago's "DMS-Paket-ABI 1": Ablago's packages run unchanged (host module `dms` with the German names, exports `dms_puffer`, `dms_ereignis`, `dms_aktion`).

## Module

- Built for `wasm32-wasi` (wasi-sdk) as a reactor, with `-Wl,--import-memory`. The memory is imported as `env.memory`; the runner sets its upper limit. A module with its own memory is refused, and so are shared or 64-bit memory. Tables need a maximum (wasi-sdk sets it), 100,000 entries together at most. Of the extensions, vectors (SIMD) and C++ exceptions work, GC types do not.
- Imports only from `env` (only `memory`), `wasi_snapshot_preview1` and the host module `basis`. Anything else is refused before the module runs.
- WASI is minimal: no file system (no preopened directories, `path_*` answer `ENOTCAPABLE`), no network (`sock_*` answer `ENOTCAPABLE`), no arguments, no environment. Clocks and random numbers work. stdout and stderr go line by line to the package's log, at most 200 lines of 2,000 characters per call.

## Exports

| Export                     | Ablago         | Meaning                                                                     |
| -------------------------- | -------------- | --------------------------------------------------------------------------- |
| `buffer(length) → pointer` | `dms_puffer`   | room for the input; the runner writes the JSON of the event or action there |
| `event(pointer, length)`   | `dms_ereignis` | handles an event of the app; returns 0 or an error code                     |
| `action(pointer, length)`  | `dms_aktion`   | optional: handles an action a person started                                |
| `_initialize()`            |                | optional: called once before the call (reactor model of wasi-sdk)           |

The code kit (`kit/`, `kit.h`) brings these exports, the functions of the host module below and what nearly every package needs around them, for C and C++.

Every call runs in a fresh worker thread with limits on memory (default 256 MB) and time (default 120 s). An endless loop ends at the time limit.

## Host module `basis`

All pointers and lengths are `i32` into the imported memory. Requests that return data keep it as "the answer"; read it with `answer_length` and `answer_read`.

| Function                                              | Ablago               | Returns                                                                                           |
| ----------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------- |
| `api(json_ptr, json_len)`                             | `api`                | HTTP status; a call of the app's API, done by the package's service account                       |
| `api_binary(json_ptr, json_len, body_ptr, body_len)`  | `api_binaer`         | as `api`, with a binary body                                                                      |
| `net(json_ptr, json_len, body_ptr, body_len)`         | `netz`               | HTTP status; only to hosts named in the manifest and confirmed                                    |
| `net_stream(json_ptr, json_len, body_ptr, body_len)`  | `netz_strom`         | HTTP status; the body is then read piece by piece                                                 |
| `net_next()`                                          | `netz_weiter`        | length of the next piece, 0 at the end, < 0 on an error                                           |
| `net_header(name_ptr, name_len)`                      | `netz_kopf`          | length of that header of the last `net` answer (not `Set-Cookie`), or -1; the value is the answer |
| `net_ws(json_ptr, json_len, body_ptr, body_len)`      |                      | 101 when open; a WebSocket snapshot, the messages as JSON in the answer                           |
| `net_tls(json_ptr, json_len, body_ptr, body_len)`     |                      | 200 when open; a TLS snapshot, the bytes the service sent in the answer                           |
| `net_open(json_ptr, json_len)`                        |                      | 200 when open; the one connection of the call, plain TCP or TLS                                   |
| `net_send(ptr, len)`                                  |                      | 0 when the bytes are out, < 0 on an error                                                         |
| `net_receive(ms)`                                     |                      | length of what came, 0 if nothing came within `ms`, < 0 when the connection is over               |
| `part(ptr, len)`                                      | `teil`               | 0; hands a part of the answer to the app while it is being written                                |
| `file(name_ptr, name_len)`                            | `datei`              | length of a file the event hands over, or -1                                                      |
| `answer_length()`                                     | `antwort_laenge`     | length of the answer                                                                              |
| `answer_read(ptr, max)`                               | `antwort_lesen`      | bytes copied                                                                                      |
| `result(ptr, len)`                                    | `ergebnis`           | 0; sets the result of the call (at most 64,000 characters)                                        |
| `log(level, ptr, len)`                                | `log`                | 0; a line in the package's log, 1,000 per call                                                    |
| `store_read(key_ptr, key_len)`                        | `speicher_lesen`     | length of the stored value, or -1                                                                 |
| `store_write(key_ptr, key_len, value_ptr, value_len)` | `speicher_schreiben` | 0, or -1                                                                                          |

The JSON of `net` is `{"url": "...", "method": "GET", "headers": {...}}` (Ablago: `methode`, `kopf`). Headers `Host`, `Cookie`, `Content-Length`, `Transfer-Encoding` and `Connection` are dropped. An encoded slash (`%2F`, `%5C`) in the path is refused with -2, except at a confirmed address without a path of its own (`http://192.0.2.20:18083`), where every path is allowed anyway. Cookies a service sets with `Set-Cookie` are kept by the runner for the rest of the same call and sent back to the same origin, as a browser keeps a session (a login, then the request it unlocks); the module never sees them, and they end with the call. The JSON of `api` is `{"method": "GET", "path": "/...", "body": ..., "type": "..."}` (Ablago: `methode`, `pfad`, `typ`); the app decides which paths exist. A confirmed HTTPS service address in the home network often shows a self-signed certificate: the app pins its SHA-256 fingerprint (`RunnablePackage.pinned`, origin → fingerprint, shown first with `probeCertificate(url)`; in the Workbench the admin checks and trusts it in the package's Settings tab, `PackageManager.certificate` and `pinCertificate`; a changed address must be confirmed again), and then only exactly that certificate is accepted there; a different one refuses the call with status -2 and names the new fingerprint. `store_*` keep at most 1,000 keys of up to 200 characters, each value up to 1 MB.

Which events and actions there are is up to the app; the runner knows none of them.

### WebSocket snapshot

Some home services speak no plain HTTP but push what they know over a WebSocket (Zigbee2MQTT, for example). `net_ws` reads such a service once: it opens `ws://` or `wss://` (checked exactly like `http://` and `https://`: only confirmed addresses or HTTPS addresses of the manifest, pinned certificates included), sends the body once as a text message if there is one, collects the text messages the service sends until it is quiet, and closes:

```json
{
  "url": "ws://192.0.2.20:8080/api",
  "headers": { "Authorization": "…" },
  "quiet_ms": 500,
  "max_ms": 10000
}
```

Some services want a sign-in message before a request (Home Assistant: `auth`, then commands). `send` lists further text messages, at most 50, sent in order right after the body; the service reads them one after the other. `replies` ends the snapshot as soon as that many messages have come, so a package that knows how many answers it waits for need not wait for the quiet time:

```json
{
  "url": "ws://192.0.2.30:8123/api/websocket",
  "send": ["{\"id\":1,\"type\":\"config/entity_registry/list\"}"],
  "replies": 3,
  "max_ms": 20000
}
```

`quiet_ms` (default 500) ends the snapshot after so long without a message, `max_ms` (default 10,000, at most 30,000) ends it in any case. The status is 101 when it was open; the answer is `{"messages": ["…"], "close": 4401 | null, "reason": "…"}`, with the close code and reason if the service closed it. Binary messages are not kept; together the messages may hold 10 MB like an answer of `net`. Errors as for `net`: -1 bad request, -2 refused, -3 too large, -4 not opened. The log names the method `WS` and the host only. A package that sends something with the body may change the service: such a tool is kind `write`.

### TLS snapshot

Some home devices speak a binary protocol over plain TLS, without HTTP (Google Cast on port 8009, for example). `net_tls` reads such a device once: it opens `tls://host:port` (checked exactly like `https://host:port`: only confirmed addresses or HTTPS addresses of the manifest), sends the body once as it is, collects the bytes the device sends until it is quiet, and closes:

```json
{
  "url": "tls://192.0.2.40:8009",
  "certificate": "any",
  "quiet_ms": 300,
  "max_ms": 5000
}
```

The certificate must be the pinned one of that address, or else one a public CA signed for the host name. `"certificate": "any"` accepts any certificate, and only for addresses the admin confirmed: for devices whose self-signed certificate changes by itself (Cast devices make a new one every few days), so it cannot be pinned. The connection is then encrypted but not authenticated; a package should use it to read, and say so in its README.

`quiet_ms` (default 300) ends the snapshot after so long without new bytes, `max_ms` (default 5,000, at most 30,000) ends it in any case. The status is 200 when it was open; the answer is the bytes as they came, at most 10 MB like an answer of `net`. Framing the messages is up to the package. Errors as for `net`: -1 bad request, -2 refused (also a changed pinned certificate), -3 too large, -4 not opened. The log names the method `TLS` and the host only. A package that sends a command with the body may change the device: such a tool is kind `write`.

### Connection

A snapshot sends once and listens. Some protocols go back and forth: MQTT confirms a sign-in before it takes messages, and each message on its own. For them a call may hold one open connection:

```json
{ "url": "tcp://192.0.2.50:1883", "max_ms": 5000 }
```

- `net_open` opens `tls://host:port`, checked exactly like `https://host:port` with its certificate as for `net_tls` (`"certificate": "any"` included), or `tcp://host:port`, checked like `http://host:port`, so only an address the admin confirmed. In the settings the address stands as `http://…` or `https://…`. `max_ms` (default 5,000, at most 30,000) is the time to open it.
- `net_send` sends bytes as they are and returns once they are out.
- `net_receive` returns at once when something has come, otherwise it waits up to `ms` (at most 30,000). It gives the length of everything that came since the last time; read it with `answer_read`. Framing the messages is up to the package. When the service closes, what is left comes first, then -4.

A call has one such connection at a time: opening another closes the one before, and the end of the call closes it, too. What was sent still goes out. It may receive 10 MB in all. Errors as for `net`: -1 bad request or no connection, -2 refused (also a changed pinned certificate), -3 too large, -4 not opened or over; the text says why. The log names the method `TCP` or `TLS`, the host and the bytes. Over plain TCP everything, a password too, can be read on the way; a package offers TLS where the service has it. A package that changes something over the connection does so in a tool of kind `write`, and its preview sends nothing.

## Test modules

`test-modules/` holds small made-up modules in C (echo, an API call, a refused import, an endless loop, too much memory). The workflow "Runner modules" builds them with the WASI SDK 25 (`wasi-sdk.sh` checks its checksum) together with those of the code kit (`test-modules/kit/`) and runs `src/runner/wasi-sdk.test.ts` and `src/runner/kit.test.ts` against them:

```sh
sdk=$(packages/packages/scripts/wasi-sdk.sh)
packages/packages/test-modules/build.sh "$sdk" /tmp/modules
WASI_TEST_MODULES=/tmp/modules npx vitest run --project packages packages/packages/src/runner/{wasi-sdk,kit}.test.ts
```

## Test on a sample file

A package may name in its manifest what an admin may try on a sample file (`code.test`, Ablago's `code.ausprobieren`):

```yaml
code:
  module: code/main.wasm
  events: [document.added]
  test:
    event: document.added # or `action: clean` with `actions: true`
    fileTypes: [application/pdf, image/*]
    help: Shows which pages count as blank.
    de:
      help: Zeigt, welche Seiten als leer gelten.
```

The runner calls the event or action as usual, with `"test": true`, `"file": "<name>"` and `"settings"` (the values in the form, even unsaved) in the JSON; `file(name)` gives the sample. The call is read-only: `api` answers only GET (other methods 403), `store_write` keeps its values for this call only. The result may be JSON that the Workbench shows:

```json
{
  "notes": [{ "page": 2, "text": "blank, removed" }],
  "files": [{ "name": "clean.pdf", "type": "application/pdf", "data": "<base64>" }]
}
```

`notes` are lines (with an optional page), `files` are files the package made, to view or download; both are thrown away afterwards. `basis-registry check` refuses an event that is not in `code.events`, an action without `code.actions: true`, both or neither, and file types that are not like `application/pdf` or `image/*` (1 to 20).

## Settings

A package describes its settings under `code.settings`; the app shows them as a form in the Settings tab, checks and stores them (secrets sealed with the app's key) and adds the values to every call as `"settings"` in the JSON:

```yaml
code:
  module: code/main.wasm
  events: [day.started]
  addresses: [server]
  settings:
    - {
        key: place,
        name: Place,
        de: { name: Ort },
        type: text,
        required: true,
        example: Musterstadt,
      }
    - {
        key: days,
        name: Days ahead,
        de: { name: Tage voraus },
        type: number,
        min: 1,
        max: 7,
        step: 1,
        default: 3,
      }
    - {
        key: unit,
        name: Unit,
        type: choice,
        options: [{ value: c, label: "°C" }, { value: f, label: "°F" }],
      }
    - { key: api_key, name: Key of the service, type: secret }
    - {
        key: server,
        name: Server in the home network,
        type: address,
        example: "http://192.0.2.10:8080",
      }
```

Types: `text`, `multiline`, `number`, `yesno`, `date`, `choice`, `multichoice`, `secret`, `address`, `ranges` (private address ranges of the home network, like `192.168.1.0/24, fd00::/8`: each must lie wholly in a private block, so `192.168.0.0/8` is refused with the hint `192.168.0.0/16`; the form shows one row per range with its hosts from–to and how many, and offers the networks the app knows to pick with one tap (option `networks` of the package manager); the package gets the ranges as one text, joined by `, `). Rules: `required`, `default` (not for secrets), `options`, `min`/`max`/`step`, `minLength`/`maxLength`, `pattern` with `message`, `example`, `link` (where to get the value: a web address, or one that starts with an address setting such as `{address}/account/interfaces`; shown under the help), and `de.name`, `de.help`, `de.message`. At most 40 fields. A setting named in `code.addresses` must be of type `address`; its value counts as confirmed by the admin, so `net` may reach it, also in the home network. A secret is never shown again and never written to a log or the history.

A package **without code** may bring settings too, as a top-level `settings` list with the same fields: its contents are read by the app (for example CustosHome's pass-through to another MCP server, which needs an address and a token), and the app gets the values, secrets opened, through `PackageManager.settingValues(id)`; `onSettings(listener)` tells it when they were saved. A package with code keeps its settings under `code.settings`; both at once is refused.

### Choosing from a list

A setting of type `multiline` that holds one entry per line says `lookup: true` when the package can say which entries there are: the repositories a token reaches, the shares of a NAS. The form then offers "Choose from a list": a table with check marks, search and filters, and typing by hand stays possible. Nothing is ticked by itself. What is entered but not in the list stays visible.

```yaml
settings:
  - { key: token, name: Token, type: secret, required: true }
  - { key: repos, name: Repositories, type: multiline, required: true, lookup: true }
```

**Everything by default:** when an empty value means all the package can reach, `lookup` names that choice, and the setting is not `required`. The form then shows that name as a switch above the table; on, it saves the empty value. The package itself finds out what "all" is with each call.

```yaml
lookup:
  all: All repositories of the token
  de: { all: Alle Repositorys des Tokens }
```

**Everything as a clear choice:** when an empty value means nothing, for example because each entry is a permission, `lookupAll` beside `lookup: true` names the line that means everything. The same switch then saves that line, and the module has to understand it. `lookupAll` is a key of its own, so that an app that does not know it never shows "all" for an empty value.

```yaml
lookup: true
lookupAll:
  value: "*"
  name: All records, also future ones
  de: { name: "Alle Einträge, auch künftige" }
```

The module gets the action `lookup`, with the values as they stand in the form, also before the first save. A secret left empty is the stored one; required settings may still be missing:

```json
{ "action": "lookup", "setting": "repos", "settings": { "token": "…" } }
```

It answers with `result`:

```json
{
  "entries": [
    {
      "value": "example-owner/example-app",
      "note": "private",
      "de": { "note": "privat" },
      "also": "https://git.example/example-owner/example-app"
    }
  ],
  "max": 50,
  "more": false,
  "hint": "Archived repositories are left out.",
  "de": { "hint": "Archivierte Repositorys fehlen hier." }
}
```

- `value` is the line as the setting holds it, without commas, semicolons and line breaks, which part entries. `also` is another way to write the same entry by hand. `note` stands behind it, `hint` under the list.
- `columns` (up to 6) names the columns of the table, and every entry then brings as many `cells`. The first column names the entry; an empty cell there stands for `value`, which keeps a long list short. `filter: true` offers the values of the column as a filter; `tags: true` shows short words as tags, several parted by a comma. `de.words` of a column says its cells in German. Without `columns` the table shows `value` and `note`; keep `note` also with them, because an app that does not know columns shows it.

  ```json
  {
    "columns": [
      { "name": "Name" },
      { "name": "Type", "de": { "name": "Art" }, "filter": true, "tags": true },
      { "name": "State", "de": { "name": "Zustand", "words": { "fixed": "fest" } }, "tags": true }
    ],
    "entries": [
      {
        "value": "A home.example.org",
        "note": "192.0.2.20",
        "cells": ["home.example.org", "A", "fixed"]
      }
    ]
  }
  ```

- `max`: at most so many may be chosen. `more: true`: there are more than the list holds (at most 2,000).
- No list: `{ "text": "The token is not accepted.", "failed": true, "de": { "text": "…" } }`; the form shows the text.

The call runs like a test on a sample file: `store_write` keeps nothing, one line "tried out" goes into the history, and a refused token does not count towards switching the connection off. `net` reaches the addresses of the manifest and the **saved** service addresses, not one that is only typed in. Of a list only the package, the setting and whether it worked go into the log. An app older than this ignores `lookup` and shows the plain field.

`PackageRunner`: `lookUp(id, setting, values, instance)`. Only for packages with code.

### Pairing by a button on the device

Some devices hand out a key only shortly after somebody pressed a button on them (Philips Hue Bridge, Nanoleaf …). `code.pairing` describes how, and the settings page leads through it: type the address, press the button, "I pressed it". The app sends the request itself, seals the key and never shows it; the module is not called.

```yaml
code:
  addresses: [address]
  settings:
    - { key: address, name: Address, type: address, required: true }
    - { key: app_key, name: Key, type: secret, required: true }
  pairing:
    address: address # the address setting, one of code.addresses
    key: app_key # the secret setting the key goes into
    press: Press the round button on top of the bridge. # up to 300 characters, German needed too
    device: The last six characters are printed on its bottom. # optional: where to find its number
    de: { press: Drück den runden Knopf oben auf der Bridge., device: … }
    authorities: | # optional: certificates (PEM) of the maker's authorities
      -----BEGIN CERTIFICATE-----
      …
    request: { method: POST, path: /api, body: { devicetype: "demo#app" } } # POST by default; body as JSON
    answer:
      key: /0/success/username # JSON pointer to the key
      waiting: { pointer: /0/error/type, equals: 101 } # "not pressed yet"; or { status: 403 }
```

- **The address** may be typed bare (`192.0.2.10`): `https` with `authorities`, else `http`. Only scheme, host and port are kept.
- **The certificate** is never skipped. One that an authority of the package signed counts without a question (the host name does not matter: a device at home carries its number), without `authorities` one of a public authority. Any other one needs a clear yes of the admin, with the number in the certificate (common name), `device` and the fingerprint to compare. The certificate is then pinned like any confirmed one, and the request goes out only over a connection with exactly it.
- The other required settings must be filled in first; address and key by hand stay possible, folded below.

`PackageManager`: `pairingDevice(id, address, instance)` looks at the device and sends nothing, `pair(id, { address, fingerprint, confirmed, values }, by, instance)` fetches the key and saves, or answers `waiting`. Not for instances of users. An app older than this ignores `code.pairing` and shows the plain fields.

## Several instances (ADR 0004)

A package for a kind of device (wallbox, printer, TV) says `instances: many` under `code` (a package without code: top-level `instances`). The admin then adds as many instances as there are devices, each with a name and its own values of the same `settings`; secrets are sealed per instance. The first one of a package that says nothing (`one`), or that works without settings, is `default`; its settings keep the store key of before. A package with a required setting without a default has no instance until the admin adds one: it offers no tools, gets no events and is not called, so it never has to answer that its address is missing.

- Every call of such a package carries `"instance": { "id": "garage", "name": "Garage" }` and the `settings` of that instance. Its `net` reaches only the addresses confirmed in that instance's settings.
- An event goes to every instance, one call each. An action or tool names one; without a name the first one answers.
- A tool gets the input `instance` (the ids, required when there are several). The app takes it out of `input` before the call, so the module sees its own input only. For rights, rules and the log a call is `<package>.@<instance>.<tool>`.
- The short name (`garage`) comes from the first name and never changes; a new name changes only `name`. Removing an instance deletes its settings; the last one cannot be removed.

`PackageManager`: `instances(id)`, `addInstance(id, name, by)`, `renameInstance(id, instance, name, by)`, `removeInstance(id, instance, by)`; `settings`, `saveSettings`, `certificate`, `pinCertificate` and `settingValues` take the instance as their last argument (default `default`).

## MCP tools

A package lists tools for AI assistants under `code.tools` of its manifest:

```yaml
code:
  module: code/main.wasm
  addresses: [proxy]
  tools:
    - name: containers.list # inside the package; the app offers it as docker.containers.list
      title: List containers
      de: { title: Container auflisten }
      description: Lists the containers with name, image and state.
      kind: read # or write
      input: { type: object, properties: { all: { type: boolean } } }
    - name: containers.restart
      title: Restart a container
      de: { title: Container neu starten }
      description: Restarts one container.
      kind: write
      rights: [X] # what a call needs; without it C, U, D and X
      input: { type: object, properties: { name: { type: string } }, required: [name] }
    - name: network.scan
      title: Search the network for devices
      de: { title: Netzwerk nach Geräten durchsuchen }
      description: Looks for devices in the home network.
      kind: read
      assistant: none # locked for AI assistants until an admin allows it
```

The app calls a tool as the action `tool`, so the module needs the export `action`:

```json
{
  "action": "tool",
  "tool": "containers.list",
  "input": { "all": true },
  "preview": false,
  "settings": { "proxy": "http://socket-proxy:2375" }
}
```

- `preview: true` comes only for a write tool, before the person confirmed. The module then describes what it would do and changes nothing; the host answers `api` with GET only and keeps `store_write` inside the call.
- The answer, through `result`: plain text, or JSON `{ "text": "…", "data": { … } }`. A non-zero return code is a failed tool; its message goes to the package's history and the app's log, never to the assistant.
- An answer that says why the tool could not do its job (a refusal, a device that is not reachable, an input the service does not take) carries `"failed": true`: `{ "text": "…", "failed": true }`. The assistant still reads the text, now marked as an error (`isError`), and "Test connection" shows it red instead of green. The log and Workbench → Calls count the call as failed. The history of the package does too when the tool got no input, with the first line of the text as the reason, since then it lies with the connection; with an input it only notes that it was not done, without the text. Apps that do not know the field ignore it.
- The input is checked against `input` before the call; a write tool must not name an input `confirmation` (the app adds it). Settings, secrets included, come only in `settings`, never in the input or the answer.
- `level` (optional): the default level when no person or role sets one, `none`, `read`, `confirm` or `write`; without it `read` for read tools and `confirm` for write tools.
- `assistant` (optional): the default level when an AI assistant calls the tool, `none`, `read` or `confirm`. For tools that reach far (a network scan, a TLS or DNS check of many addresses): they start locked for AI assistants, while people still use them in the browser. It caps what an AI assistant inherits from a package or group row, the column of new AI assistants or the app's default; an admin lifts it by choosing a level on the tool's own row in the column of one AI assistant (or of new ones) under Rights. API keys and system accounts are not AI assistants. Without it, the default of people holds. The install preview, the package page and the catalogue say "locked for AI assistants until you allow it".
- `rights` (optional): what a call needs, of C create, R read, U update, D delete and X execute (switch, start, restart), so that each can be allowed on its own.
  - A list holds for every call, which needs all of it: `rights: [X]`.
  - A tool with several actions says it by a required input with an `enum` of texts, one list for each value: `rights: { by: action, values: { rename: [U], save: [C, U], remove: [D] } }`.
  - Without it a read tool needs R, a write tool all of C, U, D and X. The same holds for a write tool that says it unclearly, for a value without a list, and in an app that does not know what is written there: the package still loads, only stricter. The check of the registry reports what is unclear.
  - A read tool can only say `[R]`. A write tool needs at least one of C, U, D and X; with `by`, a value that only reads may say `[R]`.
  - When an update says something else, a call needs both, the old and the new, until an admin accepts it under Rights. An update never allows more by itself. A write tool that turns into a read tool needs a new confirmation of the package.
- Names: lower case, digits and `_`, at most three parts joined by dots; the app puts the package id in front, so the groups are rows of the rights matrix. A new write tool in an update needs a new confirmation.

# ADR 0004: Several instances of one package

**English** · [Deutsch](0004-package-instances.de.md)

- **Status:** accepted, built: Workbench → Build → Connections (showcase)
- **Date:** 2026-12-13
- **Issue:** #233; instances of users: #396
- **Builds on:** #176 (package settings), #192 (MCP tools of a package), #193 (confirmed addresses), ADR 0003 (rights from rules)

![Instances of a wallbox package](../screenshots/workbench/instances-en.png)

## Context

A package is installed once and has one set of settings. A home often has several devices of one kind: two wallboxes, three printers, a TV in every room, a few cameras. Today packages work around it on their own: google_cast and printer offer `address_2` and `address_3`, Reolink reads several cameras only through the channels of one NVR. That ends at three devices, mixes the settings of different devices in one form, and the assistant and the rights cannot tell the devices apart.

Thomas wants to install a package once and then add as many connections as he has devices, each with a name, an address and its own user and password.

basis-app stays lean: the change is generic and small. It helps Ablago (several mailboxes to import from) as much as CustosHome; nothing in it knows about devices.

## Decision

### 1. An installation has instances; the package says whether it wants more than one

- The manifest gets `code.instances: "one" | "many"` (default `"one"`; packages without code: top-level `instances`). A Docker socket stays `"one"`, a wallbox says `"many"`.
- An **instance** is `{ id, name, created, by }`. `name` is free text ("Garage"); `id` is a slug made from the first name (`garage`), unique within the package and **never changed**, so rules and logs keep pointing at it when the name changes.
- An installed package that works without settings has at least one instance; one that needs settings has none until a person adds it (§6b). A package installed today becomes one instance `default` with its current settings: no migration step for the person, the store key moves once at start-up. When `default` was never saved, the first instance an admin adds replaces it (#296), so no unset instance stays next to the one in use.
- At most 50 instances per package (a limit in code, like `SETTINGS_MAX`).

### 2. Settings belong to the instance

- The fields stay those of `code.settings` (#176); the values are stored per instance under `packages.settings.<package>/<instance>`. Secrets are sealed per instance exactly as today, and an empty secret keeps the stored one.
- `code.addresses` and the confirmed certificates (#193) are per instance as well. A call of an instance may only reach the addresses of **that** instance, not those of its siblings.
- Package-wide settings (the same polling interval for all wallboxes) are not part of step 1.

### 3. The package gets the instance with every call

The call keeps its shape and gains one field: `{ "action": "tool", "tool": "status", "input": {…}, "settings": {…the instance's…}, "instance": { "id": "garage", "name": "Garage" } }`. Packages that know nothing of instances keep working unchanged: they see their settings as before. An event (Ablago) is delivered once per instance.

### 4. One tool for the assistant, with an `instance` parameter

- The MCP name stays `<package>.<tool>` (`wallbox.status`). For a package with more than one instance, the app adds a required input `instance` whose `enum` holds the ids the connected app may read, and names them in the description (`garage: Garage, carport: Carport`). With exactly one visible instance the parameter is optional.
- So `tools/list` does not grow with the number of devices, and the assistant can still say "the wallbox in the garage".
- The alternative, one tool per instance (`wallbox.garage.status`), was rejected: twenty tools per package times five devices floods the context of the assistant, and a new device would change the tool list of every connected app.

### 5. Rights and rules: the instance is a segment of the path

- For rights, logs and rules a call is addressed as `<package>.@<instance>.<tool>`: `wallbox.@garage.status`, `wallbox.@carport.sessions.list`. A segment starting with `@` can never be a tool or group name (those start with a letter), so nothing clashes.
- The rule engine of ADR 0003 needs nothing new: `tool in wallbox.@garage` matches by the prefix it already uses, `tool in wallbox` still means every instance. Rule sets stay per package (per system), not per instance.
- The matrix shows instances as a group between system and tools. A package with one instance shows no extra row.
- `authorize` is asked with the full path; the `instance` enum in `tools/list` is filtered by it, so an app sees only the instances it may read, and a tool with no visible instance is not listed at all.

### 6. Package page

A package with `"many"` uses the three columns of the Workbench: navigation on the left, its **instances** in the middle (name, short name, address, state of the last call, **+ Instance** on the line of the heading), and on the right the chosen instance: its settings (name, then the package's own form), a test, remove, the tool as the assistant sees it, its rows of the rights matrix and its log. Without a chosen instance the right column shows the package with all instances. Removing an instance deletes its settings and sealed secrets after a confirmation; rules that name it stay and are marked "connection removed" on the read rules page.

### 6a. Every connection in one place, and a test

Added after the first build, at Thomas's wish:

- **Connections** lists every installed package that connects to something: those that allow several, and those with settings. A package that allows only one shows its default instance there, with the same settings as on its page; "+ Connection" for it says that it allows only one and opens that one. The list has a search (connection, short name, package) and stands by state: what needs something first, with its reason, then what works, then what is disabled. The packages stand below “Connections” in the navigation with the number of their connections (#656): one connection opens directly, several show the list with only that package, none leads to “New connection”.
- The **Connections** tab of a package lists its connections and offers "+ Connection" with the package filled in, when the app says where Connections are (`connectionHref` of `PackagePage`). It looks the same for every package with settings (#408): one that allows only one lists that one (`@default`) the same way, without "+ Connection", and its form is on the connection's page. Without `connectionHref` the tab keeps the form.
- **Test connection** under the saved settings, of a package and of every connection: the package calls its first read tool that needs no input, with the saved settings (`PackageRunner.checkConnection`, `POST …/check`). Read tools change nothing; the call is logged like any other. A package without such a tool says so.

- Every connection in the lists carries a **mark**: ✓ _works_ (its last call worked), ✎ _to do_ (required settings missing, never called, or changed since the last call) and ✕ _failed_ (its last call failed). The reason is in the tooltip and read out with the mark. The server works it out per connection from the settings and the call lines of the package (`connectionState`); a save or a test on the connection page loads the list again.
- **Disable** on the page of a connection (#653) puts it aside for a while, **Enable again** brings it back; both take one click and ask nothing. Address, access, name, rules and history stay (`PackageInstance.disabled` says since when and by whom). Meanwhile the runner offers no tools of it, no call, test or event reaches the device, also after a restart, and the other connections of the package go on. Its mark is ⏸ _disabled_ in grey: on purpose, unlike ⏻ _switched off_, which a connection does by itself after its device refused it again and again (#325). An app that connects with the settings of a package without code itself hears of both steps through `onSettings` and leaves a disabled connection alone.

### 6b. No connection until somebody adds one

Added with #657, at Thomas's wish: a fresh package showed a connection nobody had made, with a state and calls marked "fine", and the last connection could not be removed.

- **Needs settings** means: a required setting without a default (`needsSettings`). Such a package has no instance after the install; `instances()` is empty, and `GET …/instances` says `needsSettings: true`. Its page says so and offers **+ Connection**, also for a package that allows only one.
- A connection exists once a person added it, gave it a name or saved settings. So everything set up before stays, half set up ones too; only the untouched `default` is no longer shown.
- The last connection of such a package can be removed for good; the package stays installed. A package that works without settings (a mounted Docker socket, network checks) keeps its one instance, which can only be emptied.
- Without a connection the runner offers no tools of the package and calls nothing. A test on a sample file still runs.
- The history counts an answer with `failed` (ABI) as a failed call when the tool got no input: then the reason lies with the connection. With an input it may be the input (no device of that name), so the call is only marked as not done and the connection keeps its mark.

### 7. Discovery and log

- A find from discovery (thread "Plan package discovery and network tools") names the package and suggested values keyed by the package's setting keys. Finds show in the overview, not in the list of instances; **Add as new instance** opens the form of a new instance filled in. An address already used by an instance counts as known. The link is the entry `new` of Connections with `?package=…&name=…&values=<JSON>` (`connectionPresetQuery`); the values stand in the settings form as an unsaved draft until the admin saves them.
- Packages and instances stay apart: the package says how to find a kind of device and how to deal with it, the instance says how to connect to one device.
- Every call and every change is logged with package **and** instance (`wallbox.@garage.status`); the History tab of a package names the connection of each entry and can show those of one connection only. Adding, renaming and removing an instance are entries in the package history.

### 8. Where the code lives

- `@basis-app/packages`: instances in the manager (store, start-up move, limits), the `instance` field of the call, addresses per instance, the `instance` parameter on the tools it hands out.
- `@basis-app/server`: only that tool paths may carry an `@` segment: `Rights.register` checks names with `/^[a-z][a-z0-9_.-]{0,63}$/` and has to allow `.@` before a segment. Rule sets already hang on the first segment (the system) and `tool` conditions already compare prefixes of the full path (#234).
- `@basis-app/workbench`: the Instances tab and the instance group in the matrix.
- CustosHome: the gateway passes the parameter through; google_cast and printer drop `address_2`/`address_3` and say `instances: many`. Reolink keeps its channels (a channel is part of one device); several NVRs become instances.

### 9. Instances of users

Added for #396, taken over from Ablago (motom001/dms#2163–#2166, concept `docs/konzept/529-kalender-caldav-paket.md` there), for a package that connects a person's own service: a calendar, music, notifications.

- `code.instances: "user"`: each user may have **one instance of their own**. It exists from the user's first save on (`saveUserSettings`) and has no default instance. Its short name is `u_` and 16 hex digits of a hash of the user id (`userInstanceId`), so no user name lands in rights paths, logs or the history; the history names the instance, never the user.
- **Only that user** sees and edits it (`userSettings`, `saveUserSettings`, `disconnectUser`). The admin's paths (`instances`, `settings`, `saveSettings`, `renameInstance`, `removeInstance`) never find it; the admin sees only who is connected and since when (`connectedUsers`), never values or addresses. The app disconnects a user it deletes or who may no longer use the package (`disconnectUser`).
- **An address the user enters:** a setting `type: address` with `scope: "public"`. Only `https://`, no credentials, query or fragment. A call of that instance may reach the host with its port and hosts of the same **registrable domain** with the same port (iCloud redirects to `p42-caldav.icloud.com`), after a built-in copy of the Public Suffix List (`scripts/public-suffix.mjs`); not for IP addresses and not under a private suffix (`github.io`). The target must be **public**, checked on every connect (`checkingLookup`), so a name cannot point at the home network later. Only for calls of that instance; the service addresses of the admin (`code.addresses`) are not allowed next to it.
- **Home network exceptions per host:** the admin may allow hosts (at most 20, without scheme and port) for a package (`setHomeHosts`), e.g. a calendar on the NAS. Only the exact host of a user's address may then be in the home network, still HTTPS with a certificate a CA signed; addresses of cloud metadata services stay closed.
- **Events and calls:** an event goes to each user's instance, as to each instance of `many`; none is called without its instance. **Tools** of such a package are not offered to assistants yet (not now).
- **Bundled calls:** `PackageRunner.request(package, instance, event, reason)` asks for one event of one instance; many requests in a row give one call, at the earliest two minutes after the last request, at most once per ten minutes, and at the latest ten minutes after the first (Ablago's times, `BUNDLE_TIMES`, changeable with `bundle`). The call carries the reasons (`reasons`). Kept in memory: after a restart the app asks again (Ablago: nightly).
- **Where:** `@basis-app/packages` (manifest, settings, manager, runner, network). The account menu of the Workbench shows the area a package describes (#396, second step).

## Consequences

- One package installation, any number of devices, each with its own sealed credentials; the assistant and the rights see them apart.
- The tool list stays as long as it is today.
- Packages need no change to keep working; to profit, they declare `"many"` and drop their numbered settings.
- One more word in the interface: it says **connection** (Verbindung), not "instance"; "instance" stays in code (`instance`) and in this ADR ([glossary](../glossary.md#word-connection), decision of 2026-12-13).

## Not now

Package-wide settings next to the instance settings; copying an instance; moving an instance to another package; instances of packages without code that bring no settings; per-instance tool levels other than through rules.

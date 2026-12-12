# Service accounts

**English** · [Deutsch](service-accounts.de.md)

Every package with code and every connected program that acts on its own works under its own **service account**. It is visible so that it is clear who is in the log – nobody can use it.

- **One per package:** installing a package with code creates its service account. It may only do what you confirmed when installing the package; an update sets the permissions to exactly what you confirmed for the new version. If the package is removed, its account goes with it; what it did stays in the log.
- **Not usable by people:** no password, no sign-in, no session, no second factor, no API key. A service account is never an administrator and can't be made one. It is not among the people and doesn't count as a user.
- **System accounts** in **Workbench → Users** are listed apart from the people, as a collapsed group. Its header names number and composition, e.g. **System accounts (3)** · 2 packages · 1 program, and shows anything unusual even when collapsed: **… paused** and **… with far-reaching permissions** (the package may change everything, or read everything and access the network as well – check at the package whether you want this).
- Each account shows its package, its permissions and when it was **last active**.

## Pause

**Pause** stops a package without removing it: its code doesn't run and its account can't do anything. Data and settings stay. **Resume** gives it back exactly the permissions confirmed at install; because it gives permissions back, you confirm your password first if you signed in a while ago.

## Log

Everything a package does is in the log under its service account, with the package. **Show in the log** on an account lists only what it did. Creating, changing permissions, pausing, resuming and removing a service account are in the log too, with who did it.

## For developers

`ServiceAccounts` (`@basis-app/server`) keeps the accounts in the store (`store.serviceAccounts`, SQLite table `service_accounts`). The install step of the package manager calls `createForPackage(packageId, rights, { name })` after the admin confirmed the rights, and `removeForPackage(packageId)` when the package goes. `actorFor(packageId)` gives the `Actor` (`via: "service"`, the account as `actor`, the package id as `viaId`) under which every call of the package runs; `authorize(actor, right)` allows only confirmed rights and never while paused. `Rights` gives a service account nothing on its own. For the runner of `@basis-app/packages`, pass `serviceAccounts.forRunner(api)` as its `accounts` port, where `api(actor, request)` runs the app's own routes as that actor. Pass `onPause(packageId)` to stop the package's code. The routes (`serviceAccountRoutes`) answer under `/api/service-accounts`.

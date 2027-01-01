# Manual

**English** · [Deutsch](README.de.md)

The manual for the people of an app (personas Sam and Lea): what a feature does, how to use it and what happens when something goes wrong. Most pages come from Ablago's manual, cut down to what `@basis-app/server` does; each app links them from its own manual and decides where the pages appear in its Workbench. Most pages end with a short part **For developers** (or **For the app**).

## Signing in and accounts

| Page                                                   | In short                                                                                                                                                                                                                      |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Passkeys](passkeys.md)                                | Sign in without a password through fingerprint, face or PIN, safe against fake sign-in pages. A passkey works as a way of its own, as second factor and for a fresh sign-in; only over HTTPS; admins can require them.        |
| [Sign-in through a provider (OpenID Connect)](oidc.md) | Sign in with the account of Entra ID, Google Workspace, Keycloak, Authentik or Authelia: what to set up at the provider, in the app, and what the app checks.                                                                 |
| [Sign in once for several apps](sso.md)                | Single sign-on for several apps of the family in one home: either every app trusts the same provider, or one app is the provider for the others. Each app still decides the rights.                                           |
| [Admin mode](admin-mode.md)                            | Even admins work day to day without admin rights and switch into administration on purpose: sign in again, a quiet line counts down, the mode ends after 15 minutes without activity. Who else is administering, and the log. |
| [API keys](api-keys.md)                                | Keys for scanners, scripts and home automation, made under **My account**: read only, read and write, or one tool only; never admin rights; optional expiry date; the first call.                                             |
| [Service accounts](service-accounts.md)                | Every package with code and every program acting on its own works under its own account, visible in the log, never usable by people. Listed apart under **Users**, can be paused.                                             |

## Data and safety

| Page                                                | In short                                                                                                                                                                                                       |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Backup and restore](backup.md)                     | The app backs up its database and files at the same point in time, encrypted, while people keep working. Back up now, schedule and retention, storage space, notices, test restore, restoring.                 |
| [Off-site backup](backup-offsite.md)                | A copy in another place against fire, theft or a disk failure (3-2-1 rule): how it works, the state per backup, retention, fetching a backup back, and deletion protection against ransomware.                 |
| [Encryption and the emergency sheet](encryption.md) | Secrets in the database are encrypted with a key kept in a separate file. The states of the key, changing it, restoring a backup made with another key, the emergency sheet and getting back in with its code. |
| [Recycle bin](recycle-bin.md)                       | What a person deletes goes to the recycle bin and is deleted for good after the retention. Everyone sees their own; admins see everything under **Workbench → Recycle bin**.                                   |

## Running the app

| Page                                           | In short                                                                                                                                                                                      |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [E-mail and address](mail.md)                  | The public address of the installation (used in links and as OAuth issuer) and sending e-mail: the easy way, notes per provider, what to do when sending fails.                               |
| [Log and log server](logging.md)               | How much the app writes into its log, in memory or on the disk and for how long, and sending it to a log server by Syslog.                                                                    |
| [Maintenance mode](maintenance.md)             | Before an update or restore: announce maintenance with a text and a start (stage 1), then everyone else is signed out (stage 2). Lock right now, the signal to other systems, switching off.  |
| [When the app cannot start](start-problems.md) | The page at the app's address says what keeps it from starting: data folder not writable, no right to leave root, disk full, database not reachable; with the steps that fix it.              |
| [Tours and tips](tours-and-tips.md)            | Tours show step by step where things are; tips say in one sentence what else you can do, one of them is the tip of the day. **Discover** lists them all; admins manage them in the Workbench. |

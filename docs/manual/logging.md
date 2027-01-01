# Log and log server

**English** · [Deutsch](logging.de.md)

The log says what the app did, step by step: start and stop, sign-ins, changes, packages, backups, warnings and errors. You need it when something did not work and you want to know what came before. You read it in the Workbench under **Maintenance → Log**; how it is kept you choose under **Settings → Logging**.

![Logging in the Workbench](../screenshots/workbench/logging-en.png)

## How much is written

- **Everything that happens** is the default and the best choice: after a fault you see the normal course before it too.
- **Only warnings and errors** or **only errors** make the log quiet, but it then no longer says what led to a fault.
- **Looking for a fault?** Switch on the debug mode in the log. For 24 hours the app also writes the detailed steps, such as every page that is read, then it stops by itself.

Passwords, tokens and keys are never in the log.

The page shows the lines in your language, and the search finds them that way. The output of the container, the log server and "Copy entry" always use the English line, so the same words help everyone who looks for a fault.

## In memory or on the disk

- **Only in memory:** the newest entries, at most 10,000. After a restart they are gone. Nothing is written to the app's data folder, which spares memory cards and lets disks sleep.
- **On the disk:** the log stays after a restart, in the folder `log` of the app's data. You choose how long it is kept and how much space it may take; when either is reached, the oldest entries go. Choosing memory again deletes these files.

**Keep for** holds for both. Entries name accounts and what they did, so keep them only as long as you need them.

In a container the app also writes every entry to its output, which Docker keeps in its own way. `docker logs` shows it, and the limits for it are set in Docker, not here.

## Sending to a log server

A log server collects the logs of many devices and apps in one place. Many NAS systems have one; the app speaks the standard **Syslog (RFC 5424)**.

1. Switch on receiving on the log server and note its address, port and way.
2. Under **Log server**, enter the same. The usual ports are 514 for UDP and TCP, 6514 for TLS.
3. **Send a test line** and look for "Test line of the log" on the log server.
4. **Save.**

| Way | Good for                                                                                     |
| --- | -------------------------------------------------------------------------------------------- |
| UDP | The simplest one, in your own network. Nobody notices when a line gets lost.                 |
| TCP | In your own network, when no line should get lost.                                           |
| TLS | Everywhere else: encrypted. The log server needs a certificate that the app's system trusts. |

When the log server is out of reach, the app runs on and keeps trying. Up to 1000 entries wait for it; after that the oldest are not sent any more, and the page says how many.

## For developers

What an app connects is in the [README of the Workbench](../../packages/workbench/README.md#log), and what belongs in the log in the [guide](../guides/build-an-app.md#what-belongs-in-the-log).

# Running {{name}} safely

**English** · [Deutsch](run-safely.de.md)

For the admin. This page says what {{name}} may do and what happens to the data, so that you can decide how to protect it. Lines in _italics_ are still to be filled in.

## What {{name}} may do

_What the app reads, changes and deletes, and in which other systems. One line per tool or package, with the rights it needs._

## Which data lies in it

Accounts, settings, the content and the errors people report (with their pictures) lie in the data folder (`{{prefix}}_DATA_DIR`), together with the server key. Whoever has this folder has everything.

_Which data people put in, and what of it is sensitive._

The log names accounts and what they did. It stays in memory, unless you choose the disk in the Workbench under **Settings → Logging**; then it lies in the folder `log` of the data folder. With a log server set there, every entry also goes to that machine: over UDP and TCP unencrypted, over TLS encrypted.

## How it is processed and where it goes

_What happens to the data, and who gets it: services on the internet, AI assistants, e-mail. If nothing leaves the app, say so._

## What you can take care of

- **First start.** Until somebody has set up {{name}}, whoever opens it first becomes its admin. Set it up right after the start, before you open it to the internet. Should somebody have been faster, stop it, delete the data folder and start again: nothing is in it yet.
- **Access from outside.** {{name}} cannot tell for sure whether somebody comes from your own network, so treat every way in as public. A reverse proxy with HTTPS or a VPN protects the way to the app; forwarding its port directly in the router sends passwords unencrypted.
- **Sign-in.** A second factor or a passkey protects an account even when its password is known to others.
- **Backup.** Back up the whole data folder, and keep one copy in a separate place. Try once whether you can restore it. The copy holds the server key too, so store it as carefully as the app itself.
- **Updates.** Security fixes come only in the newest version.

# Passkeys

**English** · [Deutsch](passkeys.de.md)

With a **passkey** (WebAuthn) someone signs in without a password: phone, computer or security key ask for fingerprint, face or PIN. Each passkey only works for the address of the app it was created under – a fake sign-in page cannot use it (protection against phishing). Everyone creates, names and removes their own passkeys under **My account → Passkeys** (`/account/passkeys`); several per person are possible. It comes from Ablago; `@basis-app/server` holds the logic, the routes and the pages.

A passkey is good for three ways:

- **A way of its own:** **Sign in with a passkey** on the sign-in page, without e-mail address and password. A passkey always requires confirmation on the device (PIN or biometrics) and therefore counts as a sign-in with all factors.
- **Second factor:** anyone who has set up two-factor sign-in can use the passkey instead of the code after the password. Code and recovery codes keep working.
- **Fresh sign-in:** before sensitive actions, instead of password and code.
- **Two-factor requirement:** a passkey for the public address fulfils it as well.

## Only over HTTPS

Passkeys only work when the app can be reached over **HTTPS** with a name (e.g. `https://app.example.org`, not via an IP address); for trying out also on `http://localhost`. The app uses its fixed public address for this; if there is none, the address the page was just called under. With a fixed address, requests through another address (an IP address, a second name) get "Please sign in via https://…" instead of a challenge.

**Address changed?** If the app gets a different name, existing passkeys no longer fit – that is intended, because exactly this protects against fake sites. Everyone then signs in with their password; under **My account → Passkeys** each old passkey shows which address it was for, and they add a new one.

## Requiring them

On the sign-in protection page an admin requires passkeys per role, like two-factor sign-in: **Require for everyone who may administer** and **Require for everyone else** (optional, required for admins, required for all). The requirement takes effect **at the next sign-in**: whoever has no passkey then first adds one and only continues afterwards; whoever is signed in right now keeps working and sees a notice. With the requirement, the passkey is needed as a **second step** when signing in with a password (with a code app the code works too), and nobody can remove their last passkey themselves.

**Only with a fixed HTTPS public address:** switching it on only works once the app has a public address starting with `https://`. The app always decides about the requirement by this address, never by the one someone happens to use – otherwise one could get in without a passkey via the IP address or a second name. If the address is removed while the requirement is on, it **keeps** applying: those affected only reach the page that says what is missing. Whoever looks after the sign-in protection can switch the requirement for admins off there at any time.

!!! warning "Without a code app there is no fallback"
Without the requirement, the password alone stays a fallback when the device is missing. With the requirement and without a code app, someone who loses their only passkey needs an admin. So recommend a second passkey (e.g. a security key) or additionally two-factor sign-in with recovery codes.

## Lost device, log, storage

- **Lost device:** sign in with the password and remove the passkey under **My account → Passkeys**. If that is not possible, an **admin resets** the person's passkeys (all of them; a sensitive action with fresh sign-in), and the [emergency access](../../packages/server/src/rescue/rescue.ts) removes them together with two-factor sign-in.
- **Sign-in protection:** failed attempts with a passkey count like wrong passwords for the blocks per account and per address. Every challenge is valid for five minutes and only once. For signing in without an e-mail address the app issues at most 20 per address (for IPv6 per /64 network) in five minutes; whoever floods only gets "too many requests" themselves.
- **Copied passkeys:** if a passkey reports a counter that does not increase, the app refuses and writes `passkey.counter` to the log. Adding, renaming, removing and every sign-in are logged there with account and passkey name – never keys or identifiers.
- **Storage:** for each passkey the app only stores the **public key**, name, counter and times. That is nothing secret: whoever reads the database cannot sign in with it. Passkeys are part of the backup and come back when restoring – at the same address they keep working.

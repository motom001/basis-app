# Admin mode

**English** · [Deutsch](admin-mode.de.md)

Day to day, even a person with admin rights works without these rights – they only see and do what a person may. They switch into administration deliberately. This keeps a slip or a stolen session in everyday use away from the configuration. It comes from Ablago; `@basis-app/server` holds the logic and the routes, the app shows the switch and the line.

## Switching on

1. User menu → **Administer …** (the app's name).
2. **Sign in again** – with password and, if set up, the two-factor code. If the sign-in was at most 10 minutes ago, the question is skipped.
3. At the top there is a narrow, quiet line: "Administration · 14 min left" with the button **End administration**. The minutes count down until the mode ends by itself after **15 minutes without activity**; every request extends it. Polling in the background does not.

The mode **ends** with **End administration** or after 15 minutes without activity. On the same day in the same session, **getting back in takes one click** ("Administer again") – but it still has to be chosen.

This day marker is tied to the session on the server, not to a cookie. It ends at midnight, on signing out and when the account is locked; the app also ends it on a password change, when two-factor sign-in changes and when the admin rights are taken away. While working on behalf of another person ("Sign in as …") there is no admin mode.

AI connections and API keys never carry admin rights, in the mode or not. The emergency access and the app itself are never affected.

## Who else is administering right now?

If other people are in admin mode at the same time, the app shows for example "Also in administration mode right now: Alex (since 10:42)" – all of them if there are several, never yourself. This lets you agree before two people change the same configuration. The note is **not a safeguard**. It disappears when the other person ends the mode or it expires. Nothing is recorded beyond the log.

## Log

Start (`admin-mode.on`, with how: fresh sign-in or one click again), end (`admin-mode.off`, with the reason) and expiry (`admin-mode.expired`) are in the log. Every request in the mode leaves an entry `admin-mode.request` with method and path (no contents, no query); repeated reads of the same path count once a minute.

## For the app

```ts
const adminMode = new AdminMode({ short: store.short, accounts: store.accounts, log });
accounts.onAccessEnded((id) => adminMode.forget(id));

// Everywhere the app asks who is acting:
const actor = await adminMode.effective(signedIn, { request });

// The routes see the actor as signed in:
chain(adminModeRoutes(adminMode, { authenticate: signedInActor, app: "Ablago" }), …);
```

`effective` hands back an admin outside the mode as a person, so `isAdmin`, rights and every check of the package see everyday rights without knowing about the mode. Routes: `GET /api/admin-mode` (status, line, others), `POST /api/admin-mode/on` (answers 403 `notFresh` with the address of the confirm page when a fresh sign-in is needed), `POST /api/admin-mode/off`.

# Sign-in through a provider (OpenID Connect)

**English** · [Deutsch](oidc.de.md)

Instead of with a password, people sign in with the account of an identity provider – such as **Microsoft Entra ID** (Microsoft 365), **Google Workspace**, **Keycloak**, **Authentik** or **Authelia**. A button such as **Sign in with company account** then appears on the sign-in page. The household or office keeps one password and one second factor for every app. The provider sees every sign-in (who, when) – it doesn't see your data. It comes from Ablago; `@basis-app/server` holds the logic and the routes, the app shows the settings in its Workbench.

## At the provider

Create an application (client) of type _Web_ at the provider:

- **Redirect URI**: shown in the settings, e.g. `https://app.example.org/signin/provider/callback`. It follows from the app's address.
- **Post-logout redirect URI**: the app's address with `/` at the end.
- **Scopes:** `openid`, `email`, `profile`.
- Note down **client ID** and **client secret**.

| Provider           | Provider address (issuer)                            | Notes                                                                                 |
| ------------------ | ---------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Microsoft Entra ID | `https://login.microsoftonline.com/<Tenant-ID>/v2.0` | Add the `groups` claim to the ID token for groups; a group is named by its object ID. |
| Google Workspace   | `https://accounts.google.com`                        | Google sends no groups: leave the admin group empty.                                  |
| Keycloak           | `https://<server>/realms/<realm>`                    | For groups add a "Group Membership" mapper with the claim name `groups`.              |
| Authentik          | `https://<server>/application/o/<application>/`      | Groups come in the claim `groups`.                                                    |
| Authelia           | `https://<server>`                                   | Groups come in the claim `groups` with the scope `groups`.                            |

Any other OpenID Connect provider works with the address its discovery document (`/.well-known/openid-configuration`) is under. The settings offer these presets with a short guide each.

## In the app

Under **Workbench → Sign-in protection → Sign-in through a provider** someone with full administration enters, after a fresh sign-in:

- **Address of the provider** (issuer),
- **Client ID**,
- **Client secret** – leave empty for public clients that have no secret; then PKCE alone protects the exchange. If one is already saved, an empty field leaves it unchanged; **Delete secret** removes it,
- **Text of the button** on the sign-in page.

Turn on **Offer sign-in through this provider**, save, and click **Check connection**: the app fetches the discovery document and the provider's keys. The client secret is stored encrypted with the server key.

- **Matching:** via the e-mail address – only one the provider has **confirmed** (`email_verified`). If no account has it, the app refuses – unless **Create an account for people who have none yet** is on; then an account is created with what is chosen under **New accounts**. Microsoft Entra ID confirms no address; with its preset the sign-in name (UPN) serves as the address.
- **Group that may administer** and **Field with the groups** (usually `groups`): if a group is set, the admin role follows the group at every sign-in: whoever is in the group gets it, whoever no longer belongs loses it. The last active admin keeps it. Empty: the admin role is given only in the app.
- **Only people who may administer still sign in with a password:** everyone else only signs in via the provider. Admins keep their password as emergency access in case the provider can't be reached.
- **Signing out here also signs out at the provider:** whoever signed in via the provider is also signed out there (if the provider offers this).
- **Second factor:** a second factor set up in the app is asked for after the provider too, and a requirement of the app (two-factor sign-in or passkey) holds for these sign-ins as well. If the provider already asks for a second factor, do not require another one in the app for the same people.

Every sign-in and refusal is in the log (`signin.provider`), new accounts and role changes too. If a sign-in fails, the page shows the reason as a fixed sentence (e.g. "The sign-in provider cannot be reached right now" or "There is no account for this provider account"); the details, such as the provider's message, are only in the log.

If someone who may sign in only through the provider enters the right password, the sign-in page says so ("This account signs in through the sign-in provider only") and offers the button; a wrong password gets the usual answer, so the page never tells whether an account exists.

## For developers

```ts
import { Oidc, oidcRoutes, pageRoutes, serverKeySecrets } from "@basis-app/server";

const oidc = new Oidc({
  settings: store.settings,
  short: store.short,
  secrets: serverKeySecrets(serverKey),
  accounts,
  findAccount: (email) => store.accounts.findByEmail(email),
  sessions,
  log,
});
const routes = chain(
  oidcRoutes(oidc, { site, authenticate, adminAreas, session, signOut }),
  pageRoutes({ site, flow, sessions, provider: oidc }),
);
```

With `provider` the server's sign-in pages show the button (linking to `/signin/provider`), refuse the password where **Only people who may administer still sign in with a password** says so (`SignInFlow.withPassword` with `passwordAllowed`), and `/signout` also signs out at the provider when that setting is on. The pages send `Referrer-Policy: same-origin`. Without `provider` the pages behave as before.

## What is checked

The app uses the authorization code flow with **PKCE** (S256), `state` and `nonce`; an open sign-in is valid for 10 minutes, only once and only in the browser that started it. It checks the **ID token** itself: the signature with the provider's keys (RS, PS, ES and EdDSA; never `none` or shared secrets), the issuer, the audience (and `azp` with several audiences), the expiry with one minute of tolerance and the `nonce`. The discovery document and the keys are kept for an hour; an unknown key makes the app fetch the keys once more (at most once a minute).

!!! tip "In your own network"
If the provider runs in the home network (e.g. Keycloak on the NAS), `http://` also works – but only for addresses in your own network: `localhost` and names without a dot, private IP addresses (`10.x`, `172.16–31.x`, `192.168.x`, `127.x`, `::1`, `fc…`/`fd…`, `fe80…`) and names ending in `.local`, `.lan`, `.internal` or `.home.arpa`. Everything else needs `https://`.

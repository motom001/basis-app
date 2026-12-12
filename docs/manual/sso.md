# Sign in once for several apps

**English** · [Deutsch](sso.de.md)

Several apps of the family can run in one home, for example a document archive and a home hub. With single sign-on a person signs in once and is known in every app, without a password per app. **Each app still decides what the person may do in it**: what another app says about the person (for example "is an admin") is only a hint the app maps to its own rights.

There are two ways (ADR 0001, decision 10). Choose one per home.

## Way 1: every app trusts the same sign-in provider

If the home already has an OpenID Connect provider (Authentik, Keycloak, Microsoft Entra ID …), set it up in every app as its sign-in provider (#39): same provider, one client per app. People are matched by their verified e-mail address; an admin group at the provider can give the admin role. This is the cheaper way when such a provider already exists. Nothing more is needed in the apps.

## Way 2: one app is the provider for the others

One installation – say the home hub at `https://hub.example.org` – signs people in for the others. Its connector sign-in (OAuth 2.1) then also speaks OpenID Connect:

| Address                             | What                                                  |
| ----------------------------------- | ----------------------------------------------------- |
| `/.well-known/openid-configuration` | Discovery: where everything is                        |
| `/oauth/authorize`, `/oauth/token`  | The sign-in itself (code flow with PKCE)              |
| `/oauth/jwks`                       | The public keys the ID tokens are signed with (ES256) |
| `/oauth/userinfo`                   | Name, e-mail address and role for an access token     |

### Set up

1. **On the providing app** (hub), as admin: add an app with a fixed client ID (connectors, `oauth.createFixedClient`). Name: the other app, e.g. "Documents". Return address: the other app's sign-in return address, e.g. `https://docs.example.org/signin/provider/callback`. Note the client ID and the secret (it is shown once).
2. Mark it as **App of this home** (`PUT /api/sso/apps/{id}`; the Workbench shows this switch once its page exists). Only apps set up this way can get an ID token; connectors that registered themselves (such as AI apps) never do.
3. **On the other app** (documents), as its sign-in provider: provider address `https://hub.example.org`, the client ID and secret from step 1. For admins to stay admins, enter `admin` as the admin group.
4. Sign in on the other app with "Sign in with …". The first time, the hub asks once whether the app may know who you are.

### What the other app learns

The ID token carries `sub` (the account's stable id on the hub), `email`, `email_verified`, `name`, `groups` (`["admin"]` for admins, otherwise empty) and `role`, together with `iss` (the hub's address), `aud` (the client ID), `exp` (10 minutes), `iat`, `auth_time` and the `nonce` the app sent. `userinfo` gives the same for the access token. Nothing else leaves the hub.

### Signing keys

The hub makes its signing key itself on first use. The private part is stored encrypted with the server key and is listed under Workbench → Encryption once the app registers `signingKeyKind`; a key change re-encrypts it. **Rotate key** (`POST /api/sso/keys/rotate`) makes a new key; the previous one stays published, so a sign-in under way does not fail. The other apps fetch the new key by themselves. If the stored key can no longer be read (for example after restoring without the right key file), a new key is made automatically.

### Good to know

- Taking away "App of this home" stops new sign-ins and `userinfo` for that app at once. People already signed in there stay signed in until their session in that app ends.
- Locking an account on the hub ends its sign-ins through the hub; the other app's own session is the other app's matter.
- An app that is not marked and asks only for `openid` gets the error `invalid_scope`; other apps never see `openid` on the consent page.
- The hub's `openid` permission gives nothing at its MCP endpoint.

## For developers

```ts
import {
  IdentityProvider,
  MCP_SCOPES,
  OAuthServer,
  OPENID_SCOPE,
  oauthRoutes,
  signingKeyKind,
  ssoRoutes,
  ssoSecrets,
} from "@basis-app/server";

const oauth = new OAuthServer(store, log, { issuer, scopes: [...MCP_SCOPES, OPENID_SCOPE] });
const idp = new IdentityProvider({
  oauth,
  store,
  settings: store.settings,
  secrets: ssoSecrets(serverKey),
});
const routes = ssoRoutes(idp, { oauth, oauthRoutes: oauthRoutes(oauth), authenticate });
encryption.register(signingKeyKind(store.settings, () => idp.forget()));
```

`ssoRoutes` replaces `oauthRoutes` in the app and passes every other OAuth path on. If the app passes `scopesFor` to the `OAuthServer`, it must include `openid` for everyone who may sign in to the other apps. Admin JSON routes: `GET /api/sso`, `PUT /api/sso/apps/{id}` with `{ "homeApp": true }`, `POST /api/sso/keys/rotate` (both changes need a fresh sign-in). `prompt`, `max_age` and the `claims` parameter are not supported; the claims above always come along.

The other app is a relying party like for any provider: it sets up `Oidc` and `oidcRoutes` and passes the `Oidc` as `provider` to `pageRoutes` (see [Sign-in through a provider](oidc.md)); its sign-in page then shows the hub's button. The whole way – sign-in page of the other app, the hub's consent, the ID token, the new account with the admin role, sign-out – is tested end to end with two instances in memory (`packages/server/src/oidc/sso-e2e.test.ts`).

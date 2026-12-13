# Einmal anmelden für mehrere Apps

[English](sso.md) · **Deutsch**

In einem Zuhause können mehrere Apps der Familie laufen, etwa ein Dokumentenarchiv und eine Hauszentrale. Mit einmaligem Anmelden (Single Sign-on) meldet sich eine Person einmal an und ist in jeder App bekannt, ohne ein Passwort je App. **Jede App entscheidet weiter selbst, was die Person in ihr darf**: Was eine andere App über die Person sagt (etwa „ist Admin“), ist nur ein Hinweis, den die App auf ihre eigenen Berechtigungen abbildet.

Es gibt zwei Wege (ADR 0001, Entscheidung 10). Je Zuhause wählt man einen.

## Weg 1: Alle Apps vertrauen demselben Anmeldeanbieter

Gibt es im Zuhause schon einen OpenID-Connect-Anbieter (Authentik, Keycloak, Microsoft Entra ID …), richtet man ihn in jeder App als ihren Anmeldeanbieter ein (#39): derselbe Anbieter, je App ein eigener Client. Personen werden über ihre bestätigte E-Mail-Adresse zugeordnet; eine Admin-Gruppe beim Anbieter kann die Admin-Rolle geben. Das ist der günstigere Weg, wenn es einen solchen Anbieter schon gibt. In den Apps braucht es sonst nichts.

## Weg 2: Eine App ist Anbieter für die anderen

Eine Installation – etwa die Hauszentrale unter `https://hub.example.org` – meldet Personen für die anderen an. Ihre Connector-Anmeldung (OAuth 2.1) spricht dann auch OpenID Connect:

| Adresse                             | Was                                                                   |
| ----------------------------------- | --------------------------------------------------------------------- |
| `/.well-known/openid-configuration` | Discovery: wo was zu finden ist                                       |
| `/oauth/authorize`, `/oauth/token`  | Die Anmeldung selbst (Code-Flow mit PKCE)                             |
| `/oauth/jwks`                       | Die öffentlichen Schlüssel, mit denen ID-Tokens signiert sind (ES256) |
| `/oauth/userinfo`                   | Name, E-Mail-Adresse und Rolle zu einem Access-Token                  |

### Einrichten

1. **In der anbietenden App** (Hauszentrale), als Admin: eine App mit fester Client-ID anlegen (Connectoren, `oauth.createFixedClient`). Name: die andere App, z. B. „Dokumente“. Rücksprungadresse: die Rücksprungadresse der Anmeldung der anderen App, z. B. `https://docs.example.org/signin/provider/callback`. Client-ID und Geheimnis notieren (das Geheimnis wird nur einmal gezeigt).
2. Sie als **App dieses Zuhauses** markieren (`PUT /api/sso/apps/{id}`; die Werkbank zeigt den Schalter, sobald ihre Seite da ist). Nur so eingerichtete Apps können ein ID-Token bekommen; Connectoren, die sich selbst registriert haben (etwa KI-Apps), nie.
3. **In der anderen App** (Dokumente), als ihr Anmeldeanbieter: Anbieter-Adresse `https://hub.example.org`, Client-ID und Geheimnis aus Schritt 1. Damit Admins Admins bleiben, als Admin-Gruppe `admin` eintragen.
4. In der anderen App mit „Anmelden mit …“ anmelden. Beim ersten Mal fragt die Hauszentrale einmal, ob die App wissen darf, wer du bist.

### Was die andere App erfährt

Das ID-Token enthält `sub` (die feste ID des Kontos in der Hauszentrale), `email`, `email_verified`, `name`, `groups` (`["admin"]` für Admins, sonst leer) und `role`, dazu `iss` (die Adresse der Hauszentrale), `aud` (die Client-ID), `exp` (10 Minuten), `iat`, `auth_time` und die `nonce`, die die App geschickt hat. `userinfo` gibt dasselbe zum Access-Token. Sonst verlässt nichts die Hauszentrale.

### Signaturschlüssel

Die Hauszentrale erzeugt ihren Signaturschlüssel bei der ersten Verwendung selbst. Der private Teil liegt mit dem Serverschlüssel verschlüsselt und erscheint unter Werkbank → Verschlüsselung, sobald die App `signingKeyKind` anmeldet; ein Schlüsselwechsel verschlüsselt ihn neu. **Schlüssel wechseln** (`POST /api/sso/keys/rotate`) erzeugt einen neuen Schlüssel; der bisherige bleibt veröffentlicht, damit eine laufende Anmeldung nicht scheitert. Die anderen Apps holen den neuen Schlüssel von selbst. Lässt sich der gespeicherte Schlüssel nicht mehr lesen (etwa nach einer Wiederherstellung ohne die richtige Schlüsseldatei), entsteht automatisch ein neuer.

### Gut zu wissen

- Wird „App dieses Zuhauses“ abgeschaltet, enden neue Anmeldungen und `userinfo` für diese App sofort. Wer dort schon angemeldet ist, bleibt es, bis die Sitzung in jener App endet.
- Eine nicht markierte App, die nur `openid` anfragt, bekommt den Fehler `invalid_scope`; andere Apps sehen `openid` nie auf der Zustimmungsseite.
- Wird ein Konto in der Hauszentrale gesperrt, enden seine Anmeldungen über die Hauszentrale; die eigene Sitzung der anderen App ist Sache der anderen App.
- Die Berechtigung `openid` gibt am MCP-Endpunkt der Hauszentrale nichts.

## Für Entwickler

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

`ssoRoutes` ersetzt `oauthRoutes` in der App und gibt alle anderen OAuth-Pfade weiter. Übergibt die App `scopesFor` an den `OAuthServer`, muss es `openid` für alle enthalten, die sich bei den anderen Apps anmelden dürfen. JSON-Routen für Admins: `GET /api/sso`, `PUT /api/sso/apps/{id}` mit `{ "homeApp": true }`, `POST /api/sso/keys/rotate` (beide Änderungen brauchen eine frische Anmeldung). `prompt`, `max_age` und der Parameter `claims` werden nicht unterstützt; die Angaben oben kommen immer mit.

Die andere App ist Relying Party wie bei jedem Anbieter: Sie richtet `Oidc` und `oidcRoutes` ein und gibt das `Oidc` als `provider` an `pageRoutes` (siehe [Anmeldung über einen Anbieter](oidc.de.md)); ihre Anmeldeseite zeigt dann den Knopf des Hubs. Der ganze Weg – Anmeldeseite der anderen App, die Zustimmung beim Hub, das ID-Token, das neue Konto mit der Rolle Admin, das Abmelden – ist mit zwei Instanzen im Speicher von Ende zu Ende getestet (`packages/server/src/oidc/sso-e2e.test.ts`).

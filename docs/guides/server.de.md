# `@basis-app/server` in deine App einbauen

`@basis-app/server` gibt einer App Konten, Anmeldung mit zweitem Faktor, Sitzungen, Anmeldeschutz, einen OAuth-2.1-Server für MCP-Connectoren wie Claude, Berechtigungen pro Person und Werkzeug, Bestätigung vor Änderungen und ein Protokoll, wer was getan hat. Das Paket hängt an keinem Framework: Handler nehmen einen Web-`Request` und geben eine `Response` zurück. Die Entscheidungen dahinter stehen in [ADR 0001](../adr/0001-server-technology.de.md).

[English](server.md) · Lauffähiges Beispiel: [`examples/demo`](../../examples/demo) · Eine bestehende App umziehen: [Ablago](../migration/ablago.de.md), [DomusVox](../migration/domusvox.de.md)

Alle Namen und Adressen unten sind ausgedacht.

## 1. Installieren

```sh
npm install @basis-app/server @basis-app/ui
```

Ab Node 22.13. Argon2id nutzt ab Node 24.7 das eingebaute `crypto.argon2`, sonst das optionale `@node-rs/argon2`.

## 2. Speicher und Server-Schlüssel

```ts
import { loadServerKey, sqliteStore } from "@basis-app/server";

const store = sqliteStore({ path: "/data/app.db" }); // eine Datei, Migrationen laufen beim Öffnen
const key = loadServerKey("/data/server.key"); // beim ersten Start angelegt, Berechtigungen 0600
```

`memoryStore()` ist für Tests. Der Server-Schlüssel verschlüsselt Geheimnisse, die der Server wieder lesen muss (TOTP-Geheimnisse). Sichere den Schlüssel zusammen mit der Datenbank, sonst sind diese Geheimnisse verloren.

## 3. Dienste

```ts
import {
  Accounts,
  AuditLog,
  OAuthServer,
  PasswordSignIn,
  SecondFactor,
  Sessions,
  SignInFlow,
  SignInGuard,
} from "@basis-app/server";

const clock = Date.now;
const log = new AuditLog(store, clock);
const accounts = new Accounts(store, log, clock);
const password = new PasswordSignIn(store, log, clock);
const sessions = new Sessions(store, log, clock);
const secondFactor = new SecondFactor(store, log, clock, key, "Demo-Vorrat");
const flow = new SignInFlow(
  store,
  log,
  clock,
  password,
  secondFactor,
  sessions,
  new SignInGuard(store, log, clock),
);
const oauth = new OAuthServer(store, log, { issuer: "https://vorrat.example.org" });

// Gesperrte oder gelöschte Konten verlieren sofort ihre Sitzungen und Verbindungen.
accounts.onAccessEnded((id) => sessions.endAccount(id));
accounts.onAccessEnded((id) => oauth.endAccount(id));
```

`issuer` ist die öffentliche Adresse, die Personen und KI-Apps verwenden. Das erste Admin-Konto legst du mit dem System-Akteur an:

```ts
const system = { account: null, via: "system", viaId: null } as const;
const admin = await accounts.create(system, {
  email: "admin@example.org",
  name: "Admin Demo",
  role: "admin",
});
await password.setPassword(system, admin.id, "ein langes ausgedachtes Passwort");
```

**Alle anderen bekommen einen Link**, damit niemand je einem anderen ein Passwort sagen muss:

```ts
import { PasswordLinks } from "@basis-app/server";

const links = new PasswordLinks({
  store,
  log,
  clock,
  passwords: password,
  publicUrl: "https://pantry.example.org",
  send: async ({ account, purpose, link, expiresAt }) => {
    // optional: den Link in der Sprache des Kontos mailen; ohne `send` sieht ihn der Admin
  },
});
accounts.onAccessEnded((id) => links.end(id));

const result = await links.issue(me.actor, person.id); // oder { show: true }, { qr: true }
if (!result.sent) showToAdmin(result.link, result.qrSvg, result.mailError);
```

- Ein Konto ohne Passwort bekommt eine **Einladung** (7 Tage), sonst einen **Passwort-Link** (1 Stunde). Ein neuer Link beendet den vorigen. Das alte Passwort gilt weiter, bis unter `/password/<token>` ein neues festgelegt ist.
- Wird ein Passwort-Link für ein schon benutztes Konto angezeigt statt gemailt (kein `send`, `show`, `qr` oder die Mail schlug fehl), braucht das eine frische Anmeldung (`NotFresh`). Die Person sieht dann nach ihrer nächsten Anmeldung einen Hinweis (`/account/notices`).
- Mit QR-Code (`qrSvg`) gilt der Link höchstens eine Stunde.
- Mit einem Anmelde-Anbieter gib `passwordAllowed: (a) => provider.passwordAllowed(a)` mit: Konten, die sich nur über den Anbieter anmelden dürfen, bekommen keinen Passwort-Link (`Refused`, `provider-only`), und ein offener gilt nicht mehr.
- Gib `links` auch an `pageRoutes`. Links werden nur als Hash gespeichert; Anlegen und Benutzen landen im Protokoll (`password.link`, `password.link.used`).

## 4. Routen einhängen

```ts
import { chain, oauthRoutes, pageRoutes } from "@basis-app/server";

const handler = chain(
  oauthRoutes(oauth), // /.well-known/oauth-*, /oauth/register, /authorize, /token, /revoke
  pageRoutes({ site: "Demo-Vorrat", flow, sessions, oauth }), // /signin, /oauth/consent, /account/apps; mehr in 8b
  deineRouten,
);
```

**Reines `node:http`:**

```ts
import { createServer } from "node:http";
import { nodeListener, parseTrust } from "@basis-app/server";

const { trust, error } = parseTrust(process.env.TRUST_PROXY); // ohne Wert: "auto"
if (error) console.warn(error);
createServer(nodeListener(handler, { trust })).listen(3000);
```

`siteFiles({ folder: "dist" })` als letztes Glied der Kette liefert die gebaute Seite: ihre Dateien, und für jeden anderen Pfad `index.html`, weil dort der Router im Browser übernimmt.

**Nur die App selbst zeigt ihre Seiten in einem Rahmen.** `siteFiles` und die Anmeldeseiten sagen das dem Browser (`frame-ancestors`, `X-Frame-Options`). Für eine Seite, die deine App selbst ausliefert, nimm `frameHeaders()` in die Kopfzeilen auf. Soll eine andere Adresse die App zeigen, etwa ein Dashboard, nenne sie: `siteFiles({ folder: "dist", framedBy: ["https://home.example"] })`.

**Fastify:** antworten, bevor Fastify den Body liest, und den Rest Fastify überlassen.

```ts
import Fastify from "fastify";
import { fromNode, fromThisSite, parseTrust, toNode } from "@basis-app/server";

const app = Fastify();
const { trust } = parseTrust(process.env.TRUST_PROXY);
app.addHook("onRequest", async (request, reply) => {
  const { request: req, info } = fromNode(request.raw, { trust });
  if (!fromThisSite(req, info)) return reply.code(403).send({ code: "other-site" });
  const res = await handler(req, info);
  if (res) {
    reply.hijack();
    await toNode(res, reply.raw);
  }
});
```

**Änderungen kommen nur von Seiten der App.** `nodeListener` antwortet mit 403, wenn eine Seite unter einer anderen Adresse, einem anderen Port oder einer anderen Subdomain mit dem Cookie der angemeldeten Person etwas ändern will. Lesen, API-Schlüssel und Anfragen ohne Cookie sind nicht betroffen. Mit einem anderen Server fragst du vor deinen Routen `fromThisSite`, wie oben.

`TRUST_PROXY` legt fest, wessen `X-Forwarded-For` der Server glaubt: `auto` (private Netze, nie das Gateway des eigenen Docker-Netzes), `false`, `true` oder eine Liste wie `172.18.0.0/16`. Die Client-Adresse nutzen Anmeldeschutz, Sitzungen und Protokoll.

In deinen eigenen Routen liefert `sessionOf(sessions, req, info)` die angemeldete Person und einen `actor` für die Dienste. `null` kommt auch für eine Person, die einen vorgeschriebenen zweiten Faktor oder Passkey noch einrichten muss. Frag deshalb immer `sessionOf` und lies die Sitzung nie selbst (`sessions.authenticate` kennt keine Pflicht).

**Frische Anmeldung.** Heikle Schritte brauchen eine Anmeldung aus den letzten 10 Minuten: einen zweiten Faktor einrichten oder entfernen, neue Wiederherstellungscodes, Admin-Berechtigungen geben oder nehmen, Anmelde-Einstellungen und einer App Schreibrechte geben. Die Dienste prüfen das selbst und werfen `NotFresh`; antworte dann mit `freshSignIn(next)`. Das schickt die Person zu `/signin/fresh` (Passwort und, falls eingerichtet, ein Code) und danach zurück zu `next`. Ändern sich Passwort, zweiter Faktor oder Admin-Berechtigungen, gelten die anderen Sitzungen des Kontos nicht mehr als frisch. Ein Konto ohne Passwort, oder eines, das sich nur über den Anbieter anmelden darf, bestätigt stattdessen beim Anbieter: Die Seite zeigt dessen Knopf, der den Anbieter um eine neue Anmeldung bittet (`prompt=login`) und die Sitzung durch eine frische ersetzt.

```ts
try {
  await secondFactor.begin(me.actor);
} catch (error) {
  if (error instanceof NotFresh) return freshSignIn("/account/security");
  throw error;
}
```

**In einem Fenster über der Seite.** Eine Seite, die im Browser entsteht, wird dafür nicht verlassen: `ConfirmIdentity` (`@basis-app/ui`) fragt in einem Fenster, und die abgelehnte Anfrage geht noch einmal hinaus. Alles, was auf der Seite eingestellt und eingegeben ist, bleibt stehen. Die Werkbank bringt das Fenster mit, und ihre Seiten nutzen es; das ergänzt eine App:

```tsx
import { ConfirmIdentity, IDENTITY_TEXTS_DE, confirmingFetch } from "@basis-app/ui";
import "@basis-app/ui/dialog.css";

window.fetch = confirmingFetch(window.fetch.bind(window)); // für eigene Anfragen der App; `signInFetch` macht es auch
<ConfirmIdentity texts={IDENTITY_TEXTS_DE} />; // einmal nahe der Wurzel, nur für Seiten außerhalb der Werkbank
```

- Es öffnet sich bei 403 `not-fresh` und bei „nicht angemeldet“ (Abschnitt 4a). Was eine Bestätigung braucht, entscheidet nur der Server; eine abgelehnte Anfrage hat nichts geändert, das zweite Senden macht also nichts doppelt. Ein Inhalt als Datenstrom lässt sich nicht noch einmal senden und bleibt außen vor.
- Das Fenster fragt `GET /signin/fresh` mit `Accept: application/json` nach den Wegen des Kontos (`FreshWays`): Passwort und Code, ein Passkey, ein Klick, solange das Passwort ausgeschaltet ist. Die Antwort geht als JSON an dieselbe Adresse. Ein Anbieter öffnet sich in einem eigenen kleinen Fenster.
- `ConfirmLink` ist der Link dorthin auf einer Seite, `confirmIdentity()` fragt aus dem Code.
- Ohne das Fenster zeigt die Seite ihren Link zu `/signin/fresh` und kommt zu `next` zurück.
- Unter einem Pfad: `<Workbench identity={{ signInPath: "/app/signin" }} />` oder `signInPath` von `ConfirmIdentity`.

![Ein Schritt fragt über der Tabelle der Rechte nach einer Bestätigung](../screenshots/server/signin-window-confirm.de.png)
![Die Anmeldung ist abgelaufen: Die Seite bleibt unter dem Fenster stehen](../screenshots/server/signin-window-ran-out.de.png)

## 4a. Die Anmeldeseite und Abmelden mitten in der Arbeit

**Aussehen.** Eine schmale Spalte auf dem Hintergrund der App: der Name der App, die Überschrift „Anmelden“, ein kurzer Satz, die Felder, ein Hauptknopf, darunter der Passkey-Link und der Knopf des Anmeldedienstes, wenn sie an sind. Auf dem Server gerendert, ohne Skript, mit strengen Headern, auf Deutsch und Englisch nach Konto oder Browser, Farben aus `brand`.

**Varianten** (`pageRoutes({ …, signIn: { identifier } })`):

| `identifier`      | Fragt nach                                    | Für                                                                                                                                      |
| ----------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `email` (Vorgabe) | E-Mail-Adresse und Passwort                   | Apps mit mehreren Personen                                                                                                               |
| `username`        | Benutzername oder E-Mail-Adresse und Passwort | Personen, die sich beim Namen kennen; ein Name zählt nur, wenn genau ein aktives Konto ihn hat                                           |
| `none`            | nur das Passwort                              | eine App mit einer Person oder einem Admin; `account` nennt die E-Mail-Adresse dieses Kontos, sonst meldet sich das eine aktive Konto an |

In jeder Variante findet ein Passwortmanager weiter einen Benutzernamen (bei `none` einen verborgenen), und die Schritte nach dem Passwort sind gleich: zweiter Faktor oder Wiederherstellungscode, Passkeys, Anmeldedienst, Anmeldeschutz mit seinen Wartezeiten. Eine Ablehnung sagt nie, welcher Teil falsch war.

**Verhalten.**

- `GET /signin?next=/pfad` zeigt die Seite; wer schon angemeldet ist, kommt gleich zu `next`. Nach der Anmeldung landet die Person auf `next` (nur ein Pfad dieser Seite), sonst auf `home`.
- Jede JSON-Route des Pakets antwortet auf „nicht angemeldet“ mit 401 und dem Header `X-Sign-In: /signin` (`SIGN_IN_HEADER`). Ein falsches Passwort, ein abgelehnter API-Schlüssel oder ein fehlendes MCP-Token tragen keinen solchen Header.
- Im Browser einmal das `fetch` der Seite umhüllen: `const api = signInFetch(watchedFetch(reachability))` (`@basis-app/ui`). Beim Kennzeichen geht es zu `/signin?next=<aktuelle Adresse>`, einmal, und nie von der Anmeldeseite selbst. Keine Verbindung und 502/503/504 bleiben bei der Verbindungsleiste (`docs/guides/status.de.md`): Wer offline ist, wird nie zur Anmeldung geschickt.
- Wo `ConfirmIdentity` eingebaut ist, wie in der Werkbank, wird die Seite nicht verlassen: Das Fenster sagt, dass die Anmeldung abgelaufen ist, und öffnet die Anmeldeseite in einem kleinen Fenster. Danach geht die Seite weiter, und das Eingegebene steht noch da. Wer „Jetzt nicht“ wählt, bleibt auf der Seite, und erst die nächste Änderung fragt wieder. Meldet sich ein anderes Konto an, wird nichts noch einmal gesendet und die Seite lädt neu.
- Für die eigenen HTML-Seiten der App eine Anfrage ohne Sitzung mit `signInRedirect(request)` beantworten: ein 303 auf `/signin?next=…`.
- `POST /signout` beendet die Sitzung (und beim Anmeldedienst, wenn eingerichtet) und zeigt die Anmeldeseite.

**Unter einem Pfad.** Läuft die App unter `https://example.org/app` und nicht an der Wurzel, bekommt jeder Routen-Satz dasselbe `base`: `pageRoutes({ …, base: "/app" })`, `oidcRoutes({ …, base: "/app" })`, `passkeyRoutes({ …, base: "/app" })`. Seiten, Formulare, Links, Weiterleitungen und das Stylesheet liegen dann unter `/app` (`/app/signin`, `/app/account` …), Anfragen außerhalb bleiben bei der App, und der Rückruf des Anmeldedienstes wird `https://example.org/app/oidc/callback`. Auch die anderen Teile wissen es: `new OAuthServer({ …, consentPath: "/app/oauth/consent" })`, im Browser `signInFetch(fetch, { signInPath: "/app/signin" })` und für die eigenen Seiten der App `signInRedirect(request, "/app/signin")`. Das Sitzungs-Cookie bleibt auf `/`, eine Anmeldung gilt also für die ganze Seite.

![Anmelden mit E-Mail-Adresse](../screenshots/server/signin-email.de.png)
![Anmelden mit Benutzername](../screenshots/server/signin-username.de.png)
![Anmelden nur mit Passwort](../screenshots/server/signin-none.de.png)

## 4b. Passwort abschalten und der Passworthinweis

Für eine App mit einer Person zu Hause (Ablagos Schutzart `ohne`): Die Person darf das Passwort bewusst abschalten, und jede Person darf einen Passworthinweis behalten.

```ts
import { AdminMode, PasswordOff } from "@basis-app/server";

const passwordOff = new PasswordOff({ store, log, clock, adminAreas });
flow.passwordOff = passwordOff; // Anmeldeseite, Bestätigungsseite und Hinweis
accounts.beforeNewActive((actor) => passwordOff.refuseWhileOff(actor)); // kein zweites Konto, solange es aus ist
password.onNewPassword((id, p) => passwordOff.afterNewPassword(id, p)); // ein verräterischer Hinweis fällt weg
const adminMode = new AdminMode({ short: store.short, accounts: store.accounts, log, passwordOff });
// und `passwordOff` in `accountRoutes({ … })`: /api/account/password-off und /api/account/password-hint
```

- **Aus nur mit einer Person.** Ein Admin mit gesamter Verwaltung schaltet es nach einer frischen Anmeldung ab, nachdem er die Warnung gelesen hat, und nur, solange sein Konto das einzige aktive ist (`Refused("conflict", "one-account")`). Solange es aus ist, wird das Anlegen oder Entsperren eines zweiten Kontos abgelehnt (`password-off`); entsteht trotzdem eins (Notfallzugang, Anmeldedienst), gilt das Passwort sofort wieder.
- **Solange es aus ist,** zeigt die Anmeldeseite einen Knopf („Weiter als <Name>“) und meldet dieses Konto an. Der Anmeldeschutz mit seinen Wartezeiten, ein eingerichteter zweiter Faktor oder Passkey und die Bestätigung vor großen Schritten (Abschnitt 7) gelten weiter; API-Schlüssel und KI-Verbindungen bleiben unberührt. „Bestätige, dass du es bist“ (`/signin/fresh`) ist ein Klick, und der Verwaltungsmodus beginnt ohne frische Anmeldung (`how: "password-off"`), wie in Ablago.
- **Zum Wiedereinschalten** braucht es ein neues Passwort (ein Hinweis kann mit); alle anderen Sitzungen des Kontos enden.
- **Der Hinweis** ist ein kurzer Satz (höchstens `PASSWORD_HINT_MAX`, 120 Zeichen), gesetzt mit dem aktuellen Passwort und abgelehnt, wenn er das Passwort enthält. Die Anmeldeseite zeigt ihn nach einem falschen Passwort nur in der Variante `none`, wo das Konto bekannt ist, ohne dass jemand es eintippt.
- Das Protokoll hat `signin.password-off`, `signin.password-on` (mit `reason: "accounts"`, wenn es von selbst wieder anging), `signin.password` und `signin.fresh` mit `how: "password-off"` sowie `password.hint`.
- Die Werkbank zeigt den Schalter mit `PasswordOffSetting` (ein roter Hinweis, solange es aus ist) und den Hinweis unter „Mein Konto“ → „Passwort“.

![Anmelden bei abgeschaltetem Passwort](../screenshots/server/signin-off.de.png)
![Der Passworthinweis nach einem falschen Passwort](../screenshots/server/signin-hint.de.png)

## 5. MCP-Werkzeuge anbieten

Jedes Werkzeug wird einmal beschrieben; `mcpRoutes` erledigt den Rest: Anmeldung über den OAuth-Server, eine Werkzeugliste nur mit dem, was Person und Verbindung benutzen dürfen, die Eingabe gegen ihr JSON Schema geprüft, schreibende Werkzeuge über die Bestätigung (Abschnitt 7) und jeder Aufruf im Protokoll.

```ts
import { Confirmations, McpTools, Rights, mcpRoutes } from "@basis-app/server";

const rights = new Rights(store, log, clock);
const confirmations = new Confirmations(store, log, clock, rights);
const tools = new McpTools(rights, [
  {
    name: "pantry.list", // für Berechtigungen und Protokoll; in MCP "pantry_list" (oder mcpName setzen)
    title: { en: "See the pantry", de: "Vorrat ansehen" },
    description: "Lists what is in the pantry.",
    kind: "read",
    run: async () => (await pantry()).join("\n"),
  },
  {
    name: "pantry.add",
    title: { en: "Add to the pantry", de: "Vorrat ergänzen" },
    description: "Adds an item. The first call returns a preview.",
    kind: "write",
    level: "confirm",
    inputSchema: {
      type: "object",
      properties: { item: { type: "string", minLength: 1 } },
      required: ["item"],
    },
    summary: ({ item }) => ({ item }), // ins Protokoll; nie Geheimnisse
    preview: async ({ item }) => `Would add ${item}.`,
    run: async ({ item }) => addToPantry(item),
  },
]);

const handler = chain(
  oauthRoutes(oauth),
  mcpRoutes({
    oauth,
    rights,
    confirmations,
    log,
    tools,
    server: { name: "pantry", version: "1.0.0" },
  }),
  pageRoutes({ site: "Demo pantry", flow, sessions, oauth }),
);
```

- Eine App, die weitergibt, was andere Systeme antworten, legt die Liste mit `new McpTools(rights, tools, { hideSecrets: true })` an: Passwörter, Tokens und Schlüssel werden dann in jeder Antwort und jeder Vorschau durch `(hidden)` ersetzt, egal wie tief, bevor der Aufrufer, die gefragte Person oder das Protokoll sie bekommt (`hideSecrets`, auch einzeln nutzbar). Das ist ein Netz: Ein Werkzeug lässt die Geheimnisse, die es kennt, weiter selbst weg. Das Anfrageprotokoll folgt derselben Regel, und `requests.start()` nimmt Geheimnisse aus Details, die eine frühere Version behalten hat.
- Ein Werkzeug mit der Stufe `confirm` bekommt eine optionale Eingabe `confirmation`. Der erste Aufruf antwortet mit Vorschau und Token, in der Sprache der Person, und bittet den Assistenten, damit wiederzukommen, sobald die Person zustimmt. Ein lesendes Werkzeug, dessen Lesen eine Rückfrage braucht (`R` auf `ask`), antwortet genauso, über REST mit 202.
- `tools.add(tool)` und `tools.remove(name)` gehen im laufenden Betrieb (Werkzeuge installierter Pakete); `Rights` zieht mit.
- Ein Werkzeug, das einen Fehler wirft, antwortet „Das Werkzeug ist fehlgeschlagen“; im Protokoll steht `failed` mit dem Namen des Fehlers, nie seine Meldung.
- Ein Werkzeug, das seine Aufgabe nicht erledigen konnte (ein abgelehntes Passwort, ein Gerät, das nicht antwortet), liefert `{ text, failed: true }` mit dem Grund in `text`. Der Assistent bekommt die Antwort als Fehler markiert, die REST-API ergänzt `failed: true`, und im Protokoll steht `failed`. Der Grund bleibt bei der Antwort: Die Zeile bewahrt von einem Lesen keine auf.
- Eine `preview`, die feststellt, dass die Änderung nicht geht, wirft `new PreviewRefused(grund)`. Der Aufruf endet dort mit `{ text: grund, failed: true }`: Niemand wird gefragt, und es gibt kein Token. Bei einem Werkzeug eines Pakets bewirkt eine Vorschau mit `failed: true` dasselbe.
- `run` darf `{ text, data }` liefern; `data` geht als `structuredContent` hinaus, mit dem Text als Feld `text`, sofern `data` kein eigenes hat: Manche Assistenten (Claude darunter) lesen nur `structuredContent`, wenn es da ist.
- Ein Werkzeug mit `instances` (ein Paket mit mehreren Geräten, ADR 0004) nimmt die Eingabe `instance`. Berechtigungen, Leseregeln und Protokoll sehen jeden Aufruf als `<system>.@<instanz>.<rest>` (`wallbox.@garage.status`); jede Instanz ist eine Gruppe der Matrix mit ihrem Namen als Titel. `tools/list` nennt nur die Instanzen, die die Verbindung nutzen darf, und ein Aufruf ohne `instance` nimmt die einzige nutzbare.

Die Teile unten (Abschnitte 5a, 6 und 7) nutzt `mcpRoutes`; du brauchst sie nur für einen eigenen Endpunkt.

## 5a. Einen MCP-Endpunkt von Hand schützen

```ts
import { bearerOf, insufficientScope, unauthorized } from "@basis-app/server";

const mcp = async (req: Request) => {
  if (new URL(req.url).pathname !== "/mcp") return null;
  const access = await oauth.authenticate(bearerOf(req));
  if (!access) return unauthorized(oauth, bearerOf(req) !== null); // 401 mit resource_metadata
  if (!access.scopes.length) return insufficientScope(oauth, ["mcp:read"]);
  // access.account, access.scopes, access.actor (via "connection")
  return deinMcpServer(req, access);
};
```

`mcpRoutes` nutzt das offizielle MCP-TypeScript-SDK mit `WebStandardStreamableHTTPServerTransport`, einen Server je Anfrage.

Admins können eine App auch mit fester Client-ID und festem Secret einrichten (`oauth.createFixedClient`), die Rücksprungadressen begrenzen (`oauth.setAllowedRedirects`) und Client-ID-Metadaten-Dokumente erlauben (`metadataDocuments: true`).

## 6. Werkzeuge mit Berechtigungen anmelden

```ts
import { Confirmations, Rights } from "@basis-app/server";

const rights = new Rights(store, log, clock, {
  tools: [
    { name: "pantry.list", title: { en: "See the pantry", de: "Vorrat ansehen" }, kind: "read" },
    {
      name: "pantry.add",
      title: { en: "Add to the pantry", de: "Vorrat ergänzen" },
      kind: "write",
      level: "confirm",
    },
  ],
});
```

Die Stufen sind `none`, `read`, `confirm` (schreiben erst nach Bestätigung) und `write`. Admins setzen sie pro Rolle (`rights.setForRole`) und pro Person (`rights.setForPerson`). `rights.authorize({ account, tool, through })` antwortet `allow`, `confirm` oder `deny`; `through` ist `{ scopes }` für eine Verbindung und `null` für eine Person im Browser. Eine Verbindung bekommt nie mehr als ihre Scopes und nie Admin-Berechtigungen.

**Gruppen und verbundene Apps: die Berechtigungsmatrix.** Ein Werkzeugname ist ein Pfad: Eine Stufe an `docker` oder `docker.containers` gilt für jedes Werkzeug darunter, solange eine tiefere Zeile keine eigene setzt (`registerGroup` gibt einer Gruppe einen Titel). Stufen lassen sich auch pro Verbindung setzen, also pro verbundener App einer Person (`through: { scopes, connection: grantId }`): die eigene Zeile der Verbindung, sonst die Spalte „neue Verbindungen“ (`connection-default`), sonst `connectionDefault` (Standard `write`, keine zusätzliche Grenze; `read` lässt jede neue App nur lesend starten). Die wirksame Stufe ist die niedrigste aus Person, Verbindung und Scopes. Ein Werkzeug kann sich für KI-Assistenten sperren (`assistant: "none" | "read" | "confirm"` am Werkzeug): Was eine Verbindung für es von einer Gruppe, der Spalte neuer Verbindungen oder `connectionDefault` erbt, ist durch diese Stufe begrenzt, und nur die eigene Zeile des Werkzeugs hebt das auf, in der Spalte der Verbindung oder der neuer Verbindungen. Menschen im Browser betrifft das nicht, API-Schlüssel nur, wo die App `lockKeys: true` setzt: Dann ist ein Werkzeug, das sich sperrt und etwas ändert, auch für einen Schlüssel gesperrt, bis eine Zeile in der Spalte des Schlüssels es erlaubt, seine eigene oder die einer Gruppe oder des Pakets darüber. Mit `groupsOpenLocked: true` gilt dasselbe für KI-Assistenten: Eine Gruppe oder ein Paket zu erlauben öffnet auch die gesperrten Werkzeuge darunter, und gesperrt bleibt nur, was keine Zeile erlaubt.

```ts
const rights = new Rights(store, log, clock, {
  groups: [{ name: "docker", title: { en: "Docker", de: "Docker" } }],
  connectionDefault: "read",
});
await rights.setMany(me.actor, [
  { column: { kind: "connection", id: grantId }, row: "docker.containers", level: "confirm" },
  { column: { kind: "connection-default" }, row: "omada", level: "none" },
]);
const matrix = await rights.matrix(me.actor, columns); // Zeilen als Baum, Zellen mit gesetzter und wirksamer Stufe
```

`rightsRoutes({ rights, oauth, store, authenticate })` liefert die Matrix als JSON unter `/api/rights` (GET; PUT `{ changes: [{ column, row, level }] }`) für die Seite in der Werkbank. Spalten: neue Verbindungen, jede offene Verbindung mit App, Person und letzter Nutzung, mit `apiKeys` jeder API-Schlüssel, die Rollen nur, wo `roles` sie nennt (standardmäßig keine), und mit `?people=1` die Personen. Die Spalte eines API-Schlüssels beschneidet ihn weiter als seine Stufe (`through.app` `key:<id>`; die eigene Zeile, sonst keine zusätzliche Grenze); `rights.endKey(id)` verwirft die Stufen eines widerrufenen Schlüssels. Einer App oder einem Schlüssel eine schreibende Stufe zu geben, braucht eine frische Anmeldung. Eine beendete und neu hergestellte Verbindung ist eine neue Verbindung und startet mit dem Standard; `rights.endConnection(id)` verwirft die Stufen einer beendeten.

**Eine Tabelle: C, R, U, D und X ([ADR 0006](../adr/0006-one-table-of-rights.de.md)).** Statt einer Stufe kann eine Zeile einzelne Rechte setzen: Anlegen, Lesen, Ändern, Löschen, Ausführen, jedes `no`, `ask` (je Aufruf bestätigt) oder `yes`. Eine Änderung gilt sofort, für die Zeile und alles darunter, und lässt sich zurücknehmen:

```ts
await rights.moveToTable({ connections: grantIds, keys: keyIds }); // beim Start: Leseregeln und Stufen ziehen ein, nichts ändert sich
const change = await rights.setGrant(me.actor, {
  column: { kind: "connection", id: grantId },
  row: "docker.containers",
  rights: ["X"],
  grant: "ask",
});
if (change) await rights.undo(me.actor, change.id);
```

Ein Werkzeug nennt mit `rights`, was ein Aufruf braucht (`["X"]` für einen Neustart), und ein Aufruf braucht alle davon. Ein Werkzeug mit mehreren Aktionen nennt sie nach einer Pflichteingabe: `{ by: "action", values: { rename: ["U"], remove: ["D"] } }`; `authorize` nimmt dann die geprüften Argumente als `args` (`Confirmations.run` reicht sie durch), und `rights.offer` sagt, welche Werte offen sind. Sagt ein Update eines Werkzeugs etwas anderes, gilt beides, bis ein Admin es übernimmt (`acceptNeeds`, `POST /api/rights/accept` `{ row, needs }` mit dem `update.now`, das die Zeile gezeigt hat; 409 `needs-changed`, wenn das Paket inzwischen etwas anderes sagt), außer es dürfte dadurch niemand mehr. Ohne Angabe braucht ein lesendes Werkzeug R, ein schreibendes C, U, D und X. Nach der Übernahme beginnt eine neue App mit einer Kopie der Spalte für neue. Über HTTP: `PUT /api/rights` `{ change: { column, row, rights, grant } }`, `POST /api/rights/undo` `{ id }`; die GET-Antwort hat `table` mit dem, was je Werkzeug am Ende gilt, den letzten Änderungen und in `closed` dem, was seit der Übernahme zu sein kann, weil sein Paket nicht geladen war. Mehr zu erlauben braucht eine frische Anmeldung, Entziehen nicht.

Mit `grant: "yes"` in der Spalte einer Verbindung oder eines Schlüssels laufen deren Aufrufe ohne Rückfrage, auch wo die Vorgabe des Werkzeugs bei der Person nachfragt. Eine Zeile der Person oder ihrer Rolle, die nachfragt oder ablehnt, gilt weiter. `rights.neededUnasked({ account, tool, through, args })` nennt die Rechte, die so eine Änderung erlauben muss, damit die Rückfragen enden, oder null, wenn sie es nicht täte, für eine Schaltfläche neben einer Rückfrage; `columnOfApp(through)` nennt die Spalte.

**Zusätzliche Rechte von API-Schlüsseln.** Eine App darf eigene Rechte nennen, die ein Schlüssel bewusst bekommt, etwa Ablagos „Passwörter lesen“: `new ApiKeys({ …, extras: [{ id: "passwords", title: { en: "Read passwords", de: "Passwörter lesen" }, help: { en: …, de: … }, levels: ["read", "write"] }] })`. Ein Schlüssel speichert die Ids, die er beim Anlegen bekam (`POST /api/keys` `{ …, extras: ["passwords"] }`, aufgeführt in `GET /api/keys/options`); eines zu geben braucht eine frische Anmeldung und schickt den Hinweis wie bei einem Schlüssel, der mehr liest (`noticeText(…, extras)`). Die App fragt `access.has("passwords")` (`ApiKeys.access`), ein Werkzeug `context.has?.("passwords")`: wahr für die Person im Browser und für einen Schlüssel, der es bekam, falsch für jeden anderen Schlüssel und für KI-Verbindungen, über REST wie über MCP (`hasExtra(through, id)`). Ein Recht, das die App nicht mehr nennt, gilt als nicht gegeben.

## 7. Bestätigung vor einer Änderung

```ts
const confirmations = new Confirmations(store, log, clock, rights);

const result = await confirmations.run({
  actor: access.actor,
  tool: "pantry.add",
  through: { scopes: access.scopes },
  args: { item, amount },
  token: confirmation ?? null,
  preview: async () => `Würde ${amount} × ${item} hinzufügen.`,
  run: async () => zumVorratHinzufuegen(item, amount),
});
// "preview": result.preview zeigen, die Person fragen, mit result.token erneut aufrufen
// "done": die Änderung lief; "denied": Berechtigungen oder Token passten nicht
```

Das Token gilt einmal, fünf Minuten lang, nur für dieselbe Person, Verbindung, dasselbe Werkzeug und dieselben Argumente.

## 7a. Die App fragt die Person selbst

Das Token aus Abschnitt 7 zeigt, dass der Aufrufer zweimal gefragt hat, nicht dass eine Person zugestimmt hat: Ein KI-Assistent kann es von sich aus zurückschicken, ein Skript mit API-Schlüssel genauso. Mit `approvals` bekommt der Aufruf eines KI-Assistenten (einer Verbindung) oder eines API-Schlüssels kein Token. Die App hält den Aufruf an, sagt der Person Bescheid und führt ihn erst nach ihrem Ja aus:

```ts
const push = new WebPush({ settings: store.settings, key, subject: publicUrl, clock });
const approvals = new Approvals({ store, log, clock, push, url: `${publicUrl}/approvals` });
const confirmations = new Confirmations(store, log, clock, rights, requests, approvals);
accounts.onAccessEnded((id) => approvals.endAccount(id));
accounts.onAccessEnded((id) => push.endAccount(id));

approvalRoutes({ approvals, push, authenticate }); // /api/approvals und /api/push, für alle Angemeldeten
webAppRoutes({
  name,
  start: "/workbench",
  icons: { 192: png192, 512: png512 },
  background: "#ffffff",
});
```

- **Der Aufruf wartet.** Höchstens 40 Sekunden (`holdMs`, unter den 60 Sekunden, die viele Proxys erlauben), dann erfährt der Aufrufer, dass die App noch wartet (über REST: 202 mit `status: "waiting"`), und ruft mit denselben Argumenten noch einmal auf. Die Person hat 10 Minuten; ein Ja gilt für einen Aufruf innerhalb von 5 Minuten, ein Nein lehnt denselben Aufruf eine Minute lang ab, ohne noch einmal zu fragen.
- **Nur die Person antwortet,** angemeldet im Browser: kein KI-Assistent, kein API-Schlüssel, kein Admin, der als sie angemeldet ist. Sie sieht die Vorschau und die Eingabe, wie sie geschickt wurde (Geheimnisse verdeckt).
- **Eine Freigabe** lässt eine Verbindung oder einen API-Schlüssel ein System 15 oder 60 Minuten lang ohne Rückfrage ändern. Vor einem Aufruf, der löschen kann, wird jedes Mal gefragt; dazu zählt jedes Werkzeug, das seine `rights` nicht nennt (Abschnitt 6). Ebenso vor jedem Lesen, für das die Berechtigungen eine Rückfrage verlangen (`reads` in der Anfrage): Eine Freigabe gilt für Änderungen.
- **Mitteilungen** gehen über den Push-Dienst des Browserherstellers (Web Push), verschlüsselt für das Gerät. Er erfährt die Adresse der App (`subject`), nicht den Text. Der Server erreicht nur die bekannten Push-Dienste und braucht dafür einen Weg ins Internet. Auf iPhone und iPad muss die Seite auf dem Home-Bildschirm liegen (iOS 16.4 oder neuer); verlinke Manifest und Symbol in der Seite: `<link rel="manifest" href="/app.webmanifest">`, `<link rel="apple-touch-icon" href="/app-icon-192.png">`. `webAppRoutes` gehört dorthin, wo keine Sitzung nötig ist.
- **Ob eine hinausging,** steht im Protokoll (`approval.notify`, bei einem Fehler mit dem Grund) und beim Gerät (`sentAt`, `failedAt`). Ist der Push-Dienst überlastet oder nicht erreichbar, wird es nach 5 Sekunden, 30 Sekunden und 2 Minuten noch einmal versucht, solange die Rückfrage wartet. „Verschickt“ heißt: Der Push-Dienst hat sie angenommen. Ob das Handy sie gezeigt hat, erfährt keine App: Ein Handy ohne Verbindung, ein Fokus oder die Einstellungen des Handys können sie weiterhin zurückhalten.
- **Ein Gerät, das keine mehr bekommt,** steht unter `lost` von `GET /api/push`: Sein Push-Dienst kennt es nicht mehr, oder der Schlüssel zum Unterschreiben ist ein anderer. Rufe `renewPush(browserPush(), send)` aus `@basis-app/workbench` auf, wenn eine angemeldete Person die App öffnet; es schaltet sie dort ohne Rückfrage wieder ein, sofern der Browser sie noch erlaubt. `<ApprovalsPage>` macht das von selbst. Eine App mit eigener Seite zeigt auch `lost`.
- **Der Schlüssel,** der Mitteilungen unterschreibt, ist mit dem Serverschlüssel versiegelt; melde `pushKeyKind(store.settings)` bei `Encryption` an, damit ein Schlüsselwechsel ihn erreicht.
- Aufrufe einer Person im Browser behalten das Token. Ein Schlüssel, der ohne Rückfrage ändern soll, muss es in seiner Spalte der Berechtigungen „ohne Rückfrage“ dürfen (`setGrant` mit `yes`).

In der Werkbank: `APPROVALS_AREA` und `<ApprovalsPage>` aus `@basis-app/workbench`.

## 8. Das Protokoll

Jeder Dienst schreibt ins Protokoll: Anmeldungen, Kontoänderungen, Berechtigungen, OAuth-Verbindungen, Werkzeugaufrufe mit `previewed` und `confirmed`. Ein Werkzeugaufruf nennt die verbundene App (`app`); ein schreibendes Werkzeug behält zusätzlich Vorschau und Ergebnis als Text (`preview`, `result`, je auf 2000 Zeichen gekürzt), damit das Protokoll zeigt, was geändert wurde. Werkzeugtexte enthalten nie Geheimnisse. Die Einträge sind per Hash verkettet; `log.verify()` findet einen veränderten Eintrag. Admins lesen alles, alle anderen nur ihre eigenen Einträge: `log.read(account, { action: "tool.call" })`. Schreib nie Geheimnisse in `details`.

## 8a. Konto- und Protokoll-Routen für die Workbench

`accountRoutes({ store, accounts, passwords: password, sessions, secondFactor, oauth, links, authenticate })` liefert JSON für das eigene Konto unter `/api/account` (Profil, Bild, E-Mail, Passwort, angemeldete Geräte, zweiter Faktor, verbundene Apps) und für Admins unter `/api/accounts` (Liste, Anlegen mit Einladung, Ändern, Sperren, Löschen, Links, zweiten Faktor zurücksetzen, Sitzungen). `logRoutes({ log, retention, authenticate })` liefert `/api/log` (filtern und blättern; Admins sehen alles, alle anderen ihre eigenen Einträge), `/api/log/verify` und `/api/log/retention`. Die Seite „Mein Konto“ der Workbench baut darauf auf.

`authenticate` ist meist `async (req) => (await sessionOf(sessions, req, info))?.actor ?? null`. Änderungen gehen nur als JSON; eine Ablehnung antwortet `{ error, code }` mit einem festen Satz in der Sprache der Person, und `code: "not-fresh"` heißt: Schick die Person zu `/signin/fresh?next=…` und versuch es danach noch einmal.

**Status, Verwaltungsbereiche und Abwesenheit.** Mit `adminAreas: new AdminAreas(store, log, clock)` und `absences: new Absences(store, log, clock)` tragen die Zeilen von `/api/accounts` auch `lastActiveAt`, `activeNow` (aktiv in den letzten `ACTIVE_MINUTES`, 15 Minuten), `adminAreas` und `absence`. `adminAreas` ist `null` für die gesamte Verwaltung (Vorgabe für Admins), eine Liste von Workbench-Bereichen oder `[]` für Personen, die nichts verwalten; `adminAreas.managedAreas(actor)` passt auf den `Rights`-Anschluss der Workbench. Lesen dürfen alle Admins; Verwaltungsrechte vergeben und das Konto eines anderen Admins ändern braucht die gesamte Verwaltung und eine frische Anmeldung (sonst 403 `full-admin`). `DELETE /api/accounts/:id/sessions/:sessionId` meldet ein Gerät ab. Eine Abwesenheit ist `{ on, from, to, deputyId }` mit Tagen als `YYYY-MM-DD`; Personen setzen ihre eigene mit `PUT /api/account/absence`, Admins mit `PATCH /api/accounts/:id`, und `absences.deputyFor(accountId, day)` sagt der App, wer vertritt (höchstens drei Schritte entlang einer Kette). Ohne `absences` tragen die Zeilen kein `absence`, und die Benutzerseite der Workbench lässt den Abschnitt „Vertretung“ weg (eine App ohne Aufgaben zum Weitergeben, etwa CustosHome).

**Anmeldeschutz.** Admins legen fest, von wem ein zweiter Faktor verlangt wird: `GET /api/account/second-factor/requirement` gibt `{ requirement: { admin, person } }`, und `PUT` mit `{ admin?, person? }` schaltet um (frische Anmeldung, im Protokoll als `second-factor.requirement`). Standardmäßig ist die Pflicht aus. Ein Passkey erfüllt sie auch. Sie gilt für Anmeldungen ab dann: Wer noch keinen zweiten Faktor hat, richtet ihn bei der nächsten Anmeldung ein, und laufende Sitzungen bekommen einen Hinweis. Die Passkey-Pflicht hat ihre eigene Route, `/api/passkeys/requirement` (`passkeyRoutes`). Beide stehen der gesamten Verwaltung und den Bereichen `sign-in-protection` und `users` offen; `own` in der Antwort sagt, ob die anfragende Person es selbst schon eingerichtet hat.

**Was eine Pflicht schließt.** Die App tut dafür nichts: `SignInFlow` sagt es den Sitzungen, und für `sessionOf` ist eine Person, der das Vorgeschriebene noch fehlt, nicht angemeldet. Jede Seite führt dann über `/signin` zu `/signin/required`. Dort steht, was fehlt, und man richtet einen Passkey oder die Authenticator-App ein; danach geht es dort weiter, wo die Person hinwollte.

![Was eine Pflicht noch verlangt, bevor die App aufgeht](../screenshots/server/required.de.png)

- Bis dahin ist nur offen, was hier genannt ist: diese Seite, das Einrichten des zweiten Faktors (`/signin/second-factor`), die eigenen Passkeys, die Bestätigung, dass man es ist, und das Abmelden. Die Konten anderer, die Pflicht selbst und die Anmeldung als andere Person bleiben zu.
- Wer sich um den Anmeldeschutz kümmert, kann auf dieser Seite die Pflicht für Admins mit einer frischen Anmeldung ausschalten. So sperrt sich niemand damit aus.
- Eine Sitzung, die schon vorher lief, geht weiter. `setUp` in `GET /api/account` ist dann `passkey` oder `second-factor`, und `SetUpNotice` aus `@basis-app/workbench` zeigt den Hinweis mit dem Weg dorthin.
- Ein Passkey zählt für beide Pflichten nur mit der festen https-Adresse (`publicUrl`). Ohne sie bietet die Seite ihn nicht an.
- Ein Admin, der als andere Person angemeldet ist, wird nicht aufgehalten, wenn dieser Person etwas fehlt.
- Nach einer Anmeldung über einen Anbieter fragt die App auch ihren eigenen zweiten Faktor ab, wenn die Person einen hat, und eine Pflicht gilt dort ebenso. API-Schlüssel und verbundene Apps laufen weiter.

`GET /api/account/sign-in-protection` gibt `{ settings: { account, address, exceptions }, blocks, address, fresh }`: die erlaubten Fehlversuche und die Minuten einer Sperre, was nie gesperrt wird, die Sperren, die gerade gelten, und die Adresse der anfragenden Person (gib dafür `info` der Anfrage mit: `accountApi(request, info)`). `PUT` speichert `account`, `address` und `exceptions`; Lockern braucht eine frische Anmeldung. `POST …/unlock` mit `{ kind, email, address }` hebt eine Sperre auf. Alle drei stehen der gesamten Verwaltung und den Bereichen `sign-in-protection` und `users` offen. `accountRoutes` bietet sie immer an, mit einem `SignInGuard` auf demselben Speicher; einen mit eigenen `options` gibst du als `guard` mit.

`oidcRoutes` bietet die Einstellungen der Anmeldung über einen Anbieter unter `/api/oidc` an. Speichern braucht eine frische Anmeldung und mit `adminAreas` die gesamte Verwaltung, denn der Anbieter bestimmt, wer sich als wer anmeldet.

In der Werkbank ist das alles der Bereich **Anmeldeschutz**. Er kommt mit `USERS_AREA` mit, und die Werkbank zeigt dort `SignInProtectionPage` ohne Inhalt von der App. Teile, deren Routen die App nicht anbietet, fehlen. Eine App mit eigener Seite gibt sie als Inhalt von `sign-in-protection` zurück.

**Aufbewahrung.** `new LogRetention(store, log, clock)` behält alles, bis ein Admin die Tage festlegt (30 bis 3650, frische Anmeldung). `retention.start()` kürzt alle sechs Stunden ältere Einträge; die Änderung und jedes Kürzen stehen im Protokoll.

## 8b. Kontoseiten ohne Workbench

Eine App ohne eigene Oberfläche gibt `pageRoutes` die Dienste mit und bekommt die Kontoseiten als schlichtes HTML, auf Deutsch und Englisch, mit Tastatur und Screenreader bedienbar:

```ts
pageRoutes({
  site: "Demo pantry",
  flow,
  sessions,
  oauth,
  links,
  account: { accounts, passwords: password, secondFactor },
  brand: { accent: "#2f6f4f", logo: markSvg }, // optional; #rgb oder #rrggbb, accentInk ist sonst Weiß
});
```

- `/account`: Name und Sprache, E-Mail-Adresse, Passwort (beendet alle anderen Sitzungen), der zweite Faktor, angemeldete Geräte mit „Dieses Gerät“ und Abmelden eines oder aller anderen, ein Link zu den verbundenen Apps.
- `/account/second-factor`: Einrichten mit QR-Code und dem Schlüssel zum Abtippen, danach die zehn Wiederherstellungscodes, einmal angezeigt und zum Ausdrucken; neue Codes; entfernen.
- `/admin/accounts` (Admins): alle Konten mit Rolle, zweitem Faktor, „noch kein Passwort“ und offenen Links; Konto mit Einladungslink anlegen; sperren, entsperren, neuer Passwort-Link (auch als QR-Code), zweiten Faktor entfernen.

Schritte, die eine frische Anmeldung brauchen, führen über `/signin/fresh` und zurück; danach schickt die Person das Formular noch einmal. `brand` wird als `/_basis/brand.css` ausgeliefert und von jeder Seite eingebunden. `brand.logo`, das Zeichen der App als ein SVG-Dokument, wird als `/_basis/logo.svg` ausgeliefert, steht auf jeder Seite neben dem Namen der App und ist das Symbol im Browser-Tab; eine Regel `prefers-color-scheme: dark` darin folgt dem dunklen Modus. `accentDark` und `accentDarkInk` geben den Akzent für den dunklen Modus; ohne sie behält der dunkle Modus den Akzent von `@basis-app/ui`. Eine Marke nur mit Zeichen behält die Farben von `@basis-app/ui`. Eine eigene Seite der App (etwa die Einrichtung) zeigt es mit `pageAssets({ logo })` und `layout(…, { logo: true })`. Das Einhängen unter einem Pfad-Präfix folgt in einer späteren Version.

![Mein Konto](../screenshots/server/account.de.png)
![Zweiten Faktor einrichten](../screenshots/server/second-factor.de.png)
![Wiederherstellungscodes](../screenshots/server/recovery-codes.de.png)
![Konten](../screenshots/server/accounts.de.png)

## 8c. Als andere Person anmelden

Ein Admin mit der gesamten Verwaltung kann sich bis zu einer Stunde als eine andere Person anmelden, um zu sehen und zu beheben, was diese Person sieht, ohne je nach ihrem Passwort zu fragen (Glossar: „Fehler nachstellen“).

```ts
import { SignInAs } from "@basis-app/server";

const signInAs = new SignInAs({ store, log, clock, sessions, adminAreas }); // adminAreas optional
pageRoutes({ …, signInAs }); // bedient /signin/as und /signin/back, zeigt den Balken, bietet es in /admin/accounts an
accountRoutes({ …, signInAs }); // GET /api/account nennt `signedInAs` und `signInAsNotices`
```

- **Wer, von wo.** Nur ein Admin mit der gesamten Verwaltung startet es, aus der eigenen Sitzung und frisch angemeldet: ein Formular `POST /signin/as` mit `account` und `next` (die Benutzerseite der Workbench: `<UserDetail signInAs="/signin/as" … />`). Nie für einen anderen Admin, ein gesperrtes Konto oder sich selbst. KI-Verbindungen und API-Schlüssel können es nie starten, und so eine Sitzung startet keine weitere.
- **Die Sitzung kennt beide.** Eine neue Sitzung der Person (`bas_as_…`) beginnt neben der des Admins, die bleibt und in einem zweiten Cookie wartet. `sessionOf` gibt dem Akteur `signedInBy: { id, name }`. Jede Seite von `pageRoutes` zeigt „Angemeldet als ‹Name› · Zurück zum eigenen Konto“; die eigenen Seiten der App zeigen es mit `account.signedInAs` der `AppBar` (oder `SignedInAsBar`) aus `@basis-app/ui`. `POST /signin/back` beendet es und bringt die eigene Sitzung des Admins zurück; Abmelden beendet beide.
- **Nichts Heikles.** In so einer Sitzung antworten Passwort, E-Mail-Adresse, zweiter Faktor, Passkeys, API-Schlüssel, zugelassene KI-Assistenten, Notfallblatt, Verwaltungsrechte und Verwaltungsmodus mit 403 und einem klaren Satz (`code: "signed-in-as"`, `SignedInAs`); sie ist nie frisch und nie Admin. Eigene heikle Routen einer App rufen `refuseSignedInAs(actor)`.
- **Protokolliert.** Beginn und Ende stehen im Protokoll (`signin.as`, `signin.as.end`), und jeder Eintrag aus so einer Sitzung nennt den Admin als `details.signedInBy`.
- **Die Person erfährt es.** Nach ihrer nächsten Anmeldung sieht die Person „‹Admin› war am ‹Datum› als du angemeldet“ (`/account/notices`, „Mein Konto“ der Workbench), bis sie es bestätigt; der Admin kann das nicht für sie tun.
- **Es endet von selbst** nach einer Stunde (`maxMs`), wenn die eigene Sitzung des Admins endet, wenn der Admin gesperrt, gelöscht wird oder die gesamte Verwaltung verliert, und wenn die Person Admin wird. Eine Sitzung ohne ihren Eintrag gilt nicht (sicher geschlossen).

![Als andere Person angemeldet: der Balken auf jeder Seite](../screenshots/server/sign-in-as.de.png)
![Der Hinweis bei der nächsten Anmeldung der Person](../screenshots/server/sign-in-as-notice.de.png)
![Werkbank: Benutzer → eine Person → Zugang → Fehler nachstellen](../screenshots/workbench/users-sign-in-as-de.png)

## 9. Notfallzugang

Wenn sich kein Admin mehr anmelden kann, öffnet sich der Zugang nur lokal ([ADR 0001](../adr/0001-server-technology.de.md)). Wer in den Datenordner schreiben kann, legt dort eine Datei `RESCUE` an; der Server schaut alle 30 Sekunden nach.

```ts
import { join } from "node:path";
import { Rescue } from "@basis-app/server";

const rescue = new Rescue({
  store,
  log,
  clock,
  accounts,
  passwords: password,
  secondFactor,
  file: join(dataDir, "RESCUE"),
  publicUrl: "https://pantry.example.org",
  notify: async (event, admins) => {
    // zum Beispiel: allen anderen Admins mailen, dass der Notfallzugang benutzt wurde
  },
});
rescue.start();
// und an die Seiten geben, damit /rescue/<token> erreichbar ist:
pageRoutes({ site: "Demo pantry", flow, sessions, oauth, rescue });
```

Was die Person tut, die den Server betreibt, zum Beispiel mit Docker:

```sh
# als Besitzer des Datenordners
owner=$(docker exec pantry stat -c %u:%g /data)
# ein neuer Admin „Emergency admin <Datum>“ ohne Passwort
docker exec --user "$owner" pantry sh -c 'echo EMERGENCY_ACCESS > /data/RESCUE'
# oder: ein neues Passwort für einen bestehenden Admin
docker exec --user "$owner" pantry sh -c 'echo "EMERGENCY_ACCESS admin@example.org" > /data/RESCUE'
# eine halbe Minute später steht der Einmal-Link in der Datei
docker exec --user "$owner" pantry cat /data/RESCUE
```

Der Befehl läuft als Besitzer des Datenordners: Ohne `--user` wäre es root, und mit `cap_drop: [ALL]` darf root nicht in einen Ordner schreiben, der jemand anderem gehört.

- Der Link gilt **einmal** und **15 Minuten** lang; danach löscht sich die Datei selbst. Er führt zu einer Seite, auf der man ein neues Passwort festlegt. Ein Passwort steht nie auf der Platte.
- Bei einem bestehenden Admin beendet der Link außerdem alle seine Sitzungen und entfernt seinen zweiten Faktor.
- Jeder Schritt steht im Protokoll mit `via: "rescue"` (`rescue.link`, `rescue.used`, `rescue.file` für eine Datei ohne Schlüsselwort), und `notify` sagt den anderen Admins Bescheid. Schlägt `notify` fehl, wird das protokolliert, der Zugang geht trotzdem.
- Ohne den Link ist über HTTP nichts erreichbar.
- `rescue.open(actor)` listet Notfall-Admins, die noch aktiv sind und noch ihren vergebenen Namen tragen. Zeig sie Admins als roten Hinweis, bis jemand das Konto umbenennt, sperrt oder löscht.
- Eine App mit eigener Konsole kann stattdessen `rescue.issue()` (oder `rescue.issue("admin@example.org")`) aufrufen und den Link ausgeben.
- **Das Wort und der Ort einer früheren Version.** Eine App, die auf das Paket umzieht, behält, was ihr eigenes Handbuch gedruckt hat: `keywords: ["NOTFALLZUGANG"]` nimmt auch dieses Wort (in beliebiger Schreibung, mit oder ohne Adresse), und `alsoIn: schluesselOrdner` sucht eine Datei `RESCUE` auch in diesem Ordner, etwa neben der früheren Schlüsseldatei. Die Antwort steht in der Datei, die gefragt hat. Eine Datei mit einem unbekannten Wort wird wie bisher protokolliert (`rescue.file`, `reason: "unknown-keyword"`) und bekommt einen Hinweis, welche Wörter gelten; der Hinweis löscht sich nach 15 Minuten wie ein Link.

## 10. In claude.ai verbinden

1. Die App hinter https betreiben (zum Testen `cloudflared tunnel --url http://localhost:3000`) und `issuer` auf diese Adresse setzen.
2. In claude.ai: **Einstellungen → Connectoren → Eigenen Connector hinzufügen**, Adresse `https://…/mcp`.
3. Claude meldet sich selbst an, öffnet die Anmeldeseite und dann die Einwilligungsseite. Nach „Erlauben" hat Claude ein Token für diese Person.
4. Personen sehen und trennen ihre Apps unter `/account/apps`.

**Neue KI-Assistenten anlernen.** Wie beim Anlernen eines Zigbee-Geräts wird ein neuer KI-Assistent nur angenommen, solange ein Admin das Anlernen geöffnet hat: Werkbank → KI-Assistenten → „Neuen KI-Assistenten 2 Minuten lang zulassen“ (`PUT /api/assistants/pairing` mit `{ "open": true }`, frische Anmeldung). Ein Countdown zeigt die verbleibende Zeit; das Anlernen schließt nach der ersten neuen Zulassung oder wenn die Zeit um ist, und das Protokoll hält Öffnen, Schließen und die angelernte App fest. Solange es geschlossen ist, sagt die Zustimmungsseite das und bietet kein „Erlauben“. Wie bisher bleibt: Ein KI-Assistent, den die Person schon zugelassen hat (dieselbe App, dieselbe Rücksprungadresse, auch wenn Claude sich neu anmeldet), und einer, den ein Admin eingerichtet hat, verbinden sich jederzeit wieder. Eine App ohne den Werkbank-Bereich gibt dem `OAuthServer` `pairing: "open"` mit und nimmt jeden KI-Assistenten an, wie die Demo; `oauth.openPairing(actor, seconds)` und `oauth.closePairing(actor)` dienen einem eigenen Schalter der App.

Schritt für Schritt mit der Demo (`npm run demo`, dann der Tunnel; danach zeigt `/api/log?action=tool.call` die Vorschau und die bestätigte Ausführung): [`examples/demo/README.de.md`](../../examples/demo/README.de.md).

## 11. Container-Start

Die App läuft als der Benutzer, der ihren Datenordner schreiben darf, nie als root. Das Image startet als root (kein `USER`), und die Startdatei ruft `startContainer`, bevor sie die App lädt:

```ts
import { startContainer } from "@basis-app/server";

await startContainer({
  app: "CustosHome",
  dir: process.env.CUSTOSHOME_DATA_DIR ?? "/data",
  port: Number(process.env.CUSTOSHOME_PORT ?? 8080),
  sockets: [process.env.CUSTOSHOME_DOCKER_SOCKET ?? "/var/run/docker.sock"],
});
await import("./main.ts");
```

- Ein Datenordner eines normalen Benutzers (zum Beispiel eines NAS-Benutzers) wird als dieser Benutzer genutzt; nichts wird geändert.
- Ein Ordner von root, als Benutzer oder Gruppe, oder ein fehlender wird angelegt, und was root gehört, geht an den Benutzer des Images (`node`, 1000:1000).
- Jeder gemountete Socket in `sockets` bringt seine Gruppe mit, ausgelesen am Socket; nie die Gruppe root.
- Dann wird root endgültig abgegeben, und eine Schreibprobe läuft.

Der Container hält nie einfach an. Ist der Ordner nicht beschreibbar, öffnet `startContainer` den Port der App mit der Startseite: Sie nennt den Ordner, beide IDs und die Abhilfe (`sudo chown -R 1000:1000 …`), verlinkt die [Hilfeseite](../manual/start-problems.de.md) und prüft alle 10 Sekunden erneut. Sobald der Ordner beschreibbar ist, gibt sie den Port frei und kehrt zurück, und die App startet ohne Neustart. Kann root nicht abgegeben werden (kein `SETUID`/`SETGID`), nennt die Seite die Zeilen, die die Compose-Datei braucht, und die App wird nie geladen, sodass nichts von ihr als root läuft. `startAsDataOwner` allein tut dasselbe ohne Seite und wirft das Problem.

Dieselbe Erklärung gilt im eigenen Start der App: `startup.fail(error)` erkennt ein `StartProblem` und die üblichen Node.js-Fehler (`EACCES`/`EPERM`/`EROFS` mit Pfad, `ENOSPC`, `ECONNREFUSED` …, siehe `startProblemOf`) und zeigt den Text des Problems in der Sprache des Browsers mit einem Link auf seinen Abschnitt der Hilfeseite (`helpUrl` setzt eine eigene Seite der App, `null` keine). `/api/status` und die 503-Antworten tragen `problem` mit seinem Code. `startup.retry()` geht für eine App, die es erneut versucht, zurück auf „startet“. Andere Fehler zeigen weiter nur den Schritt; ihre Meldung geht nur ins Protokoll.

In der Compose-Datei: `cap_drop: [ALL]`, `cap_add: [SETUID, SETGID, CHOWN]`, `security_opt: ["no-new-privileges:true"]`. Ohne root gestartet (`docker run --user`, außerhalb eines Containers) läuft nur die Schreibprobe.

### Einstellungen aus Home Assistant

Home Assistant zeigt die Optionen einer App als Formular und schreibt die Antworten vor jedem Start nach `/data/options.json`. `takeHomeAssistantOptions` ergänzt, was die Umgebung nicht sagt, mit dem Präfix der App: Aus `public_url` wird `DOMUSPAGINA_PUBLIC_URL`. Rufe es in der Startdatei als Erstes auf, bevor ein Modul geladen wird, das eine Einstellung liest; deshalb wird `settings.js` erst danach geladen:

```ts
import { startContainer, takeHomeAssistantOptions } from "@basis-app/server";

takeHomeAssistantOptions({ prefix: "DOMUSPAGINA" });
const { dataDir, port } = await import("./settings.js");
await startContainer({ app: "DomusPagina", dir: dataDir, port });
await import("./main.js");
```

- Eine gesetzte Variable gewinnt gegen die Option. Eine leere Variable oder Option gilt als nicht gesetzt.
- Ja und Nein werden zu `1` und `0`, eine Liste zu Text mit Kommas. Gruppen von Optionen bleiben außen vor.
- Das Protokoll nennt die Variablen, nie ihre Werte. Ohne die Datei, also außerhalb von Home Assistant, passiert nichts.
- Biete nur an, was von Haus zu Haus anders ist, etwa die öffentliche Adresse. Port und Datenordner stehen im Container fest.

Welche Optionen das Formular zeigt, steht in der `config.yaml` der App in [homeassistant-apps](https://github.com/motom001/homeassistant-apps/blob/main/docs/add-an-app.de.md):

```yaml
options: {}
schema:
  public_url: url?
```

## 12. Der erste Start

Solange niemand die App eingerichtet hat, führt jede Seite zu ihrem Einrichtungsassistenten. Wer ihn durchgeht, wird Admin und ist angemeldet; im Protokoll steht kein Passwort und kein Code.

```ts
import { FirstSetup, firstSetupRoutes } from "@basis-app/server";

const setup = new FirstSetup({ store, accounts, passwords });
const firstSetup = firstSetupRoutes({ setup, sessions, page: "/setup", home: "/" });

return chain(firstSetup, passkeyPages, pages, api, start); // als Allererstes, noch vor der Anmeldung
```

- `GET /api/setup` antwortet `{ open, minLength }`. `POST /api/setup` mit `{ name, email, password, locale }` legt den Admin an und setzt das Sitzungs-Cookie; was nicht passt, kommt als `{ error }` zurück, und der Assistent hat für jeden Fall einen Satz.
- Solange die Einrichtung offen ist, führt jedes GET, das HTML möchte, zu `page`; diese Seite liefert deine App mit [`FirstSetup` aus `@basis-app/ui`](setup.de.md). Danach führt `page` zu `home`.
- **Ein einziges Konto, egal welcher Art, schließt die Einrichtung für immer.** Eine genutzte App fällt nie dorthin zurück, auch nicht nach einem Update auf diese Version. Von zwei Leuten gleichzeitig kommt nur der erste hinein (innerhalb eines Prozesses).
- **Wer die frische App zuerst öffnet, wird ihr Admin.** Das ist Absicht: Ein Code im Protokoll war für alle eine Hürde. Sag deinen Admins, dass sie die App direkt nach dem Start einrichten, bevor sie sie ins Internet öffnen; der Assistent sagt es auch.

### Mit Einrichtungscode

Der übliche erste Start hat keinen Code. Für eine App, die trotzdem nach einem fragen möchte, gibt es `SetupCode`: Solange die App keinen Admin hat, fragt ihre Einrichtungsseite danach. Der Admin öffnet die übliche Adresse der App, auch hinter dem Reverse Proxy, und tippt den Code ein; niemand kopiert einen Link aus dem Protokoll.

```ts
import { SetupCode } from "@basis-app/server";

const setupCode = new SetupCode({ folder: dataDir });
await setupCode.provide(); // derselbe Code über Neustarts, in <data>/SETUP_CODE (0600)
console.log(setupCode.logLines("CustosHome").join("\n"));

// im Formular: "ok" | "wrong" | "missing" | "locked" (zehn falsche Codes sperren zehn Minuten) | "done"
if (setupCode.check(form.get("code")) === "ok") {
  // … den Admin anlegen …
  await setupCode.remove();
}
```

Leerzeichen, Striche und Kleinbuchstaben im eingetippten Code spielen keine Rolle. Die Seite sagt, wo der Code steht: im Protokoll des Containers und in der Datei `SETUP_CODE` im Datenordner.

**Von zu Hause ohne Code**. Ohne weitere Angabe tippt jeder den Code ein. Drei Einstellungen machen den ersten Start leichter, ohne die App für Fremde offen zu lassen:

```ts
import { SetupCode, isLocalClient, ownSetupCode, setupCodeWindow } from "@basis-app/server";

const mode = "outside"; // "always" (Vorgabe) | "outside" | "never"
const own = ownSetupCode(process.env.CUSTOSHOME_SETUP_CODE); // { code } | { problem } | null
const setupCode = new SetupCode({
  folder: dataDir,
  mode,
  own: own && "code" in own ? own.code : null,
  windowMinutes: setupCodeWindow(process.env.CUSTOSHOME_SETUP_WINDOW, mode),
});

const local = isLocalClient(info.address); // RequestInfo.address
await setupCode.checkShared(code, local); // wie check; dazu "not-local" (Modus "never", von außen)
```

- **`mode`**: `outside` fragt nur Leute von außerhalb des Heimnetzes. Mit `never` gibt es keinen Code, und die Einrichtung geht nur aus dem Heimnetz; von außen ist die Antwort `not-local`. „Lokal“ ist die Adresse, die der Server glaubt, nie ein Gateway seiner eigenen Netze.
- **`windowMinutes`**: In den ersten Minuten nach jedem Start braucht niemand den Code. Wer dann anfängt, darf zu Ende einrichten: `issuePass(local)` gibt diesem Browser einen Ausweis, den er statt des Codes mitschickt. Er gilt höchstens zwei Stunden und ist nach der Einrichtung wertlos.
- **`own`**: ein vorab gewählter Code, für jemanden, der den Container für eine andere Person startet. `ownSetupCode` lehnt kurze und einfache ab. Er steht nicht im Protokoll.
- **Mehrere Prozesse**: Der erste ruft `provide()` auf, die anderen `adopt()`. Nach `shareCounter(shortState)` zählen falsche Codes in `checkShared` für alle zusammen.

## 13. Konten aus dem eigenen Speicher einer App übernehmen

Eine App, die ihre Konten bisher selbst gehalten hat, übernimmt sie einmal in das Paket, bevor sie dessen Routen ausliefert. Niemand setzt ein neues Passwort, richtet einen neuen zweiten Faktor ein oder verteilt einen neuen Schlüssel. Die App liest ihren eigenen Speicher und übergibt die Daten in einer allgemeinen Form; das Paket kennt keine App.

```ts
import { AuditLog, importAccounts, keyFingerprint } from "@basis-app/server";

const data = {
  source: "ablago", // fürs Protokoll
  accounts: [
    {
      id: "…", // bleibt, damit alles, was die App je Person führt, weiter passt
      email: "ada@example.org",
      name: "Ada",
      role: "admin",
      adminAreas: null, // null = gesamte Verwaltung, oder eine Liste von Workbench-Bereichen
      locale: "de",
      locked: false,
      createdAt,
      updatedAt,
      lastSignInAt,
      passwordHash: "scrypt$16384$8$5$…$…", // oder Argon2id (PHC)
      totp: { secret: "JBSW…", confirmedAt, lastStep }, // im Klartext, base32 oder Bytes; hier versiegelt
      recoveryCodeHashes: ["…"], // SHA-256 (hex) jedes unbenutzten Codes, groß, ohne Trennzeichen
      passkeys: [
        {
          credentialId,
          publicKey,
          counter,
          name,
          rpId,
          transports,
          multiDevice,
          createdAt,
          lastUsedAt,
        },
      ],
      apiKeys: [
        { name, hash, prefix: "dms_AbC123…", level: "read", expiresAt, createdAt, lastUsedAt },
      ],
      absence: { on: false, from: null, to: null, deputyId: null },
    },
  ],
  emergencySheet: { codeHash, fingerprint: keyFingerprint(key), at, by: "Ada" },
  secondFactorRequirement: { required: { admin: true, person: false }, since: { admin: at } },
};

const check = await importAccounts(store, serverKey, data, { dryRun: true });
// check.counts: accounts, passwords, scryptPasswords, secondFactors, recoveryCodes, passkeys, apiKeys …
// check.problems: [{ code: "duplicate-email", account: "…", field: "email" }, …] – nie ein Wert
await importAccounts(store, serverKey, data, { log: new AuditLog(store, clock) });
```

- **Einmal, ganz oder gar nicht.** Der Import läuft nur auf einem Speicher ohne Konten und schreibt alles in einer Transaktion (`store.imports`, beide eingebauten Speicher haben es). Jedes Problem weist den ganzen Import mit `ImportRefused` ab (sein `report` nennt die Probleme); geschrieben wird dann nichts.
- **Ein Probelauf** (`dryRun: true`) prüft alles und schreibt nichts: eine E-Mail-Adresse doppelt, eine Kennung doppelt, ein Hash, den das Paket nicht prüfen kann (nur Argon2id und scrypt), eine unbekannte Stufe eines API-Schlüssels, ein `tool`-Schlüssel ohne sein Werkzeug, ein Wiederherstellungscode ohne zweiten Faktor, eine Vertretung, die nicht mit übernommen wird, ein kaputter Passkey.
- **Das Protokoll** bekommt einen Eintrag `accounts.import` (`via: "system"`) mit der Quelle und den Zahlen, nie einen Hash, ein Geheimnis oder einen Code.
- **Passwörter** werden übernommen, wie sie sind. scrypt-Hashes werden geprüft und bei der nächsten Anmeldung zu Argon2id.
- **Der zweite Faktor**: Das Geheimnis kommt im Klartext und wird mit dem Serverschlüssel versiegelt, den `SecondFactor` nutzt; mit dem zuletzt benutzten Zeitschritt zählt ein Code von vor dem Umzug nicht noch einmal. Wiederherstellungscodes werden wie von `SecondFactor` gehasht und so übernommen.
- **Passkeys** gelten weiter, solange die Adresse (`rpId`) gleich bleibt.
- **API-Schlüssel** behalten ihren Hash und ihren sichtbaren Anfang. `ApiKeys` bekommt den früheren Präfix, damit sie angenommen werden: `new ApiKeys({ store, earlierPrefixes: ["dms_"] })`. Neue Schlüssel bekommen `bas_key_`. Ein Präfix, der mit `bas_` beginnt, wird abgewiesen.
- **Das Notfallblatt** gilt weiter: Der Hash seines Codes darf SHA-256 oder scrypt sein (`scrypt$N$r$p$salt$hash`), und `Encryption` prüft beides, bis der Code benutzt oder ein neues Blatt gedruckt ist. Gib `Encryption` `store.settings` als `settings`, damit es den Eintrag findet; `fingerprint` ist der des Schlüssels auf dem Blatt, das Blatt gilt also nur als aktuell, solange die Schlüsseldatei dieselbe bleibt.
- **Nicht übernommen:** Sitzungen (alle melden sich nach dem Update einmal neu an; in den Versionshinweisen sagen), offene Einladungs- und Rücksetzlinks (neu schicken), Dienstkonten, die Einstellungen eines Anmeldeanbieters, das eigene Protokoll der App.

### Ablago

Diese Zuordnung ist für eine App, die ihre Konten hierher umzieht. Eine App, die ihre Tabellen behält, nimmt die Prüfungen einzeln ([Abschnitt 16](#16-nur-die-prüfungen-bei-der-anmeldung)).

Die Zuordnung für Ablagos Speicher (`motom001/dms`, Pfade unter `server/src/`). Der Wechsel geschieht in einer Version, mit einer Sicherung davor: importieren, dann die Routen des Pakets ausliefern, dann Ablagos eigene entfernen.

| `ImportedAccount`               | Ablago                                                                                                                                                                                                                                                      |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`, `email`, `name`, `locale` | `benutzer`: id (UUID), E-Mail (Adressen auf `.invalid` gehen durch), Name, `sprache`                                                                                                                                                                        |
| `role`, `adminAreas`            | `verwaltung`: mit dem gesamten Bereich → `admin`, `null`; mit einigen Bereichen → `admin` mit dieser Liste; leer → `person`                                                                                                                                 |
| `locked`                        | `aktiv = false`                                                                                                                                                                                                                                             |
| `passwordHash`                  | `scrypt$N$r$p$salt$hash`, wie gespeichert                                                                                                                                                                                                                   |
| `totp`                          | Einstellung `zweifaktor_<id>`: `geheimnis`, mit Ablagos Schlüssel entschlüsselt (`dms1$…`), ist der base32-Text; `seit` → `confirmedAt`; `letzterSchritt` → `lastStep`                                                                                      |
| `recoveryCodeHashes`            | `codes` derselben Einstellung, wie gespeichert (derselbe SHA-256 des bereinigten Codes)                                                                                                                                                                     |
| `passkeys`                      | Einstellung `passkeys_<id>`: `nr` → `id`, `id` → `credentialId`, `oeffentlich` → `publicKey`, `zaehler` → `counter`, `mehrgeraete` → `multiDevice`, der Rest nach Namen                                                                                     |
| `apiKeys`                       | Tabelle `api_schluessel`: `hash`, `praefix` → `prefix`; `recht` `lesen` → `read`, `schreiben` → `write`, `zaehler` und `betrieb` → `tool` mit Ablagos zwei schmalen Werkzeugen; `passwoerter` → `extras: ["passwords"]` mit diesem Zusatzrecht in `ApiKeys` |
| `absence`                       | `setzeAbwesenheit`: an, von, bis, Vertretung                                                                                                                                                                                                                |
| `emergencySheet`                | der Notfallcode (`konten/notfall.ts`): sein scrypt-Hash und Datum; `fingerprint` von Ablagos Schlüsseldatei (dieselbe Datei wird gelesen)                                                                                                                   |
| `secondFactorRequirement`       | `zweifaktor_pflicht` `{ admin, mitglied }` → `{ admin, person }` mit Datum                                                                                                                                                                                  |

Danach `new ApiKeys({ …, earlierPrefixes: ["dms_"] })` und `new Encryption({ …, earlierCheckWords: ["Ablago"] })`.

## 14. Sicherung: eigene Dateinamen, ZIP, mehrere Prozesse

`new Backups({ folder, sources, settings, backupKey, emergencySheetDownloaded, … })` macht verschlüsselte Sicherungen nach Zeitplan, behält so viele, wie die Aufbewahrung sagt, prüft sie und stellt sie zur Probe wieder her. Drei Optionen sind für Apps, die mehr brauchen:

- **`format`**: die Namen in den Dateien, für eine App, die schon Sicherungen geschrieben hat, bevor sie dieses Paket benutzte. Sie wählt die erste Zeile, den Zweck des Schlüssels, die Endung, die Wörter in den Dateinamen und die Namen in Kopf, Einträgen und Metadaten (`BackupFormat`, Vorgabe `BACKUP_FORMAT`). Der Aufbau bleibt gleich (AES-256-GCM über gzip über Einträge), darum bleiben alte Dateien lesbar. Dasselbe `format` bekommt auch `Offsite`.
- **`envelope`**: `GET /api/backup/<name>/zip` liefert die Sicherung als ZIP: die unveränderte Datei, einen lesbaren Text mit Datum, Anlass, Fingerabdruck, Prüfsumme und den nächsten Schritten und die Angaben als JSON ohne die Person, die sie gestartet hat. Die ZIP entsteht beim Senden, und ein Download lässt sich fortsetzen. `envelope: { app: "CustosHome", region: () => "de-DE" }` genügt; `readme`, `facts` und `help` ersetzen oder ergänzen Texte.
- **`lock`**: Mit mehreren Prozessen auf einem Ordner sichert, prüft oder stellt immer nur einer wieder her, und ein Zeitplan läuft einmal. Mit PostgreSQL: `lock: () => locks.take({ space: 4711 }, "backup")` mit einer `LockConnection` aus `@basis-app/postgres`. Der Stand eines Laufs (`currentRun()`) steht in dem Prozess, der ihn macht; eine App mit mehreren Prozessen fragt also diesen.

**PostgreSQL als Quelle**: `postgresSource` aus `@basis-app/postgres` steht neben `folderSource` und liest die Tabellen ohne pg_dump, siehe [dessen README](../../packages/postgres/README.de.md#sicherung). Eine eigene Quelle, die beim Prüfen etwas außerhalb des Zwischenordners anlegt (zum Beispiel ein zweites Schema), räumt es in `discard` wieder weg und nach einem Neustart in `removeLeftovers`.

**Wiederherstellen ohne zweite Kopie auf der Platte**: Eine Quelle mit `receive` bekommt ihre Einträge, während die Sicherung gelesen wird, statt sie im Zwischenordner zu finden. `postgresSource` füllt so sein zweites Schema, darum liegen keine lesbaren Zeilen auf der Platte. Eine Quelle mit Dateien kann sie in einer Probe prüfen, ohne eine zu schreiben. Ob die Sicherung echt und vollständig ist, steht erst bei `verify` fest. Danach kommen die Quellen von der letzten zur ersten an ihren Platz: Die Dateien sind also da, bevor die Datenbank auf sie zeigt (die Datenbank steht zuerst in der Liste).

Eine App, die rund um das Wiederherstellen schon eigene Worte und Angaben hat, nutzt drei weitere Optionen: `saveTestResult` bewahrt die Ergebnisse der Proben auf, `carriesNotes` sagt, dass die App ihre Angaben zu den Sicherungsdateien selbst in die wiederhergestellten Daten schreibt, und `onStep` von `postgresSource` meldet, was die Datenbank gerade macht. `readBackup`, `readBackupHeader` und `backupChecksum` lesen eine Sicherungsdatei direkt.

**Kopien außer Haus durch Pakete**: `Offsite` kopiert selbst in einen WebDAV-Ordner. Eine App, deren Pakete das tun, nimmt stattdessen `PackageOffsite`, ebenfalls als Haken `offsite`:

```ts
const offsite = new PackageOffsite({
  folder,
  settings,
  packages: { installed, announce, list, fetch }, // so spricht die App mit ihren Paketen
  lock: () => backups.lock(),
  notifyAdmins,
});
const backups = new Backups({ folder, settings, offsite /* … */ });
```

`announce` meldet den Paketen eine neue Sicherung. Die App gibt ihnen drei eigene Aufrufe: `metadata`, `chunk` (die verschlüsselte Datei in Stücken lesen) und `report` (wie weit sie sind). Wie ein Aufruf ausging, gibt sie mit `answered` und `gaveUp` weiter. Ein Paket erreicht nur Sicherungen, die ihm gemeldet wurden, und nie den Schlüssel. `remote()` listet auf, was es nur noch außer Haus gibt, `hide` und `show` räumen diese Liste auf, und `fetchBack` bittet ein Paket um eine Sicherung, die es mit `receive` liefert. Ihren Namen bekommt die Datei erst, wenn Größe und SHA-256 stimmen. `status()` und `notify()` sagen, wenn Kopien scheitern oder mehr als 2 Tage ausbleiben.

Eine ZIP aus so einem Download kommt unverändert in den Sicherungsordner, von Hand oder über das Hochladen. `backups.inZips()` listet sie auf, und Prüfen, Probe und Wiederherstellen lesen die Sicherung an ihrer Stelle in der ZIP. Eine neu gepackte oder abgeschnittene ZIP steht mit dem Grund in der Liste. Die Aufbewahrung fasst sie nie an.

Das Protokoll sagt in einem Wort, warum eine Sicherung scheiterte (`backup.failed` mit `cause`: `space`, `key` oder `error`), und nennt einen Lauf, den ein Neustart abgebrochen hat (`backup.aborted`). Der Haken `offsite` erfährt über `backupsRemoved`, welche Sicherungen weg sind.

## 15. Die Einrichtung als Datei

Wer eine App ein zweites Mal oder für jemand anderen einrichtet, lädt die Antworten aus einer Datei, statt sie noch einmal zu tippen. `@basis-app/server/setup` liest, prüft und schreibt eine solche Datei; die App sagt, was darin steht.

```ts
import { EMAIL_PATTERN, SetupFile, reference } from "@basis-app/server/setup";

const setupFile = new SetupFile<Plan>({
  app: "CustosHome",
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["custoshome-setup", "account"],
    properties: {
      "custoshome-setup": { const: 1 },
      account: {
        type: "object",
        additionalProperties: false,
        required: ["email"],
        properties: { email: { type: "string", pattern: EMAIL_PATTERN }, password: reference() },
      },
    },
  },
  toPlan: (file) => planOf(file), // die Felder werden zum Plan der App
  toFile: (plan) => fieldsOf(plan), // und zurück, in ihrer Reihenfolge
  referenceExample: "${CUSTOSHOME_ACCOUNT_PASSWORD}",
  comments: (locale) => ({ head: ["…"], fields: { account: "…", "mail.port": "…" } }),
});

const { plan, errors, notes } = setupFile.read(text, "de"); // errors: { line, field, text }
const yaml = setupFile.write(plan, "de");
```

- **YAML oder JSON.** Die App wählt die Namen der Felder und behält sie in einer Sprache. Lesen und Schreiben ergeben dieselbe Datei.
- **Fehler nennen Zeile und Feld**, auf Englisch oder Deutsch, alle auf einmal: „Zeile 9, optional.address: Die Adresse muss mit http:// oder https:// beginnen.“
- **Keine Geheimnisse.** Ein Passwort steht höchstens als Verweis auf eine Umgebungsvariable in der Datei (`reference()`); eines im Klartext wird abgelehnt und in der Antwort nie wiederholt. Mit `additionalProperties: false` kommt nichts hinein, was das Schema nicht kennt.
- **Der Einrichtungscode** ist auch dabei: `import { SetupCode } from "@basis-app/server/setup"`, für eine App, die sonst nichts aus dem Paket braucht.
- **Eigene Worte.** `wording: (locale) => ({ "error.const": "…" })` ersetzt einzelne Meldungen, mit denselben Platzhaltern; die anderen behalten den gemeinsamen Text.
- **Ältere Dateien.** `upgrade` macht aus einer älteren Form die heutige; `renamed` behält in den Fehlern den älteren Namen, `notes` sagt der Person, was nicht mehr zählt. `problems` findet Widersprüche zwischen Feldern.
- **Das Schema veröffentlicht die App** (`schemaText()`), damit Editoren beim Tippen helfen. `SetupSchema` nennt die Teile von JSON Schema, die geprüft werden.
- **Grenzen.** 64 KB (`maxBytes`), keine Aliase.

Lies eine Datei nur für jemanden, der die App einrichten darf: Prüfe zuerst den Einrichtungscode.

## 16. Nur die Prüfungen bei der Anmeldung

Eine App, die ihre eigenen Konten, Tabellen und Sätze behält, muss sie nicht umziehen, um die Regeln zu nutzen. `@basis-app/server/sign-in` enthält die Prüfungen einzeln, ohne Konten, Sitzungen und Protokoll. Die App sagt, wo ihre Einträge liegen; sie entscheidet, wer was darf, schreibt ihr eigenes Protokoll und macht aus den Gründen Sätze. Die Klassen der anderen Abschnitte bauen auf denselben Teilen auf.

```ts
import {
  PasskeyCeremony,
  SignInGuard,
  checkSecondFactor,
  scryptPasswords,
} from "@basis-app/server/sign-in";

const passwords = scryptPasswords(); // schreibt scrypt$16384$8$5$salt$hash
const { ok, stale } = await passwords.verify(typed, row?.hash ?? null);

const how = await checkSecondFactor(
  {
    secret, // null, wenn es sich nicht lesen lässt: dann gelten nur Wiederherstellungscodes
    lastStep: row.lastStep,
    useStep: (step) => table.useStep(row.id, row.lastStep, step), // nur mit Vergleich speichern
    useRecoveryCode: (hash) => table.useRecoveryCode(row.id, hash),
  },
  code,
  Date.now(),
); // "totp", "recovery" oder null

const guard = new SignInGuard({ settings, short, accounts }, log, Date.now, events, options);
```

- **Passwörter.** `scryptPasswords` ist für eine App, deren ältere Versionen und Sicherungen nur scrypt lesen können. Nur ein schwächerer Hash ist `stale`. Ein fehlender oder unlesbarer Hash kostet dieselbe Arbeit, die Antwort verrät also nicht, ob es ein Konto gibt. `HashBusy`: mit 503 und `Retry-After` antworten.
- **Zweiter Faktor.** Den Zeitschritt und den benutzten Wiederherstellungscode nur mit Vergleich speichern, sonst gilt derselbe Code doppelt, wenn zwei Anfragen zugleich kommen. `RoleRequirement` enthält die Pflicht je Rolle, für den zweiten Faktor und für Passkeys.
- **Passkeys.** `PasskeyCeremony` stellt Herausforderungen aus und prüft sie; `PasskeyRecords` findet einen Passkey und speichert seinen Zähler. Liegen Passkeys je Konto, bekommt `find` das Konto, das das Gerät nennt. Das ist ein Hinweis, wo zu suchen ist, nie ein Beweis.
- **Anbieter.** `OidcClient` liefert die geprüften Angaben des ID-Tokens. Personen an `iss` und `sub` wiedererkennen; eine E-Mail-Adresse zählt nur, wenn der Anbieter sie bestätigt hat.
- **Anmeldeschutz.** `options.entries` nennt die Einträge und ihre Form, damit laufende Sperren bleiben. `options.seen` sagt, ob die App oder ein vertrauter Proxy eine Adresse gesehen hat: Nur dann zählen Ausnahmen. `events.blocked` erfährt von jeder Sperre. `check(…, { account: false })` lässt die Sperre je Konto weg, `unlockPair` hebt ein Paar auf.

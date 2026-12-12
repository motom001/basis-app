# E-mail and address

**English** · [Deutsch](mail.de.md)

`@basis-app/server` sends the app's e-mails (invitations, password links, sign-in notices) and keeps the **public address** of the installation. An admin sets both up in the Workbench under **E-mail and address**; changes apply at once, without a restart. Moved from Ablago's "E-mail and address" page.

## Address of the installation

The address under which people open the app, for example `http://nas.home.arpa:8080` or `https://app.example.org`. It is stored under the settings key **`mail.publicUrl`** and used for links in e-mails, the emergency sheet and as OAuth issuer.

- Must start with `http://` or `https://`; `nas:8080` becomes `http://nas:8080`. No parameters (`?…`), anchors (`#…`) or user names; a trailing slash is dropped.
- `publicUrl()` gives the maintained address, or the app's default (`http://localhost:3000` unless the app passes another) while none is maintained. It is **never** the address of a request: the `Host` header is chosen by whoever sends the request, so a stranger could otherwise have the app mail a real link to their own server. For links that sign someone in, use `configuredPublicUrl()`, which is `null` while nothing is maintained.
- While the address is still `localhost`, the page shows a notice (`isLocalhost: true`): links in e-mails then only work on this device.
- When it starts with `https://`, `isHttps()` is true and the app may mark cookies as secure.

## Sending: the easy way

1. **Which e-mail address should the app write from?** Best an address of its own, for example `app@example.org`.
2. Enter the mailbox's **password** or **app password**.
3. **Test connection**: the app signs in at the server without sending anything. Then **Send test mail**.

Both tests use the values in the form, even before saving; an empty password field means the saved one.

Server, port and connection type are suggested from the address, in this order:

1. **Built-in list** of common providers: GMX, WEB.DE, T-Online, Gmail, Outlook.com, iCloud, Posteo and mailbox.org. Nothing leaves the device.
2. **DNS of your domain**: the SRV records `_submissions._tcp` and `_submission._tcp` (RFC 8314, RFC 6186) and the MX record. From the MX record the app recognises own domains at IONOS, Strato, Microsoft 365, Google Workspace and mailbox.org.
3. The **settings file of your own provider**, if there is one: `https://autoconfig.<domain>/mail/config-v1.1.xml` and `https://<domain>/.well-known/autoconfig/mail/config-v1.1.xml`.
4. **Thunderbird's database** (`autoconfig.thunderbird.net`), only when the admin presses the button for it.

**What leaves the device:** in step 2 a DNS query with the domain (for example `example.org`) to the DNS server the device uses anyway; in step 3 two HTTPS requests to your own provider's domain, without the address and without following redirects; in step 4 only the domain to Mozilla. Address and password never leave the device during the search. Every query has a time limit of a few seconds. The answer says whom the app asked (`leftDevice`).

The **sender** is `‹App› – ‹name of the installation› <address>`, for example `DomusVox – Demo House <app@example.org>`, unless the admin enters another one. Mails are written in the recipient's language (English or German); the test mail in the language of the admin who sends it.

## Notes per provider

| Provider                   | Server                                             | What to note                                                                        |
| -------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------- |
| GMX, WEB.DE                | `mail.gmx.net`, `smtp.web.de`, 587                 | first enable sending via SMTP in the mailbox settings                               |
| T-Online                   | `securesmtp.t-online.de`, 465, SSL/TLS             | the e-mail password from the customer centre, not the login                         |
| Gmail, iCloud              | `smtp.gmail.com` 465, `smtp.mail.me.com` 587       | an app password                                                                     |
| Outlook.com, Microsoft 365 | `smtp-mail.outlook.com`, `smtp.office365.com`, 587 | Microsoft is switching off password sign-in for SMTP; sign-in via OAuth will follow |
| Posteo, mailbox.org        | `posteo.de` 587, `smtp.mailbox.org` 465            | –                                                                                   |
| IONOS, Strato              | `smtp.ionos.de` 587, `smtp.strato.de` 465          | recognised by your domain's MX record                                               |

## When something fails

The app names the cause in one sentence; the server's exact answer is below it (`technical`). Typical causes: wrong password or app password needed; the server does not allow this sender (use the account's address); the connection type does not fit the port (465 belongs to SSL/TLS, 587 to STARTTLS); the certificate is not trusted (only for an own server in the home network: _Allow self-signed certificate_); the server does not answer or there is no connection (check server and port; some networks block outgoing mail ports).

## Password

The password is sealed through the app's `secrets` port before it is stored (settings key **`mail.sending`**) and is never returned by any route or written to the log. Without a `secrets` port no password can be saved. If it was sealed with a key that is gone, the page says so (`passwordReadable: false`); enter it again.

## For app developers

```ts
import { MailService, mailRoutes, type MailTransportConfig } from "@basis-app/server";
import nodemailer from "nodemailer";

const mail = new MailService({
  settings, // { get, set }, for example the Store's settings
  secrets, // { seal, unseal }
  appName: "DomusVox",
  installationName: () => houseName(),
  transport: {
    verify: async (c) => void (await smtp(c).verify()),
    send: async (c, { attachments, ...m }) =>
      void (await smtp(c).sendMail({
        ...m,
        attachments: attachments?.map((a) => ({
          filename: a.name,
          contentType: a.mime,
          content: a.content,
        })),
      })),
  },
});
await mail.load();

function smtp(c: MailTransportConfig) {
  return nodemailer.createTransport({
    host: c.host,
    port: c.port,
    secure: c.security === "ssl",
    requireTLS: c.security === "starttls",
    ignoreTLS: c.security === "none",
    auth: c.accessToken
      ? { type: "OAuth2", user: c.user, accessToken: c.accessToken }
      : c.user
        ? { user: c.user, pass: c.password }
        : undefined,
    tls: { rejectUnauthorized: !c.allowSelfSigned },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
}

const handleMail = mailRoutes({ service: mail, authenticate });
// in the app's server: (await handleMail(request)) ?? (await appRoutes(request))

await mail.mailer()?.send({ to: "sam@example.org", subject, text }); // null = sending is off
```

The package brings no SMTP client; `nodemailer` fits the `MailTransport` port as above, and its error fields (`code`, `responseCode`, `response`) give the understandable messages. Optional ports: `log` (events without contents), `clock`, `discovery` (DNS and HTTPS), `paused` (maintenance mode: nothing goes out), `oauth` (sending via OAuth for Microsoft and Google, a later step).

Routes, for admins only, under `/api/mail` by default:

| Route                            | Body                      | Does                                      |
| -------------------------------- | ------------------------- | ----------------------------------------- |
| `GET /api/mail/settings`         |                           | address and sending settings, no password |
| `PUT /api/mail/settings`         | `{ publicUrl?, mail? }`   | saves either part                         |
| `POST /api/mail/suggest`         | `{ email, thunderbird? }` | suggests server, port and connection type |
| `POST /api/mail/test-connection` | the form's `mail` values  | signs in without sending                  |
| `POST /api/mail/test-mail`       | `{ mail, to }`            | sends a test mail                         |

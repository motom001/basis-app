# E-Mail und Adresse

[English](mail.md) · **Deutsch**

`@basis-app/server` verschickt die E-Mails der App (Einladungen, Passwort-Links, Hinweise zur Anmeldung) und hält die **öffentliche Adresse** der Installation. Beides richtet ein Administrator in der Werkbank unter **E-Mail und Adresse** ein; Änderungen gelten sofort, ohne Neustart. Übernommen aus Ablagos Seite „E-Mail und Adresse“.

## Adresse der Installation

Unter dieser Adresse öffnen die Leute die App, z. B. `http://nas.home.arpa:8080` oder `https://app.example.org`. Sie steht unter dem Einstellungsschlüssel **`mail.publicUrl`** und wird für Links in E-Mails, das Notfallblatt und als OAuth-Issuer verwendet.

- Sie beginnt mit `http://` oder `https://`; aus `nas:8080` wird `http://nas:8080`. Keine Parameter (`?…`), Anker (`#…`) oder Benutzernamen; ein Schrägstrich am Ende fällt weg.
- `publicUrl()` liefert die gepflegte Adresse, solange keine gepflegt ist die Vorgabe der App (`http://localhost:3000`, wenn die App keine andere mitgibt). Sie ist **nie** die Adresse einer Anfrage: Den `Host`-Kopf bestimmt der Absender selbst – sonst könnte jemand die App eine echte Mail mit Link auf seinen eigenen Server verschicken lassen. Für Links, die jemanden anmelden, gilt `configuredPublicUrl()`, die `null` ist, solange nichts gepflegt ist.
- Solange die Adresse noch `localhost` ist, zeigt die Seite einen Hinweis (`isLocalhost: true`): Links in E-Mails funktionieren dann nur auf diesem Gerät.
- Beginnt sie mit `https://`, ist `isHttps()` wahr, und die App darf Cookies als sicher kennzeichnen.

## Versand: der einfache Weg

1. **Mit welcher E-Mail-Adresse soll die App schreiben?** Am besten eine eigene Adresse, etwa `app@example.org`.
2. **Passwort** bzw. **App-Passwort** des Postfachs eintragen.
3. **Verbindung prüfen**: Die App meldet sich am Server an, ohne etwas zu senden. Danach **Testmail senden**.

Beide Tests nehmen die Werte im Formular, auch bevor du speicherst; ein leeres Passwortfeld heißt: das gespeicherte.

Server, Port und Verbindungsart schlägt die App aus der Adresse vor, in dieser Reihenfolge:

1. **Eingebaute Liste** gängiger Anbieter: GMX, WEB.DE, T-Online, Gmail, Outlook.com, iCloud, Posteo und mailbox.org. Dafür verlässt nichts das Gerät.
2. **DNS deiner Domain**: die SRV-Einträge `_submissions._tcp` und `_submission._tcp` (RFC 8314, RFC 6186) und der MX-Eintrag. Am MX-Eintrag erkennt die App eigene Domains bei IONOS, Strato, Microsoft 365, Google Workspace und mailbox.org.
3. Die **Einstellungsdatei deines eigenen Anbieters**, falls es sie gibt: `https://autoconfig.<domain>/mail/config-v1.1.xml` und `https://<domain>/.well-known/autoconfig/mail/config-v1.1.xml`.
4. Die **Thunderbird-Datenbank** (`autoconfig.thunderbird.net`), nur wenn der Administrator den Knopf dafür drückt.

**Was das Gerät dabei verlässt:** In Schritt 2 eine DNS-Anfrage mit der Domain (z. B. `example.org`) an den DNS-Server, den das Gerät sowieso nutzt; in Schritt 3 zwei HTTPS-Anfragen an die Domain deines eigenen Anbieters, ohne Adresse und ohne Weiterleitungen zu folgen; in Schritt 4 nur die Domain an Mozilla. Adresse und Passwort verlassen das Gerät bei der Suche nie. Jede Anfrage hat ein Zeitlimit von wenigen Sekunden. Die Antwort nennt, wen die App gefragt hat (`leftDevice`).

Der **Absender** ist `‹App› – ‹Name der Installation› <adresse>`, z. B. `DomusVox – Demo House <app@example.org>`, sofern der Administrator keinen anderen einträgt. Mails gehen in der Sprache des Empfängers hinaus (Deutsch oder Englisch), die Testmail in der Sprache des Administrators, der sie verschickt.

## Hinweise je Anbieter

| Anbieter                   | Server                                             | Was zu beachten ist                                                                       |
| -------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| GMX, WEB.DE                | `mail.gmx.net`, `smtp.web.de`, 587                 | den Versand per SMTP erst in den Einstellungen des Postfachs freischalten                 |
| T-Online                   | `securesmtp.t-online.de`, 465, SSL/TLS             | das E-Mail-Passwort aus dem Kundencenter, nicht das für den Login                         |
| Gmail, iCloud              | `smtp.gmail.com` 465, `smtp.mail.me.com` 587       | ein App-Passwort                                                                          |
| Outlook.com, Microsoft 365 | `smtp-mail.outlook.com`, `smtp.office365.com`, 587 | Microsoft schaltet die Anmeldung mit Passwort für SMTP ab; die Anmeldung über OAuth folgt |
| Posteo, mailbox.org        | `posteo.de` 587, `smtp.mailbox.org` 465            | –                                                                                         |
| IONOS, Strato              | `smtp.ionos.de` 587, `smtp.strato.de` 465          | erkannt am MX-Eintrag deiner Domain                                                       |

## Wenn etwas nicht klappt

Die App nennt die Ursache in einem Satz; die genaue Antwort des Servers steht darunter (`technical`). Typische Ursachen: Passwort falsch oder App-Passwort nötig; der Server lässt diesen Absender nicht zu (die Adresse des Kontos nehmen); die Verbindungsart passt nicht zum Port (465 gehört zu SSL/TLS, 587 zu STARTTLS); das Zertifikat ist nicht vertrauenswürdig (nur bei einem eigenen Server im Heimnetz: _Selbstsigniertes Zertifikat erlauben_); der Server antwortet nicht oder es gibt keine Verbindung (Server und Port prüfen; manche Netze sperren ausgehende Mail-Ports).

## Passwort

Das Passwort wird über den Port `secrets` der App versiegelt, bevor es gespeichert wird (Einstellungsschlüssel **`mail.sending`**), und von keiner Route zurückgegeben oder ins Protokoll geschrieben. Ohne `secrets` lässt sich kein Passwort speichern. Wurde es mit einem Schlüssel versiegelt, den es nicht mehr gibt, sagt die Seite das (`passwordReadable: false`); dann neu eingeben.

## Für App-Entwickler

```ts
import { MailService, mailRoutes, type MailTransportConfig } from "@basis-app/server";
import nodemailer from "nodemailer";

const mail = new MailService({
  settings, // { get, set }, etwa die Einstellungen des Store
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
// im Server der App: (await handleMail(request)) ?? (await appRoutes(request))

await mail.mailer()?.send({ to: "sam@example.org", subject, text }); // null = Versand aus
```

Das Paket bringt keinen SMTP-Client mit; `nodemailer` passt wie oben an den Port `MailTransport`, und seine Fehlerfelder (`code`, `responseCode`, `response`) ergeben die verständlichen Meldungen. Weitere, freiwillige Ports: `log` (Ereignisse ohne Inhalte), `clock`, `discovery` (DNS und HTTPS), `paused` (Wartungsmodus: nichts geht hinaus), `oauth` (Versand über OAuth für Microsoft und Google, ein späterer Schritt).

Routen, nur für Administratoren, standardmäßig unter `/api/mail`:

| Route                            | Inhalt                         | Was sie tut                                      |
| -------------------------------- | ------------------------------ | ------------------------------------------------ |
| `GET /api/mail/settings`         |                                | Adresse und Versand-Einstellungen, ohne Passwort |
| `PUT /api/mail/settings`         | `{ publicUrl?, mail? }`        | speichert den einen oder anderen Teil            |
| `POST /api/mail/suggest`         | `{ email, thunderbird? }`      | schlägt Server, Port und Verbindungsart vor      |
| `POST /api/mail/test-connection` | die Werte `mail` des Formulars | meldet sich an, ohne zu senden                   |
| `POST /api/mail/test-mail`       | `{ mail, to }`                 | schickt eine Testmail                            |

# Demo-Vorrat

Eine kleine App mit einem MCP-Endpunkt, die Personen über `@basis-app/server` anmeldet. Sie enthält nur ausgedachte Daten: einen Vorrat mit Reis, Linsen und Haferflocken. Alles, was eine App braucht, steht in einer Datei ([`src/app.ts`](src/app.ts)):

- Konten, Anmeldung mit Passwort und zweitem Faktor, Sitzungen,
- OAuth 2.1 für Connectoren, die Einwilligungsseite und die verbundenen Apps,
- Rechte pro Werkzeug: `list_pantry` liest, `add_to_pantry` schreibt **erst nach Bestätigung**: Der erste Aufruf liefert eine Vorschau und ein Token, erst der zweite Aufruf mit dem Token legt den Eintrag an. Beide Schritte stehen im Protokoll.

[English](README.md)

## Starten

```sh
npm install
npm run build
PUBLIC_URL=http://localhost:3000 npm start -w examples/demo
```

Beim ersten Start legt die App das ausgedachte Konto `demo@example.org` an und zeigt sein Passwort einmal an. Unter <http://localhost:3000> meldest du dich an und siehst die verbundenen Apps.

Passwort vergessen? Schreib `EMERGENCY_ACCESS` in die Datei `.demo-data/RESCUE` (oder `EMERGENCY_ACCESS demo@example.org`); innerhalb einer halben Minute steht dort ein Einmal-Link für ein neues Passwort.

## Mit claude.ai verbinden

claude.ai erreicht die App über das Internet und braucht deshalb eine https-Adresse. Ein kostenloser Tunnel reicht, zum Beispiel [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/):

```sh
cloudflared tunnel --url http://localhost:3000
# zeigt https://<zufallsname>.trycloudflare.com
PUBLIC_URL=https://<zufallsname>.trycloudflare.com TRUST_PROXY=loopback npm start -w examples/demo
```

1. In claude.ai **Einstellungen → Connectoren → Eigenen Connector hinzufügen** öffnen, `https://<zufallsname>.trycloudflare.com/mcp` eintragen und hinzufügen.
2. Claude meldet sich selbst an und öffnet die Anmeldeseite: Melde dich als `demo@example.org` an und erlaube die Rechte auf der Einwilligungsseite.
3. Frag Claude „Was ist in meinem Vorrat?" und dann „Füge 2 Packungen Nudeln hinzu". Claude zeigt zuerst die Vorschau und legt den Eintrag erst an, wenn du zustimmst.
4. Unter `/account/apps` siehst du Claude als verbundene App und kannst sie trennen.

Die Daten liegen in `.demo-data/` (Datenbank und Server-Schlüssel). Lösche den Ordner, um neu anzufangen.

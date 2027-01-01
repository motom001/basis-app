# Demo-Vorrat

Eine kleine App mit einem MCP-Endpunkt, die Personen über `@basis-app/server` anmeldet. Sie enthält nur ausgedachte Daten: einen Vorrat mit Reis, Linsen und Haferflocken. Alles, was eine App braucht, steht in einer Datei ([`src/app.ts`](src/app.ts)):

- Konten, Anmeldung mit Passwort und zweitem Faktor, Sitzungen,
- OAuth 2.1 für Connectoren, die Einwilligungsseite und die verbundenen Apps,
- Rechte pro Werkzeug: `list_pantry` liest, `add_to_pantry` schreibt **erst nach Bestätigung**: Der erste Aufruf liefert eine Vorschau und ein Token, erst der zweite Aufruf mit dem Token legt den Eintrag an. Beide Schritte stehen im Protokoll,
- das Protokoll als JSON unter `/api/log` für die angemeldete Person (Admins sehen alle Einträge).

[English](README.md)

## Mit Docker ausprobieren (ohne Node und npm)

Du brauchst nur Docker. Die Datei [`docker-compose.yml`](docker-compose.yml) startet die Demo und einen kostenlosen Cloudflare-Tunnel ohne Konto; die Demo übernimmt die https-Adresse des Tunnels von selbst.

1. `docker-compose.yml` in einen leeren Ordner legen und dort `docker compose up -d` ausführen.
2. Adresse und Passwort ablesen: `docker compose logs demo`. Im Kasten stehen die öffentliche Adresse, die Connector-Adresse (`…/mcp`) und das ausgedachte Konto `demo@example.org` mit Passwort (nur beim ersten Start). Die Connector-Adresse zeigt auch <http://localhost:3000/connect>.
3. Zweiter Faktor: Die öffentliche Adresse im Browser öffnen, mit `demo@example.org` und dem Passwort anmelden, unter **Zweiten Faktor einrichten** den QR-Code mit einer Authenticator-App scannen und danach **Abmelden**. (Ohne diesen Schritt geht es auch, nur ohne Code.)
4. In claude.ai **Einstellungen → Connectoren → Eigenen Connector hinzufügen** öffnen, die Connector-Adresse eintragen, hinzufügen und **Verbinden** wählen.
5. Es öffnet sich die Anmeldeseite der Demo: mit `demo@example.org`, dem Passwort und dem Code aus der Authenticator-App anmelden.
6. Auf der Einwilligungsseite **Erlauben** wählen.
7. Claude fragen: „Was ist in meinem Vorrat?“ (liest), dann „Füge 2 Packungen Nudeln hinzu“: Claude zeigt erst die Vorschau und legt den Eintrag erst an, wenn du zustimmst.
8. Protokoll prüfen: `<öffentliche Adresse>/api/log?action=tool.call` in dem Browser öffnen, mit dem du dich in Schritt 5 angemeldet hast (sonst erst unter `/signin` anmelden). Für `pantry.add` stehen dort zwei Einträge, `previewed` und `confirmed`; `pantry.list` zeigt `ok`.

Gut zu wissen:

- Der Tunnel bekommt **bei jedem Start eine neue Adresse**. Nach `docker compose restart` oder einem Neustart des Rechners den Connector in claude.ai mit der neuen Adresse neu anlegen.
- **Eigener Reverse-Proxy statt Tunnel:** Den Proxy per https auf Port 3000 des Hosts zeigen lassen und nur die Demo starten: `PUBLIC_URL=https://demo.example.org docker compose up -d demo` (Adresse anpassen, oder `PUBLIC_URL=…` in eine Datei `.env` neben der Compose-Datei schreiben). `DEMO_PORT` ändert den Port auf dem Host.
- Passwort vergessen? `docker compose exec --user node demo sh -c 'echo EMERGENCY_ACCESS > /data/RESCUE'`, nach einer halben Minute steht der Einmal-Link mit `docker compose exec --user node demo cat /data/RESCUE` da.
- Neu anfangen: `docker compose down -v` löscht Konto, Vorrat und Schlüssel.
- Das Image `ghcr.io/motom001/basis-app-demo:next` baut GitHub bei jeder Änderung an der Demo neu; `docker compose pull` holt die neueste Fassung.

## Starten

```sh
npm install
npm run demo
```

`npm run demo` baut die Pakete, die die Demo braucht, und startet sie auf Port 3000 (`PORT` ändert ihn).

Beim ersten Start legt die App das ausgedachte Konto `demo@example.org` an und zeigt sein Passwort einmal an. Unter <http://localhost:3000> meldest du dich an und siehst die verbundenen Apps.

Passwort vergessen? Schreib `EMERGENCY_ACCESS` in die Datei `.demo-data/RESCUE` (oder `EMERGENCY_ACCESS demo@example.org`); innerhalb einer halben Minute steht dort ein Einmal-Link für ein neues Passwort.

## Mit claude.ai verbinden

claude.ai erreicht die App über das Internet und braucht deshalb eine https-Adresse. Ein kostenloser Tunnel reicht, zum Beispiel [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/):

```sh
cloudflared tunnel --url http://localhost:3000
# zeigt https://<zufallsname>.trycloudflare.com
# in einem zweiten Terminal:
PUBLIC_URL=https://<zufallsname>.trycloudflare.com TRUST_PROXY=loopback npm run demo
```

1. Zweiter Faktor (freiwillig): `https://<zufallsname>.trycloudflare.com` öffnen, als `demo@example.org` anmelden, **Zweiten Faktor einrichten** wählen, den QR-Code mit einer Authenticator-App scannen und danach **Abmelden**.
2. In claude.ai **Einstellungen → Connectoren → Eigenen Connector hinzufügen** öffnen, `https://<zufallsname>.trycloudflare.com/mcp` eintragen, hinzufügen und **Verbinden** wählen.
3. Claude meldet sich selbst an und öffnet die Anmeldeseite: Melde dich als `demo@example.org` an (mit dem Code aus der Authenticator-App) und wähle auf der Einwilligungsseite **Erlauben**.
4. Frag Claude „Was ist in meinem Vorrat?“ und dann „Füge 2 Packungen Nudeln hinzu“. Claude zeigt zuerst die Vorschau und legt den Eintrag erst an, wenn du zustimmst.
5. `https://<zufallsname>.trycloudflare.com/api/log?action=tool.call` öffnen: `pantry.add` mit `previewed` und `confirmed`.
6. Unter `/account/apps` siehst du Claude als verbundene App und kannst sie trennen.

Der Test [`src/demo.test.ts`](src/demo.test.ts) geht denselben Weg ohne claude.ai: Registrierung, Anmeldung mit zweitem Faktor, Einwilligung, Token, Werkzeugaufrufe mit dem offiziellen MCP-Client, Vorschau, Bestätigung und Protokoll.

Die Daten liegen in `.demo-data/` (Datenbank und Server-Schlüssel). Lösche den Ordner, um neu anzufangen.

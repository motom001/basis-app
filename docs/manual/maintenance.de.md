# Wartungsmodus

[English](maintenance.md) · **Deutsch**

Vor einem Update oder einer Wiederherstellung soll niemand gleichzeitig arbeiten – sonst gehen Änderungen verloren. Der Wartungsmodus sorgt dafür in zwei Stufen. Er kommt aus Ablago; `@basis-app/server` enthält Logik und Routen, die App zeigt die Seite in ihrer Werkbank.

## Einschalten

1. Optional einen **Text für alle** eintragen (höchstens 200 Zeichen), z. B. „Update auf die neue Version“.
2. Den **Beginn** wählen – vorbelegt ist _jetzt + 30 Minuten_; mit **+15 min**, **+30 min** und **+1 Std** stellst du ihn schnell ab jetzt. Zu diesem Zeitpunkt werden alle anderen abgemeldet. Er darf nicht in der Vergangenheit und höchstens 24 Stunden in der Zukunft liegen, denn schon ab der Ankündigung können sich nur noch Personen anmelden, die verwalten dürfen.
3. Optional das **erwartete Ende** – es muss nach dem Beginn liegen.
4. **Wartung ankündigen**.

## Jetzt sofort sperren

Für Notfälle, z. B. einen **Sicherheitsvorfall** (ein Passwort oder Gerät ist in falsche Hände geraten, du siehst unbekannte Anmeldungen): **Jetzt sofort sperren** überspringt die Ankündigung.

- Alle anderen Sitzungen werden sofort beendet, auch die anderer Verwaltender.
- Die Schnittstelle antwortet mit **503**.
- Du selbst bleibst angemeldet.

Text und erwartetes Ende werden übernommen, wenn du sie ausgefüllt hast. Im Protokoll steht `maintenance.locked`, im Stand `lockedNow` – so unterscheidest du es von einer angekündigten Wartung. Danach in Ruhe aufräumen und **Wartung beenden**.

## Stufe 1: angekündigt

- Alle Angemeldeten sehen ein Banner mit Countdown und können weiter speichern.
- Neu anmelden können sich nur noch Personen, die verwalten dürfen; die Anmeldeseite zeigt den Hinweis.

## Stufe 2: aktiv

Zum gewählten Beginn – oder sofort mit **Alle jetzt abmelden** bzw. **Jetzt sofort sperren**:

- Alle Sitzungen außer deiner enden (andere Verwaltende können sich wieder anmelden).
- Die Schnittstelle für Programme (vorgegeben `/api/v1/`) antwortet mit **503** und `Retry-After` (Sekunden bis zum erwarteten Ende, sonst 15 Minuten). Angemeldete, die nicht verwalten dürfen, bekommen dieselbe Antwort.
- Hintergrundarbeiten, die die App oder ihre Pakete angemeldet haben, pausieren und laufen nach dem Ausschalten weiter.

## Signal an andere Systeme

`GET /api/status` ist ohne Anmeldung lesbar. So unterscheiden Home Assistant, eine Überwachung oder ein MCP-Client geplante Wartung von einer Störung:

```json
{
  "maintenance": "announced",
  "start": "2026-10-29T10:30:00.000Z",
  "end": "2026-10-29T12:00:00.000Z",
  "text": "Update",
  "secondsUntilStart": 1800
}
```

`maintenance` ist `off`, `announced` oder `active`. Der MCP-Endpunkt antwortet mit demselben Inhalt und einer lesbaren `message`, Status 503 und `Retry-After`.

## Ausschalten

**Wartung beenden** schaltet den Modus aus; alle können sich wieder anmelden, und die Hintergrundarbeiten laufen weiter. Der Modus überdauert einen Neustart – nach einem Update ist er also noch an, bis du ihn beendest.

> **Automatisch:** Eine App kann den Wartungsmodus selbst einschalten, z. B. Ablago, wenn der freie Platz die eingestellte Grenze erreicht (5 Minuten Vorlauf, Text „Speicherplatzlimit erreicht“). Das geschieht nur, wenn die Wartung aus ist, und sie endet nie von selbst.

Ein, Aus und das Abmelden stehen im Protokoll (`maintenance.*`).

> **Vor jedem Update:** Erst sichern. Dann Wartung ankündigen, ab dem Beginn aktualisieren, kurz prüfen, dann **Wartung beenden**.

## Für Entwickler

```ts
const maintenance = new Maintenance({ settings, endOtherSessions, log, appName: "Demo" });
await maintenance.load();
maintenance.start(); // prüft alle 5 Sekunden
maintenance.registerPausable({ name: "mail fetch", pause, resume });
const handle = maintenanceRoutes(maintenance, { authenticate, sessionId });
// je Anfrage: maintenance.checkRequest(request, actor) ?? (await handle(request)) ?? …
```

Der Stand liegt unter dem Einstellungsschlüssel `maintenance.state` und wird bei jeder Prüfung neu gelesen, damit mehrere Prozesse übereinstimmen.

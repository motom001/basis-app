# Verwaltungsmodus

[English](admin-mode.md) · **Deutsch**

Im Alltag arbeitet auch eine Person mit Verwaltungsrecht ohne diese Berechtigungen – sie sieht und tut nur, was eine Person darf. In die Verwaltung wechselt sie bewusst. So erreicht ein Versehen oder eine gestohlene Sitzung im Alltag die Konfiguration nicht. Der Modus stammt aus Ablago; `@basis-app/server` enthält die Logik und die Schnittstellen, die App zeigt den Schalter und die Zeile.

## Einschalten

1. Benutzermenü → **… verwalten** (der Name der App).
2. **Erneut anmelden** – mit Passwort und, falls eingerichtet, dem Code der Zwei-Faktor-Anmeldung. Liegt die Anmeldung höchstens 10 Minuten zurück, entfällt die Abfrage.
3. Oben steht eine schmale, ruhige Zeile: „Verwaltung · noch 14 Min.“ mit dem Knopf **Verwaltung beenden**. Die Minuten zählen mit, bis der Modus nach **15 Minuten ohne Aktivität** von selbst endet; jede Anfrage verlängert ihn. Abfragen im Hintergrund nicht.

Der Modus **endet** mit **Verwaltung beenden** oder nach 15 Minuten ohne Aktivität. Am selben Tag in derselben Sitzung geht der **Wiedereinstieg mit einem Klick** („Wieder verwalten“) – gewählt werden muss er trotzdem.

Dieser Tagesmerker hängt an der Sitzung auf dem Server, nicht an einem Cookie. Er endet um Mitternacht, beim Abmelden und wenn das Konto gesperrt wird; die App beendet ihn außerdem beim Passwortwechsel, wenn sich die Zwei-Faktor-Anmeldung ändert und wenn das Verwaltungsrecht entzogen wird. Wer im Namen einer anderen Person arbeitet („Als … anmelden“), hat keinen Verwaltungsmodus.

KI-Verbindungen und API-Schlüssel haben nie Verwaltungsrechte, ob im Modus oder nicht. Der Notfallzugang und die App selbst sind nie betroffen.

## Wer verwaltet gerade auch?

Sind weitere Personen zur selben Zeit im Verwaltungsmodus, zeigt die App zum Beispiel „Gerade auch im Verwaltungsmodus: Alex (seit 10:42)“ – bei mehreren alle, die eigene Person nie. So könnt ihr euch absprechen, bevor zwei dieselbe Konfiguration ändern. Der Hinweis ist **kein Schutz**. Er verschwindet, wenn der andere den Modus beendet oder er abläuft. Gemerkt wird dabei nichts über das Protokoll hinaus.

## Protokoll

Beginn (`admin-mode.on`, mit der Art: frische Anmeldung oder Wiedereinstieg mit einem Klick), Ende (`admin-mode.off`, mit dem Grund) und Ablauf (`admin-mode.expired`) stehen im Protokoll. Jede Anfrage im Modus hinterlässt einen Eintrag `admin-mode.request` mit Methode und Pfad (keine Inhalte, keine Abfrageparameter); wiederholtes Lesen desselben Pfads zählt einmal pro Minute.

## Für die App

```ts
const adminMode = new AdminMode({ short: store.short, accounts: store.accounts, log });
accounts.onAccessEnded((id) => adminMode.forget(id));

// Überall, wo die App fragt, wer handelt:
const actor = await adminMode.effective(signedIn, { request });

// Die Schnittstellen sehen die Person so, wie sie angemeldet ist:
chain(adminModeRoutes(adminMode, { authenticate: signedInActor, app: "Ablago" }), …);
```

`effective` gibt eine Person mit Verwaltungsrecht außerhalb des Modus als gewöhnliche Person zurück. So sehen `isAdmin`, die Berechtigungen und jede Prüfung des Pakets die Alltagsrechte, ohne den Modus zu kennen. Schnittstellen: `GET /api/admin-mode` (Stand, Zeile, andere), `POST /api/admin-mode/on` (antwortet 403 `notFresh` mit der Adresse der Bestätigungsseite, wenn eine frische Anmeldung nötig ist), `POST /api/admin-mode/off`.

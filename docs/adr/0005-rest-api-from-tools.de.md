# ADR 0005: Eine REST-API mit OpenAPI aus den Werkzeugen und ein Werkbank-Bereich zum Durchsehen

[English](0005-rest-api-from-tools.md) · **Deutsch**

- **Status:** angenommen, gebaut: `restRoutes` von `@basis-app/server`, Werkbank → Aufbauen → Werkzeuge
- **Datum:** 2026-12-14
- **Baut auf:** #191 (MCP-Werkzeuge mit Berechtigungen), #26 (Bestätigung), #45 (API-Schlüssel), ADR 0003 (Rechte aus Regeln), ADR 0004 (Instanzen)

![Der Bereich Werkzeuge](../screenshots/workbench/tools-de.png)

## Kontext

CustosHome bindet viele Systeme des Zuhauses an und bietet sie KI-Assistenten über MCP an. Thomas möchte dieselben Werkzeuge als einfache REST-API mit OpenAPI-Beschreibung, für Skripte und andere Programme, und ein Zuhause, das sich selbst beschreibt: Die Beschreibung zeigt genau, was der Aufrufer verwenden darf, und was jemand nicht lesen darf, steht nicht darin. Außerdem möchte er in der Werkbank jedes Werkzeug durchsehen, es bei der Fehlersuche mit Testwerten aufrufen und sehen, was eine andere Person oder ein zugelassener KI-Assistent wie Claude sieht.

Werkzeuge, Berechtigungen, Bestätigung und Protokoll gibt es schon (`McpTools`, `Rights`, `Confirmations`, `AuditLog`). Ein zweites, paralleles Modell würde davon abdriften.

## Entscheidung

### 1. Ein Werkzeug, eine Operation; eine Instanz, ein Pfad

- `restRoutes` stellt `McpTools` unter `/rest/v1` bereit. Der Berechtigungspfad eines Werkzeugs wird seine Adresse: `docker.containers.list` → `/docker/containers/list`, `wallbox.@garage.charge` → `/wallbox/@garage/charge`. Ein Werkzeug eines Pakets mit mehreren Verbindungen hat einen Pfad je Verbindung; eine Verbindung, die jemand nicht lesen darf, verschwindet so aus der Beschreibung wie ein Werkzeug.
- Lesende Werkzeuge sind `GET`, ihre Eingabe als Query-Parameter (Zahlen, Wahrheitswerte und Listen in die Typen des Schemas gewandelt, Objekte als JSON). Schreibende Werkzeuge sind `POST` mit JSON-Body. Die Werkzeuge sagen nur „lesen“ oder „schreiben“; `PUT` oder `DELETE` werden nicht aus Namen geraten.
- Die Antwort ist `{ text, data? }`, wie über MCP.

### 2. Die Beschreibung entsteht für jeden Aufrufer

- `GET /rest/v1/openapi.json` (OpenAPI 3.1) enthält nur die Operationen, die `Rights.authorize` dem Aufrufer nicht verweigert: dieselbe Prüfung wie die Werkzeugliste von MCP, mit Stufen, der Grenze eines API-Schlüssels, den Scopes und eigenen Stufen einer Verbindung und den Leseregeln. Ein verweigertes Werkzeug antwortet 404, wie eines, das es nicht gibt.
- Jede Operation hat den Titel des Werkzeugs (in der Sprache des Aufrufers) als Zusammenfassung, seine Beschreibung, den Namen der Verbindung, `x-decision` (`allow` oder `confirm`) und `x-rights` (den Namen in Berechtigungen und Protokoll).

### 3. Erst lesen; Änderungen, wenn eingeschaltet, werden bestätigt wie über MCP

- Von Haus aus **liest** die REST-API nur: Schreibende Werkzeuge werden weder beschrieben noch angenommen. Thomas hat entschieden, mit Lesen zu beginnen und Schreiben später anzusehen. Eine App schaltet Schreiben mit `writes: true` ein; dann gilt:
- Bei der Stufe „Schreiben nach Bestätigung“ antwortet der erste `POST` mit **202**, der Vorschau und einer einmaligen Bestätigung; derselbe `POST` mit dem Header `Confirmation` führt ihn aus (5 Minuten, einmal, gebunden an Person, Verbindung, Werkzeug und Argumente). Andere Argumente oder eine benutzte Bestätigung antworten 409.
- In einer App mit `Approvals` (#561) bekommt ein API-Schlüssel oder KI-Assistent keine Bestätigung, die er selbst zurückschicken könnte: Die App fragt die Person, hält den Aufruf bis zu 40 Sekunden an und antwortet mit 200 nach einem Ja, 403 nach einem Nein und 202 mit `status: "waiting"`, solange niemand geantwortet hat; derselbe Aufruf wartet weiter. Nur die Person im Browser bestätigt mit dem Header.
- Ein Skript, das ohne Rückfrage ändern soll, braucht für seine Person oder seinen Schlüssel die Stufe „Schreiben“. Alles steht wie bei MCP im Protokoll, mit `api: "rest"` und der App oder dem Schlüssel.

### 4. Wer aufruft

- `restCallers` versucht einen API-Schlüssel (`Bearer bas_key_…`, nie Admin-Rechte, auf seine Stufe begrenzt), dann das Zugangstoken eines zugelassenen KI-Assistenten, dann die Sitzung des Browsers. Eine Änderung aus dem Browser muss von der eigenen Seite des Servers kommen (`Origin`).

### 5. Ansehen als

- Ein Admin im Browser kann die Beschreibung als andere Person (`?as=<Konto-ID>`, wie mit einem API-Schlüssel, der schreiben darf) oder als zugelassener KI-Assistent (`?as=connection:<id>`, dessen Scopes und eigene Stufen wie über MCP) abrufen. `GET /rest/v1/viewers` listet beide.
- Mit dem Header `View-As` kann der Admin **lesende** Werkzeuge in dieser Sicht aufrufen: Es entscheiden die Berechtigungen des anderen, das Werkzeug läuft für den Admin, und das Protokoll nennt den Admin mit `viewedAs`. Eine Änderung in fremder Sicht wird abgelehnt (403); sie läuft nur als man selbst.

### 6. Der Werkbank-Bereich „Werkzeuge“

- `ToolList` und `ToolPage` von `@basis-app/workbench` lesen dieselbe Beschreibung; die Werkbank zeigt also genau, was die REST-API der Person anbietet: nach Paketen gruppiert, mit Suche, der Stufe jedes Werkzeugs, seiner Adresse, seiner Eingabe als Formular, „Aufrufen“ über die echte REST-API mit der eigenen Sitzung, der Vorschau und „Bestätigen und ausführen“, der ganzen Antwort und demselben Aufruf fürs Terminal.

## Folgen

- Eine Quelle: Das Werkzeug eines Pakets erscheint sofort in MCP, in der REST-API, in ihrer Beschreibung und in der Werkbank, mit denselben Berechtigungen.
- Beschreibungen der Werkzeuge werden einmal geschrieben, auf Englisch; Titel gibt es in beiden Sprachen.
- Noch offen: Antworten der Werkzeuge haben kein Ausgabe-Schema (`data` ist ein freies Objekt), und ein API-Schlüssel ist keine Spalte der Leseregeln.

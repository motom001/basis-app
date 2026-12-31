# ADR 0005: Ein Werkzeug, jeder Weg dorthin

[English](0005-rest-api-from-tools.md) · **Deutsch**

Ein Werkzeug wird einmal geschrieben. KI-Assistenten erreichen es über MCP, Skripte über eine REST-API mit eigener Beschreibung, Menschen in der Werkbank. Berechtigungen, Bestätigung und Protokoll sind auf jedem Weg dieselben.

![KI-Assistent, Skript und Werkbank gehen durch dieselbe Prüfung von Berechtigungen, Bestätigung und Protokoll und erreichen dasselbe Werkzeug](pictures/0005.de.svg)

![Der Bereich Werkzeuge, angesehen als Claude](../screenshots/workbench/tools-view-as-en.png)

## Zielbild

- **Was Claude kann, kann auch ein Skript,** ohne eine zweite Schnittstelle, die jemand pflegen muss.
- **Die App beschreibt sich selbst.** Wer aufruft, sieht genau, was er benutzen darf. Was gesperrt ist, steht nicht da.
- **Mit anderen Augen sehen.** Ein Admin sieht, was eine andere Person oder ein KI-Assistent sieht.

## Entscheidungen

### 1. Ein Werkzeug, eine Adresse

`docker.containers.list` ist `/rest/v1/docker/containers/list`, eine Verbindung ist ein Teil des Pfads (`/wallbox/@garage/charge`). Werkzeuge, die lesen, sind `GET`, Werkzeuge, die etwas ändern, `POST`. Die Antwort ist dieselbe wie über MCP.

**Warum:** Die Adresse ergibt sich aus dem Namen, niemand muss sie festlegen, und keine zweite Liste kann von der ersten abweichen. `PUT` und `DELETE` bleiben draußen, weil man sie aus Namen erraten müsste.

### 2. Die Beschreibung entsteht für jeden, der fragt

`GET /rest/v1/openapi.json` enthält nur, was dieser Aufrufer benutzen darf, in seiner Sprache. Gesperrtes antwortet mit 404, als gäbe es das nicht.

**Warum:** Eine vollständige Beschreibung würde jedem verraten, welche Geräte es gibt. Und wer ein Skript baut, rennt nicht gegen verschlossene Türen.

### 3. Zuerst lesen; eine Änderung wird bestätigt

Ohne weitere Angabe liest die REST-API nur. Schreiben schaltet eine App mit `writes: true` ein. Dann antwortet eine Änderung, die eine Bestätigung braucht, zuerst mit 202 und einer Vorschau und wird erst mit der Bestätigung ausgeführt. Hat die App Freigaben, fragt sie den Menschen selbst, und der Aufruf wartet bis zu 40 Sekunden auf die Antwort.

**Warum:** Ein Skript macht denselben Fehler hundertmal. Lesen richtet keinen Schaden an; für das Schreiben entscheidet sich jemand bewusst. Mit Freigaben kann ein KI-Assistent seine eigene Änderung nicht selbst bestätigen.

### 4. Wer aufruft

Ein API-Schlüssel, das Token eines zugelassenen KI-Assistenten oder die Sitzung im Browser. Ein Schlüssel hat nie Admin-Rechte.

**Warum:** Ein Schlüssel liegt in einem Skript und geht leichter verloren als eine Anmeldung. Ein verlorener soll nicht die Verwaltung öffnen.

### 5. Ansehen als

Ein Admin kann die Beschreibung mit den Augen einer anderen Person oder eines KI-Assistenten sehen und Werkzeuge aufrufen, die lesen. Eine Änderung mit fremden Augen wird abgelehnt, und das Protokoll nennt den Admin.

**Warum:** „Claude findet meinen Drucker nicht“ lässt sich so nachsehen, ohne ein Konto auszuleihen. Dass sich nichts ändern lässt, hält das Protokoll ehrlich.

### 6. Die Werkbank nutzt dieselbe API

Der Bereich **Werkzeuge** liest dieselbe Beschreibung, ruft dieselben Adressen auf und zeigt jeden Aufruf auch für das Terminal.

**Warum:** Was dort klappt, klappt auch im Skript. Eine Seite mit eigenen Wegen würde nichts beweisen.

## Was daraus folgt

- Ein Werkzeug eines Pakets erscheint in MCP, in der REST-API, in der Beschreibung und in der Werkbank, sobald das Paket installiert ist.
- Beschreibungen von Werkzeugen werden einmal geschrieben, auf Englisch, weil vor allem Maschinen sie lesen; Titel gibt es in beiden Sprachen.
- Was ein Werkzeug zurückgibt, ist nicht im Einzelnen beschrieben: `data` ist ein freies Objekt.

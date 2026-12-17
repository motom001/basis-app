# Wenn die App nicht starten kann

[English](start-problems.md) · **Deutsch**

Du öffnest die Adresse der App und siehst statt der App eine Seite, die sagt, was den Start verhindert. Diese Seite antwortet auch dann, wenn die App noch nicht laufen kann: Der Container hält nicht einfach an, und du musst nicht erst in sein Protokoll schauen. Sie sagt, was passiert ist, was du tun kannst, und prüft alle paar Sekunden von selbst erneut.

Jeder Abschnitt unten gehört zu einer Meldung dieser Seite.

<a id="data-not-writable"></a>

## Die App kann nichts speichern

Die App darf ihren **Datenordner** nicht beschreiben: den Ordner auf deinem Rechner oder NAS, den du in den Container eingebunden hast (in der Compose-Datei unter `volumes`, zum Beispiel `./app-data:/data`). Ohne ihn ginge alles verloren, was du eingibst.

Die Seite nennt den Ordner, den Benutzer, als der die App läuft (zum Beispiel `1000:1000`), und wem der Ordner gerade gehört.

1. Gib den Ordner auf dem Rechner, auf dem der Container läuft, diesem Benutzer:
   `sudo chown -R 1000:1000 ./app-data` (Nummern und Ordner stehen auf der Seite).
2. Oder nimm statt des Ordners ein **benanntes Docker-Volume** (`app-data:/data` und `volumes: { app-data: {} }`): Dann setzt Docker die Rechte selbst.

`chmod 777` brauchst du nicht, PUID oder PGID auch nicht. Sobald der Ordner beschreibbar ist, verschwindet die Seite von selbst und die App startet; ein Neustart des Containers ist nicht nötig.

<a id="cannot-leave-root"></a>

## Die App läuft nicht als root

Der Container startet nur einen Moment als root: Er sieht nach, wem der Datenordner gehört, übernimmt ihn und wechselt dann für immer zu einem normalen Benutzer. Die App selbst läuft nie als root. Für diesen Wechsel braucht der Container drei Rechte, und er hat sie nicht bekommen. Deshalb bleibt die App aus, nur diese Seite antwortet.

1. Ergänze in der Compose-Datei neben `cap_drop: [ALL]`:

   ```yaml
   cap_add:
     - SETUID
     - SETGID
     - CHOWN
   ```

2. Oder starte den Container gleich als normaler Benutzer: `user: "1000:1000"` (der Ordner muss dann diesem Benutzer gehören).
3. Starte den Container neu: `docker compose up -d`.

<a id="disk-full"></a>

## Der Speicher ist voll

Die App konnte nicht schreiben, weil auf dem Speicher ihres Datenordners kein Platz mehr ist. Schaffe dort Platz (alte Sicherungen, Protokolle, Images: `docker system prune` entfernt, was Docker nicht mehr braucht) oder gib dem Datenordner einen größeren Speicher. Die Seite prüft von selbst erneut.

<a id="database-unreachable"></a>

## Die App erreicht ihre Datenbank nicht

Die Datenbank hat nicht geantwortet. Meist startet sie noch, oder ihr Container ist gestoppt.

1. Sieh nach, ob alle Container laufen: `docker compose ps`. Einen gestoppten startest du mit `docker compose up -d`.
2. Prüfe die Adresse der Datenbank in den Einstellungen der App (in der Compose-Datei oder `.env`).

Die Seite prüft von selbst erneut.

<a id="other"></a>

## Etwas anderes

Die Seite nennt den Schritt, in dem der Start stehen geblieben ist, zum Beispiel „Datenbank aktualisieren“. Die genaue Fehlermeldung kann deine Daten enthalten, deshalb steht sie nur im Protokoll des Containers: `docker compose logs <app>`. Der Container versucht es nach einer Weile erneut. Scheitert er immer wieder, eröffne ein Issue im Repository der App mit dem Schritt und dem Fehler aus dem Protokoll (ohne Namen, Adressen und Passwörter).

## Für die App

`startContainer` aus `@basis-app/server` übernimmt den Datenordner (`startAsDataOwner`) und zeigt, wenn das scheitert, diese Seite am Port der App, bis der Ordner beschreibbar ist. Während des eigenen Starts der App erklärt `startup.fail(error)` die bekannten Probleme genauso (`StartProblem`, `startProblemOf`); siehe [Server-Leitfaden](../guides/server.de.md), „Container-Start“.

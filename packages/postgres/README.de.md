# @basis-app/postgres

[English](README.de.md) · **Deutsch**

PostgreSQL für Apps, die einen Datenbankserver brauchen.

## Was steckt drin?

- **Die Verbindung:** Einstellungen ausprobieren, in einem Wort sagen, woran es liegt, und sie sicher in einer Datei ablegen.
- **Migrationen:** die Tabellen auf den neuesten Stand bringen, ganz oder gar nicht.
- **Sichern und Wiederherstellen** für die Sicherung von `@basis-app/server`, ohne `pg_dump`.
- **Für den Betrieb:** Sperren zwischen Prozessen, eine Zustandsprüfung, die Größe des Pools.

## Wofür ist es?

Ein Datenbankserver kann weg, voll oder zu alt sein, und mehrere Prozesse können sich in die Quere kommen. Das Paket bringt mit, was im Alltag dagegen hilft, damit deine App nicht hängen bleibt und sagt, was los ist.

## Wann brauchst du es?

- **Wenn deine App schon PostgreSQL nutzt** oder mehrere Prozesse in dieselben Daten schreiben.
- **Wenn du etwas brauchst, das nur PostgreSQL hat,** etwa seine Erweiterungen.
- **Nicht** für die meisten Apps: SQLite aus [`@basis-app/server`](../server/README.de.md) kommt ohne Datenbankserver aus, und es gibt nichts einzurichten.

## Einbauen

Warum es ein eigenes Paket ist, steht in [ADR 0007](../../docs/adr/0007-postgres-package.de.md). Der Treiber [`postgres`](https://www.npmjs.com/package/postgres) ist eine Peer-Abhängigkeit, seine Version bestimmt also die App.

```sh
npm install @basis-app/postgres postgres
```

```ts
import {
  checkConnection,
  connect,
  ConnectionFile,
  HealthCheck,
  LockConnection,
  migrate,
  ownLockSession,
  urlFromSettings,
  WAIT_FOR_CONNECTION_S,
} from "@basis-app/postgres";

const file = new ConnectionFile({ path: "/data/secret/database.json" });
const stored = await file.read(); // null before the first start
const check = await checkConnection(stored.settings, async (sql) => null);
if (!check.ok) console.warn(check.problem, check.technical); // "password", "no-answer", "no-database" …

const url = urlFromSettings(stored.settings);
const sql = connect(url, { max: 9, waitSeconds: WAIT_FOR_CONNECTION_S });
await migrate(sql, { folder: "/app/migrations" });

const health = new HealthCheck(sql);
await health.check(); // { state: "ok" | "hanging" | "refused", since, forSeconds }

const locks = new LockConnection(ownLockSession(url, "Pantry locks"));
const lock = await locks.take({ space: 1, name: "nightly" }, "nightly");
if (lock) {
  // … work that only one process may do
  await lock.release();
}
```

Das Paket schreibt kein Protokoll und hat keine Texte für Menschen. Es meldet sich über Rückruffunktionen (`onLost`, `onSlow`, `onWait` …) und kurze Wörter (`problem`, `state`), und die App sagt es in ihren eigenen Sprachen.

## Teile

| Teil                                                   | Was er tut                                                                                                                                                                                                                           |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `connect`, `isWaitTimeout`, `poolUsage`, `atMost`      | Ein Pool, dessen Abfragen nach einer Weile aufgeben, statt ewig zu hängen                                                                                                                                                            |
| `ConnectionFile`, `settingsFromUrl`, `urlFromSettings` | Wo die Datenbank ist, in einer Datei, die nur ihr Besitzer lesen kann. `fields` und `extra` passen zu einer Datei, die eine App schon hat                                                                                            |
| `checkConnection`, `explainError`, `createDatabase`    | Probiert Einstellungen aus und sagt in einem Wort, warum es nicht geht; auch, ob der Benutzer eine fehlende Datenbank anlegen darf                                                                                                   |
| `migrate`, `NewerDatabaseError`                        | Führt die `.sql`-Dateien eines Ordners der Reihe nach aus, ganz oder gar nicht, immer nur ein Prozess. Lehnt eine Datenbank ab, die schon eine neuere Version umgestellt hat. `table` passt zu einer Tabelle, die eine App schon hat |
| `postgresSource`                                       | Die Datenbank als Quelle für die Sicherung von `@basis-app/server`, ohne pg_dump, siehe unten                                                                                                                                        |
| `LockConnection`                                       | Sperren zwischen Prozessen über eine Verbindung außerhalb des Pools: für eine einzelne Arbeit (`take`), solange die App läuft (`standing`), und ein Lebenszeichen, das sagt, ob ein Prozess allein ist (`alive`)                     |
| `HealthCheck`                                          | `SELECT 1` über den Pool der Anfragen, damit auch ein voller Pool auffällt                                                                                                                                                           |
| `WaitProbe`, `PoolMeter`, `sessionCounts`              | Wie lange Anfragen auf eine Verbindung warten; gemessen wird nur, solange jemand fragt                                                                                                                                               |
| `connectionCount`, `shareConnections`, `poolSize`      | Wie viele Verbindungen es gibt und wie mehrere Prozesse sie teilen                                                                                                                                                                   |
| `retryOnDeadlock`                                      | Wiederholt eine Transaktion, nachdem sich zwei gegenseitig blockiert haben                                                                                                                                                           |
| `authMethod`, `serverMajorVersion`, `judgeVersion`     | Wie sich die App bei PostgreSQL anmelden soll (MD5 ist veraltet) und ob dessen Version unterstützt wird                                                                                                                              |

**Warum Sperren eine eigene Verbindung haben:** Eine Sperre, die sich eine Verbindung aus dem Pool leiht, hält sie fest, während ihre Arbeit auf eine weitere wartet. Bei genug Sperren gleichzeitig blockiert sich der Pool für immer. PostgreSQL bindet diese Sperren an die Sitzung und erlaubt darin beliebig viele.

## Sicherung

```ts
import { Backups, folderSource } from "@basis-app/server";
import { postgresSource } from "@basis-app/postgres";

const backups = new Backups({
  sources: [
    postgresSource({
      sql,
      url,
      migrations: { folder: "/app/migrations" },
      withoutRows: ["sessions"],
      countTables: ["jars", "users"],
    }),
    folderSource({ path: "/data/files" }),
  ],
  // … folder, settings, backupKey
});
```

Die App liest ihre eigenen Tabellen, alle zum selben Zeitpunkt, während andere weiterschreiben. Die Sicherung enthält die Zeilen und die Liste der Migrationen, keine Tabellen oder Indizes. Darum hängt sie nicht an der Version von PostgreSQL und taugt auch für den Umzug auf eine neue.

- **Was draußen bleibt:** `withoutRows` (Sitzungen, ein Index, den Trigger wieder füllen), `withoutColumns` (was die Datenbank berechnet) und `onlyRows` (nur manche Zeilen, als SQL-Bedingung).
- **Wiederherstellen:** Neben dem jetzigen Schema entsteht ein zweites, mit den Migrationen, die die Sicherung kannte, ihren Zeilen (direkt aus der Sicherung, nie lesbar auf der Platte) und dann den heutigen Migrationen. `check` kann es ansehen oder anpassen. Erst wenn jede Quelle geprüft ist, tauschen die beiden Schemas ihre Namen. Geht vorher etwas schief, wurden die jetzigen Daten nie berührt.
- **Voriger Stand:** gelöscht, wenn er vorher gesichert wurde, sonst `keepPreviousDays` (7) Tage lang als `restore_previous_…` aufbewahrt.
- **Probe-Wiederherstellung:** dasselbe bis zum Tausch, dann wird das Schema gelöscht.

Eine Wiederherstellung ersetzt das ganze Schema (`public`). Erweiterungen wie `pg_trgm` gehören deshalb in ein eigenes Schema, sonst verschwinden sie mit dem vorigen, und Rechte für andere Datenbankbenutzer müssen neu vergeben werden. Die Verbindungen der App finden die neuen Tabellen von selbst. Was die App im Speicher hält, muss sie neu lesen, am einfachsten durch einen Neustart. Tabellen, die im Kreis aufeinander verweisen, gehen nicht: Die zuerst gefüllte verweist auf Zeilen, die es noch nicht gibt, und die Probe-Wiederherstellung meldet das.

## Tests

Die Tests laufen gegen ein echtes PostgreSQL: das aus `TEST_DATABASE_URL` (dessen Benutzer Datenbanken anlegen darf) oder ein frisches in einem temporären Ordner, wenn die Programme unter `/usr/lib/postgresql` installiert sind. Ohne beides werden diese Tests auf deinem Rechner übersprungen und schlagen in der CI fehl.

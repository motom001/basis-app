# Fassungen eines Eintrags

Wer hat etwas geändert, wann und was? Und wie bekomme ich es zurück? Für alles, was jemand einrichtet und worauf andere sich verlassen: Regeln, Automatisierungen, Vorlagen.

<!-- example: versions -->

- **Klapp eine Zeile auf,** dann siehst du jede Änderung. Zwei Fassungen lassen sich vergleichen.
- **Vor dem Wiederherstellen steht da, was sich ändert.** Daraus wird eine neue Fassung, also lässt sich auch das zurücknehmen.
- **`DeletedEntries`** steht unter einer Liste und sagt, wer was gelöscht hat. Es ist ein Nachweis, zurück kommt daraus nichts; dafür gibt es den [Papierkorb](../../../docs/manual/recycle-bin.de.md).

## Auf dem Server

`Versions` aus `@basis-app/server` bewahrt die Fassungen auf. Du sagst, wie ein Eintrag gelesen und gespeichert wird und wie seine Änderungen heißen:

```ts
import { DatabaseSync } from "node:sqlite";
import { Versions, describeFields, sqliteVersionsRepo, versionsRoutes } from "@basis-app/server";

const versions = new Versions({
  repo: sqliteVersionsRepo(new DatabaseSync("/data/app.db")),
  personName: async (id) => (await accounts.get(id))?.name ?? null,
  kinds: [
    {
      kind: "plan",
      read: async (id) => {
        const plan = await plans.get(id);
        return plan && { name: plan.name, data: plan };
      },
      restore: (id, data) => plans.save(id, data),
      describe: describeFields([
        { key: "name", label: () => "Name" },
        { key: "degrees", label: () => "Temperature" },
      ]),
    },
  ],
});
const routes = versionsRoutes({ versions, authenticate });
```

Die Tabelle gehört zur Datenbank der App (`sqliteStore` legt sie an). Für eine andere Datenbank schreibst du ein eigenes `VersionsRepo`.

### Nach jedem Speichern

```ts
await versions.as({ author: { kind: "person", id: actor.id } }, async () => {
  await plans.save(id, plan);
  await versions.keep("plan", id);
});
```

- **`as`** sagt, wer es ist: eine Person, ein Paket, eine Automatisierung oder die App selbst. Alles darin ist ein Vorgang.
- **Wer innerhalb von zehn Minuten weiterarbeitet, schreibt dieselbe Fassung fort.** So bleibt die Liste kurz.
- **Lösch mit `versions.remove("plan", id, () => plans.delete(id))`.** Dann bleibt die letzte Fassung stehen, mit der Angabe, wer gelöscht hat.
- **`versions.reconcile(appVersion)`** beim Start hält auch fest, was ein Update geändert hat; dafür braucht die Art `all`.

### Bevor du anfängst

- **Keine Geheimnisse in `read`.** Alles darin sieht, wer die Fassungen sehen darf. Lass auch Zeiten weg, die sich von selbst ändern.
- **Nur Admins dürfen Fassungen sehen,** solange deine Art mit `may` nichts anderes sagt.
- **`restore` speichert auf dem normalen Weg,** mit allen deinen Prüfungen. Zum Ablehnen wirf `new RestoreRefused("…")`; mit `{ ask: true }` wird erst nachgefragt.
- **Je Eintrag bleiben 200 Fassungen** (`maxPerItem`). `forget` löscht alle, etwa wenn jemand seine Daten entfernt haben möchte.

## In der Seite

```tsx
const source = useMemo(() => httpVersions("plan", plan.id), [plan.id]);

<Versions source={source} saved={plan.updatedAt} onRestored={reload} />;
```

Fragt deine App bisher nirgends nach, setz `<Questions />` einmal in deine App ([Fenster und Rückfragen](dialogs.de.md)).

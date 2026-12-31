# Saved versions of an entry

Who changed something, when and what? And how do I get it back? For everything people set up and others rely on: rules, automations, templates.

<!-- example: versions -->

- **Open a line** to see every change. Two versions can be compared.
- **Restoring first says what will change.** It makes a new version, so it can be undone too.
- **`DeletedEntries`** stands below a list and says who deleted what. It is a record, nothing comes back from it; for that there is the [recycle bin](../../../docs/manual/recycle-bin.md).

## On the server

`Versions` of `@basis-app/server` keeps the saved versions. You tell it how to read an entry, how to save it and how to name its changes:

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

The table is part of the app's database (`sqliteStore` creates it). For another database, write your own `VersionsRepo`.

### After each save

```ts
await versions.as({ author: { kind: "person", id: actor.id } }, async () => {
  await plans.save(id, plan);
  await versions.keep("plan", id);
});
```

- **`as`** says who it is: a person, a package, an automation, or the app itself. Everything inside is one operation.
- **Who goes on working within ten minutes goes on with the same version.** So the list stays short.
- **Delete with `versions.remove("plan", id, () => plans.delete(id))`.** Then the last version stays, with who deleted it.
- **`versions.reconcile(appVersion)`** at the start also notes what an update changed; for this a kind needs `all`.

### Before you begin

- **No secrets in `read`.** Everything in it is shown to those who may see the versions. Leave out times that change by themselves too.
- **Only admins may see versions,** unless your kind says something else with `may`.
- **`restore` saves the normal way,** with all your checks. To say no, throw `new RestoreRefused("…")`; with `{ ask: true }` people are asked first.
- **200 versions of each entry are kept** (`maxPerItem`). `forget` erases them all, for instance when somebody wants their data removed.

## In the page

```tsx
const source = useMemo(() => httpVersions("plan", plan.id), [plan.id]);

<Versions source={source} saved={plan.updatedAt} onRestored={reload} />;
```

Where nothing is asked yet, put `<Questions />` once into your app ([windows and questions](dialogs.md)).

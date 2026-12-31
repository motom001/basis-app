# ADR 0007: PostgreSQL only for those who need it

**English** · [Deutsch](0007-postgres-package.de.md)

SQLite comes with `@basis-app/server` and is enough for most apps. An app that needs a database server adds `@basis-app/postgres`.

![Most apps: server package and one file. An app such as Ablago adds the postgres package and a PostgreSQL server](pictures/0007.en.svg)

## Aim

- **A small app stays small.** Whoever runs an app for a household starts one container and backs up one folder.
- **A large app finds experience.** What goes wrong with a database server is solved once.

## When which

| SQLite is enough               | PostgreSQL pays off                                       |
| ------------------------------ | --------------------------------------------------------- |
| one machine, one app           | several processes or machines on the same data            |
| a household, a small office    | full-text search over many documents, special indexes     |
| nobody wants to run a database | a PostgreSQL is there already and somebody looks after it |

## Decisions

### 1. A package of its own

`@basis-app/server` does not know it, and an app with SQLite installs nothing of it. The app itself chooses the version of the driver `postgres`.

**Why:** what is not installed needs no update and has no security hole. And an app never has two copies of the driver.

### 2. No layer over both databases

The package brings no query language of its own and does not hide which database is used.

**Why:** such a layer would allow only what both can do, and an app takes PostgreSQL precisely for the rest. So it stays small enough to look over.

### 3. The package reports, the app speaks

It says short words such as `no-database` or `hanging`, writes no log and has no texts for people.

**Why:** every app has its own languages and its own log. The word is enough to say something helpful.

### 4. An app keeps its tables and files

Name of the migration table, lock and fields of the settings file can be set.

**Why:** Ablago runs in many places. No installation should have to be converted by hand.

### 5. Tests against a real PostgreSQL

The tests start one. If it is missing in CI, that is an error, not a skipped test.

**Why:** locks, broken connections and full pools cannot be imitated. A silently skipped test would look like a passed one.

## What follows

- The accounts and rights of `@basis-app/server` stay in their SQLite file even in an app with PostgreSQL, or in the app's own tables.
- There is no tool that moves an app from one to the other. So choose early, by the table above.

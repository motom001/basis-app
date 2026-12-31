# ADR 0002: Shared packages instead of copies

**English** · [Deutsch](0002-workbench-from-ablago.de.md)

What more than one app needs lives in a package of basis-app. An app takes it as a dependency and passes in what is its own.

![The apps stand on ports, the ports on the packages workbench, packages and server](pictures/0002.en.svg)

## Aim

- **Know one app, know the next.** Overview, notices, packages, designs and log look and work the same everywhere.
- **Fix it once.** A repaired bug reaches every app with a new version.
- **An app stays itself.** Documents in Ablago, devices in CustosHome, the house model in DomusVox: no package knows of them.

## Decisions

### 1. Move code, never copy it

A part that a second app needs moves from the app into a package, with its tests, and the app takes it back from there. Many parts started in Ablago, because they had proved themselves there in everyday use.

**Why:** copies drift apart within weeks, and a security fix would have to be found and made in each. Rebuilding would give away the experience that is in tested code.

### 2. Three packages with one job each

| Package                | Its job                                                                                     | Why on its own                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `@basis-app/workbench` | The pages of the Workbench and the answers they need                                        | An app without an admin area does not install it                                |
| `@basis-app/packages`  | Catalogues, signatures, install and update, the runner for package code, the registry tools | The runner is the part most sensitive to attacks; it stays easy to look over    |
| `@basis-app/server`    | Accounts, rights, OAuth, log, backup, maintenance                                           | An app may use it with pages of its own ([ADR 0001](0001-server-technology.md)) |

Colours and controls are in `@basis-app/ui`, on which the Workbench stands.

### 3. Ports: a package asks, the app answers

A server part gets what it needs through small interfaces and reaches for nothing else:

| Port       | The question behind it                                  | If the app says nothing                |
| ---------- | ------------------------------------------------------- | -------------------------------------- |
| `Store`    | Where do I keep this?                                   | a SQLite file                          |
| `Logger`   | Where do I report what I do?                            | the logger of `@basis-app/server`      |
| `Texts`    | How do I say this in the person's language?             | the package's German and English texts |
| `Rights`   | May this account see or change this area?               | `authorize()` of `@basis-app/server`   |
| `AppInfo`  | What is the app called, where are manual and catalogue? | nothing: the app has to say it         |
| `Areas`    | Which areas does the app add to the Workbench?          | none                                   |
| `Contents` | Which kinds of content can a package bring to this app? | only the built-in kinds                |

**Why:** the package stays free of any app's inner life, and a test puts something simple in place of each port. An app with a database or a sign-in of its own does not have to give it up.

### 4. What is special stays in the app

Folder types, mailboxes and text recognition stay in Ablago, devices in CustosHome. They come back into the shared pages through `Areas` and `Contents`.

**Why:** a package that knows every app becomes heavy for all of them. The rule: only what a second app really needs moves.

### 5. One tool chain for catalogues

Every catalogue of packages uses the same form, signature, checks and runner, whichever app it is for.

**Why:** whoever has written a package for one app can write one for the next, and the check of a signature exists once.

### 6. Storage: a file first, a database server only where it pays

SQLite is the default for everything the packages keep. PostgreSQL stays where an app uses it anyway ([ADR 0007](0007-postgres-package.md)). Files stay for what an app keeps as documents of its own, such as the house model. Load and log lines of the last hours stay in memory.

**Why:** an app for a household should not need a second container. Settings in plain JSON files are left out, because two writers at once could lose something.

## What follows

- A change to a package has to fit every app. That is why it is tried out in the [showcase](../../examples/showcase/README.md) first.
- Something new for all needs a moment of thought: package or app? In doubt it starts in the app and moves when the second one asks.

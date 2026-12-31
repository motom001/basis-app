# Architecture decisions (ADR)

**English** · [Deutsch](README.de.md)

Why basis-app is built the way it is. Each page shows the aim, what holds today and the reasons, with a picture. What was turned down is there where it explains the why.

| Decision                                                                | What it explains                                                                                    |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [0001 Technology of @basis-app/server](0001-server-technology.md)       | Why sign-in, rights and log fit into every app: standard web types, one SQLite file, safe defaults. |
| [0002 Shared packages instead of copies](0002-workbench-from-ablago.md) | Why shared parts live in packages, how they are cut, and how an app passes in what is its own.      |
| [0003 Rules that explain themselves](0003-rights-from-rules.md)         | Why rights with conditions are rules from top to bottom, and why the test run is the same function. |
| [0004 One package, several connections](0004-package-instances.md)      | Why a package is installed once and connects often, and why an AI assistant still sees one tool.    |
| [0005 One tool, every way to it](0005-rest-api-from-tools.md)           | Why MCP, REST API and Workbench offer the same tools with the same rights.                          |
| [0006 One table of rights](0006-one-table-of-rights.md)                 | Why one table says what an AI assistant may do, and why nothing opens by itself.                    |
| [0007 PostgreSQL only for those who need it](0007-postgres-package.md)  | When SQLite is enough, when PostgreSQL pays off, and why it is a package of its own.                |

They fit together like this: packages instead of copies (0002) are the ground, the server (0001) carries sign-in and storage, with PostgreSQL where it is needed (0007). Installed packages connect to devices (0004), their tools are open to assistants and scripts (0005), and the table of rights decides what each of them may do (0006). Rules (0003) are for rights with conditions.

## Writing or changing a decision

- **The page describes today.** When something changes, change the page. The way there is in the history of the file, not in the text: no dates, no issue numbers, no "until now".
- **For a new one** take the next free number: `NNNN-short-topic.md` and `NNNN-short-topic.de.md`, a line in the table above in both languages, and the page in `website/handbook/contents.mjs`.
- **The headings:** Aim, Decisions (numbered, each with its **Why**), What follows; What was turned down if it helps.
- **The numbers of the decisions stay,** because code points at them. A page that no longer holds is worked into the one that does; its address stays and leads there.
- **The picture** is in `scripts/adr-pictures.mjs`; `node scripts/adr-pictures.mjs` draws it in both languages.

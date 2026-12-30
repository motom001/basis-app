# ADR 0006: One table of rights: create, read, update, delete, execute

**English** · [Deutsch](0006-one-table-of-rights.de.md)

- **Status:** accepted
- **Date:** 2026-12-26
- **Issue:** #481
- **Replaces:** [ADR 0003](0003-rights-from-rules.md) for connected apps. Its rules are still read, once, to move them.

## Context

Two pages decided together what a connected app may do: the read rules of ADR 0003 (does it see a tool) and the levels of #197 (may it change something). Thomas, using CustosHome, could not tell the two apart: the overview counted writing tools as read rights, and `+R` stood on tools the level refused. What he wants is one table, a click that counts at once, and no rules to keep by hand.

## Decision

### 1. Five rights per row

**C** create, **R** read, **U** update, **D** delete, **X** execute (switch, start, restart). Each is `no`, `ask` (allowed, each call is confirmed first) or `yes`. Reading that is asked (#592) shows as `R?`; a tool that reads has no preview, so the question only says that nothing changes.

A tool says which rights a call needs (`rights`), and a call needs all of them. A read tool needs R. A writing tool that says nothing needs C, U, D and X, because nobody can tell which it will use. That is the safe side, and tools of today keep working.

### 2. The nearest row decides, right by right

A row of a column sets some of the five; what it leaves out comes from the group above. Setting a right on a group holds for everything below it: rows below lose what they set for that right. The levels of #197 stay as a short form for all five, for people, roles and the defaults of tools.

A tool locked for AI assistants (#344) opens only in its own row. A click on its group does not open it, but closes it.

### 3. In effect at once, and taken back exactly

There is no save. `setGrant` changes one row and keeps the rows it touched, before and after, for the last 50 changes. `undo` puts exactly those rows back. Once a later change touched one of them, taking back is refused instead of guessing.

Allowing more needs a fresh sign-in, also when it is a change taken back. Taking away does not.

### 4. New apps start with a copy

An app starts with a copy of the column of new ones, made at its first use, and stands on its own from then on. Before, it followed that column, so a click for new apps silently reached old ones. New API keys have such a column too.

### 5. The move

`moveToTable` runs at start, or with the first click. For every app, every key and new ones it works out what holds for each row from rules, levels and locks, and writes the fewest rows that say the same. It compares old and new for every tool before it writes; a difference stops it. A tool whose package is not loaded cannot be compared: a row of its own keeps its rights, and what only a rule had opened is closed and named on the page (`table.closed`) until its row is set. The rules then go, and what was there stays readable (`GET /api/rights/before`).

### 6. The page shows what holds

`GET /api/rights` answers for every tool and column what holds in the end, with the person behind the app, what was agreed to at sign-in and the lock applied. The page computes nothing itself, so it cannot disagree with the server.

### 7. A package says what each action needs

One tool often creates, changes and deletes. Its `rights` can go by a required input with an `enum`: `{ by: action, values: { rename: [U], remove: [D] } }`. The right is checked in the app for each call, after the input fits its schema and before a preview, the same over MCP and REST. Lists of tools name only the values that are open.

In doubt it is strict. A writing tool that says nothing, says it unclearly, or gets a value it does not name needs C, U, D and X. An app never refuses a package for it; the check of the registry reports it. A read tool can only say R.

### 8. An update never allows more by itself

The server keeps what each tool was taken to need. When an update says something else, a call needs both, the old and the new, until an admin accepts it on the row of the tool (fresh sign-in). The row shows old and new for each action, and what was shown is sent with the yes: when the package says something else by then, the server refuses (409) and the page shows the new state. So a package cannot turn "delete" into "update" and thereby delete. Where nobody could do more by the new saying, it is taken over without asking, before the next change of rights. A tool nothing was taken from yet counts as one that said nothing.

## Consequences

- One place answers "what may Claude do here", and a click there is all it takes.
- What a table cannot say is gone: "everyone but Claude" as one living rule, names and order of rules, and the test run that explained them. The result is kept; a later change needs one click per column.
- Conditions such as time of day or presence, which ADR 0003 kept for later, have no place in the table. If they come, they come beside it.
- A tool that comes with an update of a package inherits from its group. If its group has only some of C, U, D and X, it stays off until an admin accepts what it needs; with all four at `yes` it may act without asking. The update itself asks for a new confirmation when it brings a new writing tool.

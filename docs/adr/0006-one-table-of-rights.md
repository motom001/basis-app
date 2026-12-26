# ADR 0006: One table of rights: create, read, update, delete, execute

**English** · [Deutsch](0006-one-table-of-rights.de.md)

- **Status:** accepted; the server part is built
- **Date:** 2026-12-26
- **Issue:** #481
- **Replaces:** [ADR 0003](0003-rights-from-rules.md) for connected apps. Its rules are still read, once, to move them.

## Context

Two pages decided together what a connected app may do: the read rules of ADR 0003 (does it see a tool) and the levels of #197 (may it change something). Thomas, using CustosHome, could not tell the two apart: the overview counted writing tools as read rights, and `+R` stood on tools the level refused. What he wants is one table, a click that counts at once, and no rules to keep by hand.

## Decision

### 1. Five rights per row

**C** create, **R** read, **U** update, **D** delete, **X** execute (switch, start, restart). Each is `no`, `ask` (allowed, each call is confirmed first) or `yes`. Reading is never asked.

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

`moveToTable` runs at start, or with the first click. For every app, every key and new ones it works out what holds for each row from rules, levels and locks, and writes the fewest rows that say the same. It compares old and new for every tool before it writes; a difference stops it. The rules then go, and what was there stays readable (`GET /api/rights/before`).

### 6. The page shows what holds

`GET /api/rights` answers for every tool and column what holds in the end, with the person behind the app, what was agreed to at sign-in and the lock applied. The page computes nothing itself, so it cannot disagree with the server.

## Consequences

- One place answers "what may Claude do here", and a click there is all it takes.
- What a table cannot say is gone: "everyone but Claude" as one living rule, names and order of rules, and the test run that explained them. The result is kept; a later change needs one click per column.
- Conditions such as time of day or presence, which ADR 0003 kept for later, have no place in the table. If they come, they come beside it.
- A tool that comes with an update of a package inherits from its group, as before. With `yes` on the group it may act without asking.

## Not now

- **Tools with several actions.** One tool often creates, changes and deletes (`automations.change`). To tell these apart, a package has to say which right each action needs, and the server has to check it per call. The manifest is read in the package runner, which is changed elsewhere at the moment.

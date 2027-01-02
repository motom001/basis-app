# ADR 0006: One table of rights

**English** · [Deutsch](0006-one-table-of-rights.de.md)

One table answers "what may Claude do here?", for every AI assistant and every API key. A click counts at once and can be taken back.

![The package docker allows R and asks for X, the group sets nothing, so the tool restart asks first](pictures/0006.en.svg)

![The table of rights in the Workbench](../screenshots/workbench/rights-en.png)

## Aim

- **One place.** Whoever wants to know what an AI assistant may do looks in one table and nowhere else.
- **One click.** No draft, no saving, no rules to keep.
- **No surprise.** Nothing opens by itself, neither through an update nor through a new tool.

## Decisions

### 1. Five rights: C, R, U, D and X

Create, read, update, delete and execute (switch, start, restart). Each is **no**, **ask** (a person confirms every call) or **yes**. A tool says which it needs, and a call needs all of them. A tool that changes something but does not say what needs C, U, D and X.

**Why:** "may write" is too coarse. Adding an appointment is harmless, deleting the calendar is not. And who says nothing is treated strictly, because the app cannot know what will happen.

### 2. The nearest row decides, right by right

Rows are packages, their connections, groups and tools. What a row does not set comes from the row above. A click on a group holds for everything in it. A tool its package locks for AI assistants opens only on its own row.

**Why:** a home has hundreds of tools, and nobody sets them one by one. The lock keeps a click on a large group from opening the one dangerous tool in it.

### 3. In effect at once, taken back exactly

There is no button for saving. The last 50 changes are listed and can be taken back; what stood there before comes back exactly. If a later change touched the same place, the app refuses instead of guessing. Allowing more needs a fresh sign-in, taking away never does.

**Why:** a draft would mean the table shows something that does not hold. Taking away has to be quick when something goes wrong; giving may take a moment.

### 4. A new assistant starts with a copy

There is a column for new ones. An assistant gets a copy of it at its first use and stands on its own from then on. API keys do the same.

**Why:** if it followed the column, a click for new ones would silently change the old ones as well.

### 5. Earlier rights move in without changing

`moveToTable` brings an app's earlier levels and read rules into the table and compares old and new for every tool. A difference stops it. What cannot be compared because its package is not loaded stays closed and is named on the page.

**Why:** an update must not give anybody more or less than before without a word.

### 6. The page computes nothing

The server says for every cell what holds in the end, with the person behind the assistant and every lock. The page only draws it.

**Why:** two calculations would sooner or later differ, and the page would show something wrong.

### 7. A tool can need different rights for each action

A tool that can rename and remove says for each action what it needs. An assistant that may only rename finds only that among the choices.

**Why:** otherwise a package would have to split into many small tools only for the rights, and an assistant works better with few.

### 8. An update never allows more by itself

The app remembers what a tool was taken to need. If a new version says something else, both hold until an admin accepts it on the row.

**Why:** otherwise a package could turn "delete" into "update" with an update and would be allowed to delete.

### 9. "Without asking" in the column of an app means it

An app never gets more than its person. But that a change of a person is asked is only the default of the tool; nobody chose it. Where an admin allows an app something without asking, this default gives way, for this app alone. If a row of the person or their role says "ask", that stays, and what they may not do at all stays closed.

**Why:** a script that runs at night has nobody to ask. If the default counted more than the click, the table would show a choice that has no effect.

## What was turned down

- **Rules from top to bottom** ([ADR 0003](0003-rights-from-rules.md)): they are good at conditions, but beside a table they mean looking in two places. "Everyone but Claude" as one living sentence is missing here; it takes one click per column.
- **Levels** (none, read, confirm, write): one word for everything cannot tell adding from deleting. They remain as a short form for people, roles and the defaults of tools.
- **Conditions such as time of day:** they have no place in a table. If they are needed, they come beside it.

## What follows

- A new tool takes over what its group allows. If that is not enough, it stays closed until an admin looks at it.
- If a group allows everything, a new tool in it may act at once. The update that brings it therefore asks for confirmation.

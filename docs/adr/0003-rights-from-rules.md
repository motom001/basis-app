# ADR 0003: Rules that explain themselves

**English** · [Deutsch](0003-rights-from-rules.de.md)

When a right depends on conditions, it is written as rules from top to bottom, and the page shows for every answer how it came about. What AI assistants and API keys may do is not in rules but in one table: [ADR 0006](0006-one-table-of-rights.md).

![Standard, rule 1, rule 2 with stop, rule 3 not checked; evaluate gives result and steps to server and page](pictures/0003.en.svg)

## Aim

- **Say it as one would say it aloud:** "In this folder everybody reads, only the bookkeeping changes something."
- **See why.** For one person and one entry the page shows step by step what applied.
- **One form for every app.** Ablago's rights of folder types and conditions in other apps are the same thing.

## Decisions

### 1. A standard, then rules from top to bottom

First stands what holds without any rule. Then come the rules in order; each has conditions and says for each right yes, no or nothing. "Stop" ends the check.

**Why:** a table of all people and all entries soon has thousands of cells. A few sentences in order say the same and can be read. Mail filters work alike, so people know it.

### 2. A rule set for each thing

Every folder type, every system has its own short list.

**Why:** in one long list nobody finds the rule that matters, and a change in one place would have effects in another.

### 3. Evaluation and test run are the same function

`evaluate` returns the result **and every step**. The server uses the result, the page shows the steps.

**Why:** a test run with code of its own would sooner or later say something else than the server does. This way that cannot happen.

### 4. When in doubt, nothing more is allowed

If an app does not know a kind of condition, for example because a newer version wrote it, the rule only takes away. And no rule gives an AI assistant more than the person behind it has.

**Why:** a mistake may lock somebody out, but must not open a door.

### 5. A small package without dependencies

The code is in [`@basis-app/rules`](../../packages/rules/README.md) and runs in the browser and on the server. The app names its rights and its kinds of condition.

**Why:** only so can both sides use the same function, and the package needs to know nothing of folders or devices.

## Why AI assistants have a table instead

For them the question is another one: "What may Claude do here?" The answer should be visible at a glance and changeable with one click. Conditions are hardly ever needed there, and rules beside a table would mean looking in two places. [ADR 0006](0006-one-table-of-rights.md) explains the table.

## What follows

- The order of rules matters. The test run shows it, with "not checked" for everything after a stop.
- A new kind of condition is one more entry in the app's list of tests; the form of the rules stays.

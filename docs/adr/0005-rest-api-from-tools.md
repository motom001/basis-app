# ADR 0005: One tool, every way to it

**English** · [Deutsch](0005-rest-api-from-tools.de.md)

A tool is written once. AI assistants reach it over MCP, scripts over a REST API with its own description, people in the Workbench. Rights, confirmation and log are the same on every way.

![AI assistant, script and Workbench pass the same check of rights, confirmation and log and reach the same tool](pictures/0005.en.svg)

![The area Tools, viewed as Claude](../screenshots/workbench/tools-view-as-en.png)

## Aim

- **What Claude can do, a script can do too,** without a second interface somebody has to maintain.
- **The app describes itself.** Whoever calls sees exactly what they may use. What is closed is not there.
- **Look with other eyes.** An admin sees what another person or an AI assistant sees.

## Decisions

### 1. One tool, one address

`docker.containers.list` is `/rest/v1/docker/containers/list`, a connection is part of the path (`/wallbox/@garage/charge`). Tools that read are `GET`, tools that change something `POST`. The answer is the same as over MCP.

**Why:** the address follows from the name, so nobody has to define it, and no second list can drift from the first. `PUT` and `DELETE` are left out because they would have to be guessed from names.

### 2. The description is made for each caller

`GET /rest/v1/openapi.json` holds only what this caller may use, in their language. Something closed answers 404, as if it did not exist.

**Why:** a complete description would tell everybody which devices there are. And whoever builds a script does not run into closed doors.

### 3. Reading first; a change is confirmed

Without anything set, the REST API only reads. An app switches writing on with `writes: true`. Then a change that needs confirmation answers 202 with a preview first and carries it out only with the confirmation. If the app has approvals, it asks the person itself, and the call waits up to 40 seconds for the answer.

**Why:** a script makes the same mistake a hundred times. Reading does no harm; for writing somebody decides on purpose. With approvals an AI assistant cannot confirm its own change.

### 4. Who calls

An API key, the token of an approved AI assistant or the session in the browser. A key never has admin rights.

**Why:** a key lies in a script and gets lost more easily than a sign-in. A lost one should not open the administration.

### 5. View as

An admin can see the description through the eyes of another person or an AI assistant and call tools that read. A change through other eyes is refused, and the log names the admin.

**Why:** "Claude does not find my printer" can be looked into this way without borrowing an account. That nothing can be changed keeps the log honest.

### 6. The Workbench uses the same API

The area **Tools** reads the same description and calls the same addresses, and it shows each call for the terminal.

**Why:** what works there works in a script. A page with ways of its own would prove nothing.

## What follows

- A tool of a package appears in MCP, in the REST API, in the description and in the Workbench as soon as the package is installed.
- Descriptions of tools are written once, in English, because machines read them above all; titles exist in both languages.
- What a tool returns is not described in detail: `data` is a free object.

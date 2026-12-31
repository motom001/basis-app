# ADR 0005: A REST API with OpenAPI from the tools, and a Workbench area to browse them

**English** · [Deutsch](0005-rest-api-from-tools.de.md)

- **Status:** accepted, built: `restRoutes` of `@basis-app/server`, Workbench → Build → Tools
- **Date:** 2026-12-14
- **Builds on:** #191 (MCP tools with rights), #26 (confirmation), #45 (API keys), ADR 0003 (rights from rules), ADR 0004 (instances)

![The area Tools, viewed as Claude](../screenshots/workbench/tools-view-as-en.png)

## Context

CustosHome connects many systems of the home and offers them to AI assistants over MCP. Thomas wants the same tools as a plain REST API with an OpenAPI description, for scripts and other programs, and a self-documenting home: the description shows exactly what the caller may use, and what someone may not read is not in it. He also wants to look through every tool in the Workbench, call it with test values while looking for a fault, and see what another person or an approved AI assistant such as Claude sees.

The tools, their rights, the confirmation and the log exist already (`McpTools`, `Rights`, `Confirmations`, `AuditLog`). A second, parallel model would drift apart from them.

## Decision

### 1. One tool, one operation; one instance, one path

- `restRoutes` serves `McpTools` below `/rest/v1`. A tool's rights path becomes its address: `docker.containers.list` → `/docker/containers/list`, `wallbox.@garage.charge` → `/wallbox/@garage/charge`. A tool of a package with several connections has one path per connection, so a connection someone may not read disappears from the description like a tool.
- Read tools are `GET`, their input as query parameters (numbers, booleans and lists turned into the schema's types, objects as JSON). Write tools are `POST` with a JSON body. The tools say only "read" or "write", so there is no `PUT` or `DELETE` guessed from names.
- The answer is `{ text, data? }`, the same as over MCP.

### 2. The description is made for each caller

- `GET /rest/v1/openapi.json` (OpenAPI 3.1) holds only the operations `Rights.authorize` does not deny the caller: the same check as MCP's tool list, with levels, the cap of an API key, the scopes and own levels of a connection, and read rules. A denied tool answers 404, as one that does not exist.
- Each operation has the tool's title (in the caller's language) as summary, its description, the connection's name, `x-decision` (`allow` or `confirm`) and `x-rights` (the name in rights and log).

### 3. Reading first; changes, when switched on, are confirmed as over MCP

- By default the REST API **only reads**: write tools are neither described nor callable. Thomas decided to start with reading and to look at writing later. An app switches writing on with `writes: true`; then:
- At the level "Write after confirmation" the first `POST` answers **202** with the preview and a one-time confirmation; the same `POST` with the header `Confirmation` carries it out (5 minutes, once, bound to person, connection, tool and arguments). Other arguments or a used confirmation answer 409.
- In an app with `Approvals` (#561) an API key or an AI assistant gets no confirmation it could send back by itself: the app asks the person, holds the call for up to 40 seconds and answers 200 after a yes, 403 after a no, and 202 with `status: "waiting"` while nobody answered; the same call again goes on waiting. Only the person in the browser confirms with the header.
- A script that should change something without asking needs the level "Write" for its person or key. Everything is logged as over MCP, with `api: "rest"` and the app or key.

### 4. Who calls

- `restCallers` tries an API key (`Bearer bas_key_…`, never admin rights, cut to its level), then the access token of an approved AI assistant, then the session of the browser. A change from the browser must come from the server's own page (`Origin`).

### 5. View as

- An admin in the browser may ask for the description as another person (`?as=<account id>`, as with an API key that may write) or as an approved AI assistant (`?as=connection:<id>`, its scopes and own levels as over MCP). `GET /rest/v1/viewers` lists both.
- With the header `View-As` the admin may call **read** tools through those eyes: the other's rights decide, the tool runs for the admin, and the log names the admin with `viewedAs`. A change through other eyes is refused (403); it runs only as oneself.

### 6. The Workbench area "Tools"

- `ToolList` and `ToolPage` of `@basis-app/workbench` read the same description, so the Workbench shows exactly what the REST API offers: grouped by package, with search, the level of each tool, its address, its input as a form, "Call" with the real REST API and the person's own session, the preview and "Confirm and carry out", the full answer, and the same call for a terminal.

## Consequences

- One source: a package's tool appears in MCP, the REST API, its description and the Workbench at once, with the same rights.
- Tool descriptions are written once, in English; titles come in both languages.
- Not done yet: answers of tools have no output schema (`data` is a free object), and an API key is not a column of read rules.

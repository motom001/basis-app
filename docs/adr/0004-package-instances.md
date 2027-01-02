# ADR 0004: One package, several connections

**English** · [Deutsch](0004-package-instances.de.md)

A package is installed once and connects to as many devices or services as a person has. Each has a name, settings and rights of its own. On screens such an instance is called a **connection**, in code `instance`.

![An AI assistant calls wallbox.status with instance garage; the package reaches the wallbox in the garage with its own address and secret](pictures/0004.en.svg)

![The connections of a wallbox package in the Workbench](../screenshots/workbench/instances-en.png)

## Aim

- **Two wallboxes, three printers, a TV in every room:** install once, connect often.
- **Say which one is meant.** An AI assistant can speak of "the wallbox in the garage", and a right can hold for this one alone.
- **Keep apart what belongs apart.** The password of one device never reaches another.

## Decisions

### 1. The package says whether it can do more than one

`code.instances` in the manifest is `one`, `many` or `user`. A connection has a free name ("Garage") and a short name (`garage`) that never changes. At most 50 per package.

**Why:** some things exist only once, such as the Docker of a machine. The fixed short name keeps rights and log right when somebody renames the connection.

### 2. Settings belong to the connection

Address, credentials and confirmed certificates are kept per connection, secrets sealed. A call reaches only the addresses of its own connection.

**Why:** numbered fields such as `address_2` end at some number and mix devices in one form. Apart, a mistake at one device stays with that device.

### 3. The package learns with every call which connection is meant

The call carries the connection's settings, its short name and its name.

**Why:** a package needs no list of devices of its own, and one that knows nothing of connections works unchanged.

### 4. One tool, with a parameter for the connection

An AI assistant sees `wallbox.status` once, with the input `instance`, whose choices are the connections it may use. With only one it may leave the input out.

**Why:** one tool per device would mean a hundred entries for twenty tools and five devices. That fills the assistant's memory, and every new device would change the list for everybody.

### 5. In rights and log the connection is part of the path

`wallbox.@garage.status` is a tool of one connection, `wallbox.@garage` the whole connection, `wallbox` all of them. A connection somebody may not use does not appear among the choices.

**Why:** the table of rights ([ADR 0006](0006-one-table-of-rights.md)) then needs nothing extra: what is set on a row holds for everything below it.

### 6. All connections in one place

The area **Connections** of the Workbench lists them over all packages: first what needs something, with the reason, then what works, then what is disabled.

- **A mark says how it is:** works, to do, failed, disabled. It comes from the settings and the last call.
- **Test connection** calls a tool that only reads.
- **Test** calls any tool of the connection on its page and shows what comes back; a change shows its preview first.
- **The switch "Active"** puts a connection aside: nothing reaches the device, but settings, rights and history stay.
- **Nothing stands there that nobody made.** A package that needs settings has no connection until a person adds one, and the last can be removed. A package that works without settings has its one connection from the start.

**Why:** whoever looks for a fault asks "what does not work?", not "which package was that?". A connection nobody made, with the mark "works", would be a lie.

### 7. What was found is a suggestion

When the app finds a device in the network, it offers to add it, with the form filled in. Nothing is saved until a person does it.

**Why:** a device in the network can be a guest's. Who is connected is a person's decision.

### 8. Each part does its share

`@basis-app/packages` keeps the connections and hands them to the call, `@basis-app/server` checks the path, `@basis-app/workbench` shows them. None of them knows what a wallbox is.

**Why:** the same serves several mailboxes in Ablago and several devices in CustosHome.

### 9. Connections that belong to a person

With `code.instances: "user"` each person connects their own service, for example a calendar.

- **Only that person** sees and changes it. The admin sees who is connected and since when, but no address. In rights and log stands a hash instead of the name.
- **The address has to be public** and use HTTPS. The app checks this at every connection, not only when saving. Redirects are allowed only within the same domain. The admin can allow single hosts in the home network.
- **Calls are bundled:** two minutes after the last change at the earliest, at most every ten minutes.
- AI assistants do not get the tools of such packages.

**Why:** otherwise anybody with an account could look around the home network through the app. The check at every connection helps against a name that points to another address later. Bundling protects the service from many calls in a row.

## What follows

- Packages need no change; to gain from it, one says `many` and drops numbered fields.
- The list of tools stays short, however many devices there are.
- Settings that hold for all connections of a package do not exist. Whoever needs the same interval everywhere enters it at each one.

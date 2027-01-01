/** The start of the container: finds the user for the data folder, drops root for good, then starts the app. */
import { startContainer, takeHomeAssistantOptions } from "@basis-app/server";
import { APP } from "../shared/app.ts";

// In Home Assistant the settings come from its form. Before settings.ts is loaded, which reads them.
takeHomeAssistantOptions({ prefix: APP.prefix });
const { dataDir, port } = await import("./settings.ts");

// The first process of a container ends on a signal only when it listens for it.
for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => process.exit(0));

// Only the app's own user reads what it writes.
process.umask(0o077);

// While the folder cannot be written, a page at the app's address says what to do.
await startContainer({ app: APP.name, dir: dataDir, port });
await import("./main.ts");

/** The start of the container: finds the user for the data folder, drops root for good, then starts the app. */
import { startContainer } from "@basis-app/server";
import { APP } from "../shared/app.ts";
import { dataDir, port } from "./settings.ts";

// The first process of a container ends on a signal only when it listens for it.
for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => process.exit(0));

// Only the app's own user reads what it writes.
process.umask(0o077);

// While the folder cannot be written, a page at the app's address says what to do.
await startContainer({ app: APP.name, dir: dataDir, port });
await import("./main.ts");

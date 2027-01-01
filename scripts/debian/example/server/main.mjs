/** Does what the trial asks of every app: keeps something in the data folder and answers `/api/status`. */
import { existsSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

const key = join(process.env.DEBIAN_EXAMPLE_DATA_DIR, "server.key");
if (!existsSync(key)) writeFileSync(key, `made ${new Date().toISOString()}\n`);
const version = process.env.DEBIAN_EXAMPLE_VERSION;

process.on("SIGTERM", () => process.exit(0));
createServer((_, response) => {
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify({ state: "running", version }));
}).listen(Number(process.env.DEBIAN_EXAMPLE_PORT));

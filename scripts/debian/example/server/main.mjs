/** Does what the trial asks of every app: keeps something in the data folder and answers `/api/status`. */
import { writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

const key = join(process.env.DEBIAN_EXAMPLE_DATA_DIR, "server.key");
try {
  writeFileSync(key, `made ${new Date().toISOString()}\n`, { flag: "wx" });
} catch (error) {
  if (error.code !== "EEXIST") throw error; // kept from an earlier start
}
const version = process.env.DEBIAN_EXAMPLE_VERSION;

process.on("SIGTERM", () => process.exit(0));
createServer((_, response) => {
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify({ state: "running", version }));
}).listen(Number(process.env.DEBIAN_EXAMPLE_PORT));

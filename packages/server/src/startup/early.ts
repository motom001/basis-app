import { type IncomingMessage, type Server, type ServerResponse, createServer } from "node:http";
import { type NodeOptions, nodeListener } from "../http/node.js";
import type { Startup } from "./startup.js";

export type NodeRequestListener = (req: IncomingMessage, res: ServerResponse) => void;

export interface EarlyServer {
  /** The Node server; the same one goes on serving the app after `serve`. */
  readonly server: Server;
  /** The port it listens on (useful with port 0 in tests). */
  readonly port: number;
  /**
   * The app is ready: from now on the same server and port answer with the app's listener (for
   * example `nodeListener(handler)`). No gap, no second port. Marks the start as ready.
   */
  serve(listener: NodeRequestListener): void;
  /**
   * For apps with their own server (Fastify …): frees the port. Idle keep-alive connections end
   * at once, running requests get their answer first (at most `graceMs`).
   */
  close(graceMs?: number): Promise<void>;
}

export interface ListenEarlyOptions extends Pick<NodeOptions, "trust" | "gateways" | "onError"> {
  port: number;
  host?: string;
}

/**
 * Opens the port the moment the container starts (#155) and shows the start page until the app
 * is ready. Call it first, before the database, migrations and everything slow:
 *
 *     const startup = new Startup({ appName: "Ablago", version });
 *     const early = await listenEarly(startup, { port: 3000 });
 *     startup.step("migrations", { done: 0, total: 12 });
 *     …
 *     early.serve(nodeListener(appHandler));
 *
 * When the start fails, call `startup.fail(error)` and keep the process running for a while, so
 * the page can tell why; then exit with code 1 and let the container restart.
 */
export async function listenEarly(
  startup: Startup,
  options: ListenEarlyOptions,
): Promise<EarlyServer> {
  let current: NodeRequestListener = nodeListener((req) => startup.handle(req), options);
  let closing = false;
  const server = createServer((req, res) => {
    if (closing) res.setHeader("connection", "close");
    current(req, res);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, options.host, () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : options.port;
  return {
    server,
    port,
    serve(listener) {
      current = listener;
      startup.ready();
    },
    async close(graceMs = 3000) {
      closing = true;
      const timer = setTimeout(() => server.closeAllConnections(), graceMs);
      timer.unref();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeIdleConnections();
      });
      clearTimeout(timer);
    },
  };
}

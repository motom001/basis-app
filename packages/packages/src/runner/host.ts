/**
 * The host of one package call: answers the module's requests with exactly what the package was granted. API
 * calls go through its service account, network only to granted addresses, files only those the event hands over,
 * and a small key-value store per package.
 * From Ablago (motom001/dms), paths server/src/laeufer/prozess.ts (antworte) and verwaltung-aufrufe.ts.
 */
import type { Actor, ApiRequest, Logger, ServiceAccounts, Store } from "../ports.js";
import { packageNetwork, type NetworkGrant, type NetLogEntry } from "./network.js";
import type { RunnerHost } from "./run.js";
import type { HostAnswer, HostRequest } from "./worker.js";

/** Store key of a package's key-value data. */
export const dataKey = (packageId: string) => `packages.data.${packageId}`;
export const DATA_KEY_MAX = 200;
export const DATA_VALUE_MAX = 1048576;
export const DATA_KEYS_MAX = 1000;

const enc = new TextEncoder();
const answer = (status: number, text: string): HostAnswer => ({ status, body: enc.encode(text) });

export interface HostOptions {
  pkg: { id: string; name: string };
  /** The package's service account (ServiceAccounts.ensure at install). */
  account: Actor;
  accounts: ServiceAccounts;
  store: Store;
  logger: Logger;
  network: NetworkGrant;
  /** Files the event hands over: name → bytes. */
  files?: ReadonlyMap<string, Uint8Array>;
  /** Time of the whole call (ms). */
  callMs: number;
  /**
   * A test on a sample file (#178): the API answers only GET, and writes to the package's store stay in this
   * call and are thrown away afterwards.
   */
  readOnly?: boolean;
  /** For tests. */
  fetch?: typeof globalThis.fetch;
  webSocket?: typeof globalThis.WebSocket;
  resolve?: Parameters<typeof packageNetwork>[0]["resolve"];
  /** Take the requests raw (#411), masking these secrets. */
  raw?: Parameters<typeof packageNetwork>[0]["raw"];
}

function parseApi(json: string, binary?: Uint8Array): ApiRequest | null {
  let x: unknown;
  try {
    x = JSON.parse(json);
  } catch {
    return null;
  }
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const method = typeof o.method === "string" ? o.method.toUpperCase() : "GET";
  const path = typeof o.path === "string" ? o.path : "";
  if (!/^[A-Z]{1,10}$/.test(method) || !path.startsWith("/") || path.startsWith("//")) return null;
  return {
    method,
    path,
    ...(o.body !== undefined ? { body: o.body } : {}),
    ...(binary ? { binary } : {}),
  };
}

/** Builds the host for one call. `close()` ends open network streams; `netLog()` lists the network calls. */
export async function packageHost(
  o: HostOptions,
): Promise<RunnerHost & { close(): void; netLog(): NetLogEntry[] }> {
  const paused = await o.accounts.paused(o.pkg.id);
  const net = packageNetwork({
    grant: o.network,
    paused,
    callMs: o.callMs,
    ...(o.fetch ? { fetch: o.fetch } : {}),
    ...(o.webSocket ? { webSocket: o.webSocket } : {}),
    ...(o.resolve ? { resolve: o.resolve } : {}),
    ...(o.raw ? { raw: o.raw } : {}),
  });

  let overlay: Record<string, string> | null = null;
  const readData = async () =>
    overlay ?? (await o.store.get<Record<string, string>>(dataKey(o.pkg.id))) ?? {};

  const host = async (q: HostRequest): Promise<HostAnswer> => {
    switch (q.kind) {
      case "api": {
        if (paused) return answer(423, "the service account of this package is paused");
        const r = parseApi(q.json, q.body);
        if (!r) return answer(400, "request is not valid");
        if (o.readOnly && r.method !== "GET") return answer(403, "a test changes nothing");
        return o.accounts.call(o.account, r);
      }
      case "net":
        return net.net(q.json, q.body, q.stream === true);
      case "net_next":
        return net.next();
      case "net_header":
        return net.header(q.name);
      case "net_ws":
        return net.ws(q.json, q.body);
      case "net_tls":
        return net.tls(q.json, q.body);
      case "net_open":
        return net.open(q.json);
      case "net_send":
        return net.send(q.body);
      case "net_receive":
        return net.receive(q.ms);
      case "file": {
        const f = o.files?.get(q.name);
        return f ? { status: 200, body: f } : answer(404, "no such file in this event");
      }
      case "store_read": {
        const v = (await readData())[q.key];
        return v === undefined ? answer(404, "") : { status: 200, body: Buffer.from(v, "base64") };
      }
      case "store_write": {
        if (!q.key || q.key.length > DATA_KEY_MAX) return answer(400, "key not valid");
        if (q.value.length > DATA_VALUE_MAX) return answer(413, "value too large");
        const data = await readData();
        if (!(q.key in data) && Object.keys(data).length >= DATA_KEYS_MAX)
          return answer(507, "too many keys");
        const next = { ...data, [q.key]: Buffer.from(q.value).toString("base64") };
        if (o.readOnly) overlay = next;
        else await o.store.set(dataKey(o.pkg.id), next);
        return answer(200, "");
      }
    }
  };
  return Object.assign(host, {
    close: () => {
      net.close();
      const list = net.log.list();
      if (list.length)
        o.logger.info(
          "Network calls of a package",
          {
            package: o.pkg.id,
            by: o.account.name ?? o.account.id,
            calls: list,
          },
          "workbench.log.line.package-network",
        );
    },
    netLog: () => net.log.list(),
  });
}

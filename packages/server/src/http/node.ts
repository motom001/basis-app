import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { fromThisSite } from "./from-site.js";
import type { Gateways } from "./address.js";
import { type ProxyTrust, clientAddress, ownGateways, requestOrigin } from "./address.js";

/** What the package's handlers need to know about a request beyond the Web `Request`. */
export interface RequestInfo {
  /** The client's address after the proxy rules (`address.ts`). */
  address: string;
  /** `https://host` as the client used it. */
  origin: string;
  https: boolean;
}

/** A handler of the package: a Web `Request` in, a `Response` out, or null for "not mine". */
export type Handler = (req: Request, info: RequestInfo) => Promise<Response | null>;

export interface NodeOptions {
  /** From `parseTrust(process.env.TRUST_PROXY)`. Default: nobody. */
  trust?: ProxyTrust;
  gateways?: Gateways;
  /** Answer for paths no handler took. Default 404 text. */
  fallback?: (req: Request, info: RequestInfo) => Response | Promise<Response>;
  /** Called with errors a handler threw; the client gets a plain 500. */
  onError?: (error: unknown) => void;
}

/** Tries the handlers in order; the first answer that is not null wins. */
export function chain(...handlers: Handler[]): Handler {
  return async (req, info) => {
    for (const handler of handlers) {
      const res = await handler(req, info);
      if (res) return res;
    }
    return null;
  };
}

/**
 * The address of a request: always the app's own `origin`, with the path as it was sent. A path such as
 * `//name/page` stays a path; `new URL(path, origin)` would read a host in it.
 */
function addressOf(sent: string, origin: string): URL {
  if (sent.startsWith("/")) return new URL(origin + sent);
  // A client that takes the app for a proxy sends a whole address; its path counts.
  const whole = URL.canParse(sent) ? new URL(sent) : null;
  return new URL(origin + (whole?.pathname.startsWith("/") ? whole.pathname + whole.search : "/"));
}

/** The Web `Request` and its info for a Node request. */
export function fromNode(
  req: IncomingMessage,
  options: Pick<NodeOptions, "trust" | "gateways"> = {},
): { request: Request; info: RequestInfo } {
  const trust = options.trust ?? false;
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) headers.append(name, v);
  }
  const remote = req.socket.remoteAddress;
  const secure = (req.socket as { encrypted?: boolean }).encrypted === true;
  const { https, origin } = requestOrigin(
    { secure, host: req.headers.host ?? null, remote },
    headers,
    trust,
    options.gateways ?? ownGateways,
  );
  const method = req.method ?? "GET";
  const hasBody = method !== "GET" && method !== "HEAD";
  const init: RequestInit & { duplex?: "half" } = { method, headers };
  if (hasBody) {
    init.body = Readable.toWeb(req) as ReadableStream<Uint8Array>;
    init.duplex = "half";
  }
  const request = new Request(addressOf(req.url ?? "/", origin), init);
  const address = clientAddress(remote, headers.get("x-forwarded-for"), trust);
  return { request, info: { address, origin, https } };
}

/** Writes a Web `Response` to a Node response. */
export async function toNode(response: Response, res: ServerResponse): Promise<void> {
  const headers: Record<string, string | string[]> = {};
  response.headers.forEach((value, name) => {
    if (name === "set-cookie") return;
    headers[name] = value;
  });
  const cookies = response.headers.getSetCookie();
  if (cookies.length) headers["set-cookie"] = cookies;
  res.writeHead(response.status, headers);
  if (!response.body) {
    res.end();
    return;
  }
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    // Leaving the loop also ends the source, so nobody reads on for a client that is gone.
    if (res.destroyed) return;
    // A slow client: read on only when it took what was sent, or a large body would lie in memory as a whole.
    if (!res.write(chunk))
      await new Promise<void>((done) => {
        const go = () => {
          res.off("drain", go);
          res.off("close", go);
          done();
        };
        res.on("drain", go);
        res.on("close", go);
      });
  }
  res.end();
}

/**
 * A listener for `http.createServer` that runs a handler. A page of another site that sends a change with
 * the person's cookie gets a 403 (`fromThisSite`).
 */
export function nodeListener(
  handler: Handler,
  options: NodeOptions = {},
): (req: IncomingMessage, res: ServerResponse) => void {
  return (req, res) => {
    void (async () => {
      try {
        const { request, info } = fromNode(req, options);
        if (!fromThisSite(request, info)) {
          const body = { error: "This request came from another site.", code: "other-site" };
          return void (await toNode(Response.json(body, { status: 403 }), res));
        }
        const answer =
          (await handler(request, info)) ??
          (options.fallback
            ? await options.fallback(request, info)
            : new Response("Not found", { status: 404 }));
        await toNode(answer, res);
      } catch (error) {
        options.onError?.(error);
        // Half of a body is out already: break off, so that the client does not take it for the whole.
        if (res.headersSent) return void res.destroy();
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Internal error");
      }
    })();
  };
}

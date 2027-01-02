import { type IncomingMessage, type Server, type ServerResponse, createServer } from "node:http";
import { type AddressInfo, connect } from "node:net";
import {
  Gateways,
  clientAddress,
  gatewaysIpv4,
  gatewaysIpv6,
  isPrivate,
  parseTrust,
  requestOrigin,
} from "./address.js";
import { chain, nodeListener } from "./node.js";

const none = new Gateways(() => []);
const docker = new Gateways(() => ["172.17.0.1"]);

describe("proxy trust (from Ablago)", () => {
  it("reads TRUST_PROXY values, and refuses bad ones strictly", () => {
    expect(parseTrust("false").trust).toBe(false);
    expect(parseTrust("off").trust).toBe(false);
    expect(parseTrust("true").trust).toBe(true);
    expect(parseTrust("172.18.0.0/16, uniquelocal").trust).toEqual([
      "172.18.0.0/16",
      "uniquelocal",
    ]);
    const bad = parseTrust("172.18.0.0/99");
    expect(bad.trust).toBe(false);
    expect(bad.error).toContain("172.18.0.0/99");
    expect(typeof parseTrust(undefined).trust).toBe("function");
  });

  it("knows private addresses", () => {
    expect(isPrivate("192.168.1.5")).toBe(true);
    expect(isPrivate("::ffff:10.0.0.1")).toBe(true);
    expect(isPrivate("fe80::1%eth0")).toBe(true);
    expect(isPrivate("203.0.113.9")).toBe(false);
  });

  it("walks X-Forwarded-For from the right while hops are trusted", () => {
    const list = parseTrust("10.0.0.0/8").trust;
    expect(clientAddress("10.0.0.2", "198.51.100.7, 10.0.0.3", list)).toBe("198.51.100.7");
    expect(clientAddress("203.0.113.9", "198.51.100.7", list)).toBe("203.0.113.9");
    expect(clientAddress("10.0.0.2", "198.51.100.7", false)).toBe("10.0.0.2");
    expect(clientAddress("::ffff:10.0.0.2", "junk, 198.51.100.7", list)).toBe("198.51.100.7");
  });

  it("with auto, never trusts the gateway of its own network", () => {
    const auto = parseTrust("auto", docker).trust;
    expect(clientAddress("172.17.0.1", "198.51.100.7", auto)).toBe("172.17.0.1");
    expect(clientAddress("172.18.0.5", "198.51.100.7", auto)).toBe("198.51.100.7");
    expect(clientAddress("172.17.0.1", "198.51.100.7", parseTrust("172.17.0.1").trust)).toBe(
      "198.51.100.7",
    );
  });

  it("takes scheme and host from a trusted proxy, and from a gateway with auto", () => {
    const h = new Headers({ "x-forwarded-proto": "https", "x-forwarded-host": "demo.example" });
    const auto = parseTrust("auto", docker).trust;
    expect(
      requestOrigin({ secure: false, host: "app:3000", remote: "172.17.0.1" }, h, auto, docker),
    ).toEqual({ https: true, origin: "https://demo.example" });
    expect(
      requestOrigin({ secure: false, host: "app:3000", remote: "203.0.113.9" }, h, auto, docker),
    ).toEqual({ https: false, origin: "http://app:3000" });
    expect(
      requestOrigin({ secure: false, host: "evil host", remote: "203.0.113.9" }, h, false, none)
        .origin,
    ).toBe("http://localhost");
  });

  it("reads gateways from the routing tables", () => {
    const v4 = [
      "Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask",
      "eth0\t00000000\t010011AC\t0003\t0\t0\t0\t00000000",
      "eth0\t000011AC\t00000000\t0001\t0\t0\t0\t0000FFFF",
    ].join("\n");
    expect(gatewaysIpv4(v4)).toEqual(["172.17.0.1"]);
    const v6 =
      "00000000000000000000000000000000 00 00000000000000000000000000000000 00 20010db8000000000000000000000001 00000400 00000001 00000000 00000003 eth0";
    expect(gatewaysIpv6(v6)).toEqual(["2001:0db8:0000:0000:0000:0000:0000:0001"]);
  });
});

describe("node adapter", () => {
  let server: Server;
  let base: string;
  afterEach(() => new Promise<void>((done) => server.close(() => done())));

  const start = async (listener: (req: IncomingMessage, res: ServerResponse) => void) => {
    server = createServer(listener);
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  };

  it("runs the first handler that answers, with body, cookies and client address", async () => {
    await start(
      nodeListener(
        chain(
          async (req) => (new URL(req.url).pathname === "/skip" ? new Response("skipped") : null),
          async (req, info) => {
            const headers = new Headers({ "content-type": "application/json" });
            headers.append("set-cookie", "a=1");
            headers.append("set-cookie", "b=2");
            return new Response(
              JSON.stringify({
                body: await req.text(),
                address: info.address,
                origin: info.origin,
              }),
              { status: 201, headers },
            );
          },
        ),
        { trust: parseTrust("loopback").trust },
      ),
    );
    const res = await fetch(`${base}/echo`, {
      method: "POST",
      body: "hello",
      headers: { "x-forwarded-for": "198.51.100.7", "x-forwarded-proto": "https" },
    });
    expect(res.status).toBe(201);
    expect(res.headers.getSetCookie()).toEqual(["a=1", "b=2"]);
    const data = (await res.json()) as { body: string; address: string; origin: string };
    expect(data.body).toBe("hello");
    expect(data.address).toBe("198.51.100.7");
    expect(data.origin).toMatch(/^https:\/\/127\.0\.0\.1:\d+$/u);
  });

  it("gives every handler the same address: the app's own, with the path resolved once", async () => {
    await start(
      nodeListener(async (req, info) => Response.json([req.url, info.origin]), { trust: false }),
    );
    // A browser and `fetch` resolve a path before they send it, so the line is written by hand.
    const ask = (path: string) =>
      new Promise<string[]>((done, fail) => {
        const { port } = server.address() as AddressInfo;
        const client = connect(port, "127.0.0.1", () =>
          client.write(`GET ${path} HTTP/1.0\r\nHost: app.example\r\n\r\n`),
        );
        let text = "";
        client.on("data", (part) => (text += String(part)));
        client.on("error", fail);
        client.on("end", () => done(JSON.parse(text.split("\r\n\r\n")[1]!) as string[]));
      });
    const own = "http://app.example";
    for (const [sent, seen] of [
      ["/api/notes?a=1", "/api/notes?a=1"],
      ["/x/../api/notes", "/api/notes"],
      ["/x/%2e%2e/api/notes", "/api/notes"],
      ["/x/..%2fapi/notes", "/x/..%2fapi/notes"],
      ["//other.example/api/notes", "//other.example/api/notes"],
      ["/\\other.example/api/notes", "//other.example/api/notes"],
      ["http://other.example/api/notes?a=1", "/api/notes?a=1"],
      ["//", "//"],
      ["*", "/"],
    ] as const)
      expect(await ask(sent)).toEqual([own + seen, own]);
  });

  it("answers 404 for unknown paths and 500 without details when a handler throws", async () => {
    const seen: unknown[] = [];
    await start(
      nodeListener(
        async (req) => {
          if (new URL(req.url).pathname === "/boom") throw new Error("secret detail");
          return null;
        },
        { onError: (e) => seen.push(e) },
      ),
    );
    expect((await fetch(`${base}/nothing`)).status).toBe(404);
    const boom = await fetch(`${base}/boom`);
    expect(boom.status).toBe(500);
    expect(await boom.text()).not.toContain("secret");
    expect(seen).toHaveLength(1);
  });

  it("reads a large body only as fast as the client takes it, and stops when the client leaves", async () => {
    let made = 0;
    let ended = false;
    await start(
      nodeListener(
        async () =>
          new Response(
            new ReadableStream<Uint8Array>({
              pull(controller) {
                made++;
                controller.enqueue(new Uint8Array(1024 * 1024));
              },
              cancel() {
                ended = true;
              },
            }),
          ),
      ),
    );
    const { port } = server.address() as AddressInfo;
    const client = connect(port, "127.0.0.1", () =>
      client.write("GET / HTTP/1.1\r\nHost: x\r\n\r\n"),
    );
    client.on("error", () => undefined);
    client.once("data", () => client.pause());
    let before = -1;
    await expect
      .poll(
        () => {
          const quiet = made > 0 && made === before;
          before = made;
          return quiet;
        },
        { interval: 100 },
      )
      .toBe(true);
    // What the sockets of the system take, not the endless body.
    expect(made).toBeLessThan(50);
    client.destroy();
    await expect.poll(() => ended).toBe(true);
  });

  it("breaks off when a body fails halfway, so that it does not look whole", async () => {
    let sent = false;
    await start(
      nodeListener(
        async () =>
          new Response(
            new ReadableStream<Uint8Array>({
              pull(controller) {
                if (sent) return controller.error(new Error("gone"));
                sent = true;
                controller.enqueue(new Uint8Array([1]));
              },
            }),
          ),
      ),
    );
    await expect(fetch(base).then((r) => r.arrayBuffer())).rejects.toThrow();
  });
});

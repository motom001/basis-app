import { type AddressInfo, type Server, type Socket, createServer } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { packageNetwork } from "./network.js";

/** The connection of a call (`net_open`, `net_send`, `net_receive`): a made-up service that answers in turns. */
const text = (b: Uint8Array) => Buffer.from(b).toString();
const bytes = (s: string) => new TextEncoder().encode(s);

describe("connection of a call", () => {
  let server: Server;
  let origin: string;
  let url: string;
  const sockets = new Set<Socket>();
  const heard: string[] = [];

  beforeAll(async () => {
    server = createServer((socket) => {
      sockets.add(socket);
      socket.on("error", () => {});
      socket.on("close", () => sockets.delete(socket));
      socket.on("data", (d: Buffer) => {
        const t = d.toString();
        heard.push(t);
        if (t === "bye") return socket.end("last words");
        if (t === "big") return socket.write(Buffer.alloc(11 * 1048576));
        if (t === "quiet") return;
        socket.write(`echo ${t}`);
      });
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const { port } = server.address() as AddressInfo;
    origin = `http://127.0.0.1:${port}`;
    url = `tcp://127.0.0.1:${port}`;
  });
  afterAll(async () => {
    for (const s of sockets) s.destroy();
    await new Promise<void>((done) => server.close(() => done()));
  });

  const net = (confirmed = [origin], manifest: string[] = []) =>
    packageNetwork({ grant: { manifest, confirmed }, callMs: 10_000 });
  const ask = (x: object) => JSON.stringify(x);

  it("sends and receives in turns over one connection", async () => {
    const n = net();
    expect((await n.open(ask({ url }))).status).toBe(200);
    for (const word of ["one", "two"]) {
      expect((await n.send(bytes(word))).status).toBe(200);
      const r = await n.receive(2000);
      expect([r.status, text(r.body)]).toEqual([200, `echo ${word}`]);
    }
    expect(n.log.list()).toMatchObject([
      { method: "TCP", host: origin.slice(7), status: 200, count: 1, sent: 6, received: 16 },
    ]);
    n.close();
  });

  it("answers 0 when nothing came in time, and goes on", async () => {
    const n = net();
    await n.open(ask({ url }));
    await n.send(bytes("quiet"));
    expect((await n.receive(30)).status).toBe(0);
    expect((await n.receive(0)).status).toBe(0);
    await n.send(bytes("x"));
    expect(text((await n.receive(2000)).body)).toBe("echo x");
    n.close();
  });

  it("gives what is left when the service closes, then says that it is over", async () => {
    const n = net();
    await n.open(ask({ url }));
    await n.send(bytes("bye"));
    expect(text((await n.receive(2000)).body)).toBe("last words");
    expect((await n.receive(2000)).status).toBe(-4);
    expect((await n.send(bytes("x"))).status).toBe(-4);
    expect((await n.open(ask({ url }))).status).toBe(200);
    n.close();
  });

  it("still sends what is on its way when the call ends, and closes", async () => {
    const n = net();
    await n.open(ask({ url }));
    heard.length = 0;
    await n.send(bytes("good night"));
    n.close();
    await expect.poll(() => heard).toEqual(["good night"]);
    await expect.poll(() => sockets.size).toBe(0);
    expect((await n.receive(0)).status).toBe(-1);
  });

  it("holds one connection at a time", async () => {
    const n = net();
    await n.open(ask({ url }));
    await n.open(ask({ url }));
    await expect.poll(() => sockets.size).toBe(1);
    n.close();
  });

  it("reaches only confirmed addresses", async () => {
    const other = net(["http://192.0.2.9:1883"]);
    expect((await other.open(ask({ url }))).status).toBe(-2);
    expect(other.log.list()).toMatchObject([{ method: "TCP", refused: true }]);
    // The manifest names https addresses only, so plain TCP never goes there.
    const manifest = net([], [origin.replace("http", "https")]);
    expect((await manifest.open(ask({ url }))).status).toBe(-2);
    const n = net();
    for (const bad of ["tcp://127.0.0.1", `${url}/path`, origin, "tcp://u:p@127.0.0.1:1", ""])
      expect((await n.open(ask({ url: bad }))).status).toBe(-2);
    expect((await n.open("{")).status).toBe(-1);
    expect((await n.open("null")).status).toBe(-1);
    expect((await n.send(bytes("x"))).status).toBe(-1);
  });

  it("says when nobody answers at the address", async () => {
    const n = net(["http://127.0.0.1:1"]);
    const r = await n.open(ask({ url: "tcp://127.0.0.1:1" }));
    expect(r.status).toBe(-4);
    expect(text(r.body)).toContain("ECONNREFUSED");
  });

  it("refuses more than 10 MB", async () => {
    const n = net();
    await n.open(ask({ url }));
    await n.send(bytes("big"));
    let r = await n.receive(2000);
    while (r.status === 200) r = await n.receive(2000);
    expect(r.status).toBe(-3);
  });
});

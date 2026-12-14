import { createHash } from "node:crypto";
import { type IncomingMessage, type Server, createServer } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { packageNetwork } from "./network.js";

/**
 * WebSocket snapshots of packages (`net_ws`): a made-up home service in the test speaks just enough WebSocket
 * (RFC 6455) by hand: handshake, text frames, close frames.
 */
const dec = (b: Uint8Array) => new TextDecoder().decode(b);

const frame = (opcode: number, payload: Buffer) => {
  const head =
    payload.length < 126
      ? Buffer.from([0x80 | opcode, payload.length])
      : Buffer.from([0x80 | opcode, 126, payload.length >> 8, payload.length & 0xff]);
  return Buffer.concat([head, payload]);
};
const textFrame = (s: string) => frame(1, Buffer.from(s));
const closeFrame = (code: number, reason: string) => {
  const b = Buffer.alloc(2);
  b.writeUInt16BE(code);
  return frame(8, Buffer.concat([b, Buffer.from(reason)]));
};

/** The first text frame the client sent (clients mask their frames). */
function readText(data: Buffer): string | null {
  if ((data[0]! & 0x0f) !== 1) return null;
  let len = data[1]! & 0x7f;
  let at = 2;
  if (len === 126) {
    len = data.readUInt16BE(2);
    at = 4;
  }
  const mask = data.subarray(at, at + 4);
  const payload = Buffer.from(data.subarray(at + 4, at + 4 + len));
  for (let i = 0; i < payload.length; i++) payload[i]! ^= mask[i % 4]!;
  return payload.toString();
}

/** Every text frame in a chunk the client sent; frames may arrive together. */
function readTexts(data: Buffer): string[] {
  const out: string[] = [];
  let at = 0;
  while (at + 2 <= data.length) {
    const opcode = data[at]! & 0x0f;
    let len = data[at + 1]! & 0x7f;
    let head = at + 2;
    if (len === 126) {
      len = data.readUInt16BE(at + 2);
      head = at + 4;
    }
    const mask = data.subarray(head, head + 4);
    const payload = Buffer.from(data.subarray(head + 4, head + 4 + len));
    for (let i = 0; i < payload.length; i++) payload[i]! ^= mask[i % 4]!;
    if (opcode === 1) out.push(payload.toString());
    at = head + 4 + len;
  }
  return out;
}

describe("WebSocket snapshots", () => {
  let server: Server;
  let origin: string;
  const seen: Array<{ url: string; headers: IncomingMessage["headers"] }> = [];
  const sockets = new Set<Socket>();

  beforeAll(async () => {
    server = createServer((_req, res) => res.writeHead(426).end());
    server.on("upgrade", (req: IncomingMessage, socket: Socket) => {
      sockets.add(socket);
      socket.on("error", () => {});
      socket.on("close", () => sockets.delete(socket));
      seen.push({ url: req.url ?? "", headers: req.headers });
      if (req.url === "/refuse") {
        socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
        return;
      }
      const accept = createHash("sha1")
        .update(`${req.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
        .digest("base64");
      socket.write(
        `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
      );
      const path = new URL(req.url ?? "/", "http://x").pathname;
      if (path === "/api") {
        // Like Zigbee2MQTT: everything it knows at once, then quiet.
        socket.write(textFrame('{"topic":"bridge/state","payload":{"state":"online"}}'));
        socket.write(textFrame('{"topic":"bridge/devices","payload":[]}'));
        socket.write(frame(2, Buffer.from([1, 2, 3])));
        setTimeout(() => socket.write(textFrame('{"topic":"lamp","payload":{"state":"ON"}}')), 30);
      } else if (path === "/echo") {
        socket.on("data", (d: Buffer) => {
          const t = readText(d);
          if (t !== null) socket.write(textFrame(`echo ${t}`));
        });
      } else if (path === "/signin") {
        // Like Home Assistant: asks for a sign-in message first, then answers each request by its id.
        socket.write(textFrame('{"type":"auth_required"}'));
        let signedIn = false;
        socket.on("data", (d: Buffer) => {
          for (const t of readTexts(d)) {
            const m = JSON.parse(t) as { type: string; id?: number; access_token?: string };
            if (!signedIn) {
              signedIn = m.type === "auth" && m.access_token === "made-up";
              socket.write(textFrame(`{"type":"${signedIn ? "auth_ok" : "auth_invalid"}"}`));
            } else socket.write(textFrame(`{"id":${m.id},"type":"result","success":true}`));
          }
        });
      } else if (path === "/deny") {
        socket.write(closeFrame(4401, "Unauthorized"));
        // The client answers the close; then the service ends the connection.
        socket.on("data", () => socket.end());
      } else if (path === "/flood") {
        const t = setInterval(() => socket.write(textFrame("tick")), 20);
        socket.on("close", () => clearInterval(t));
      } else if (path === "/big") {
        socket.write(textFrame("x".repeat(60_000)));
      }
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    origin = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    for (const s of sockets) s.destroy();
    server.closeAllConnections();
    await new Promise<void>((done) => server.close(() => done()));
  });

  const network = (o: Partial<Parameters<typeof packageNetwork>[0]> = {}) =>
    packageNetwork({
      grant: { manifest: [], confirmed: [`http://${origin}/`] },
      callMs: 10_000,
      ...o,
    });
  const ws = (n: ReturnType<typeof network>, request: object, body?: string) =>
    n.ws(JSON.stringify(request), body === undefined ? undefined : new TextEncoder().encode(body));
  const snapshot = (b: Uint8Array) =>
    JSON.parse(dec(b)) as { messages: string[]; close: number | null; reason: string };

  it("collects what a confirmed service sends until it is quiet, and logs only the host", async () => {
    const n = network();
    const r = await ws(n, {
      url: `ws://${origin}/api?token=made-up-token`,
      headers: { Authorization: "Bearer made-up", Cookie: "c", "Sec-WebSocket-Protocol": "x" },
      quiet_ms: 200,
    });
    expect(r.status).toBe(101);
    expect(snapshot(r.body)).toEqual({
      messages: [
        '{"topic":"bridge/state","payload":{"state":"online"}}',
        '{"topic":"bridge/devices","payload":[]}',
        '{"topic":"lamp","payload":{"state":"ON"}}',
      ],
      close: null,
      reason: "",
    });
    const h = seen.at(-1)!.headers;
    expect(h.authorization).toBe("Bearer made-up");
    expect(h.cookie).toBeUndefined();
    expect(h["sec-websocket-protocol"]).toBeUndefined();
    expect(n.log.list()).toMatchObject([
      { method: "WS", host: origin, status: 101, count: 1, sent: 0 },
    ]);
    expect(n.log.list()[0]!.received).toBeGreaterThan(100);
    expect(JSON.stringify(n.log.list())).not.toContain("made-up-token");
  });

  it("sends further messages in order and ends once the replies it waits for have come", async () => {
    const n = network();
    const started = Date.now();
    const r = await ws(
      n,
      {
        url: `ws://${origin}/signin`,
        send: ['{"id":1,"type":"get_states"}', '{"id":2,"type":"get_config"}'],
        replies: 4,
        quiet_ms: 5000,
      },
      '{"type":"auth","access_token":"made-up"}',
    );
    expect(Date.now() - started).toBeLessThan(4000);
    expect(snapshot(r.body).messages).toEqual([
      '{"type":"auth_required"}',
      '{"type":"auth_ok"}',
      '{"id":1,"type":"result","success":true}',
      '{"id":2,"type":"result","success":true}',
    ]);
    expect(n.log.list()[0]!.sent).toBe(96);
    expect(JSON.stringify(n.log.list())).not.toContain("made-up");
    expect((await ws(n, { url: `ws://${origin}/signin`, send: "x" })).status).toBe(-1);
    expect((await ws(n, { url: `ws://${origin}/signin`, send: [1] })).status).toBe(-1);
  });

  it("sends the body once as a text message", async () => {
    const r = await ws(network(), { url: `ws://${origin}/echo`, quiet_ms: 200 }, '{"ask":1}');
    expect(snapshot(r.body).messages).toEqual(['echo {"ask":1}']);
  });

  it("hands over how the service closed", async () => {
    const r = await ws(network(), { url: `ws://${origin}/deny` });
    expect(r.status).toBe(101);
    expect(snapshot(r.body)).toEqual({ messages: [], close: 4401, reason: "Unauthorized" });
  });

  it("ends a service that never goes quiet at max_ms", async () => {
    const started = Date.now();
    const r = await ws(network(), { url: `ws://${origin}/flood`, quiet_ms: 1000, max_ms: 400 });
    expect(r.status).toBe(101);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(snapshot(r.body).messages.length).toBeGreaterThan(3);
  });

  it("refuses what is not granted, not ws, or not opened", async () => {
    const n = network();
    expect((await ws(n, { url: "ws://192.168.1.99/api" })).status).toBe(-2);
    expect((await ws(n, { url: `http://${origin}/api` })).status).toBe(-2);
    expect((await ws(network({ paused: true }), { url: `ws://${origin}/api` })).status).toBe(-2);
    expect((await n.ws("nonsense", undefined)).status).toBe(-1);
    const r = await ws(n, { url: `ws://${origin}/refuse` });
    expect(r.status).toBe(-4);
    expect(dec(r.body)).toContain("did not open");
    expect(n.log.list().filter((e) => e.refused)).toHaveLength(2);
  });

  it("refuses an answer that is too large", async () => {
    const { NET_MAX } = await import("./network.js");
    expect(NET_MAX).toBeGreaterThan(60_000);
    // The limit itself is the one of net; a small fake WebSocket shows it is applied.
    class Huge {
      binaryType = "";
      onopen: (() => void) | null = null;
      onmessage: ((e: { data: string }) => void) | null = null;
      onclose: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor() {
        setTimeout(() => {
          this.onopen?.();
          for (let i = 0; i < 12; i++) this.onmessage?.({ data: "y".repeat(1024 * 1024) });
        }, 5);
      }
      send() {}
      close() {}
    }
    const r = await ws(network({ webSocket: Huge as unknown as typeof WebSocket }), {
      url: `ws://${origin}/big`,
    });
    expect(r.status).toBe(-3);
  });
});

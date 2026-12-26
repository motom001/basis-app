import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type AddressInfo, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { authMethod, methodFrom, startupMessage } from "./auth-method.js";

// From Ablago (motom001/dms), path server/test/anmeldeverfahren.test.ts.

/** The message "Authentication" (R) with its number, as PostgreSQL sends it after the startup message. */
function answer(number: number, rest: Buffer = Buffer.alloc(0)): Buffer {
  const head = Buffer.alloc(9);
  head.write("R", 0);
  head.writeInt32BE(8 + rest.length, 1);
  head.writeInt32BE(number, 5);
  return Buffer.concat([head, rest]);
}

const servers: Server[] = [];
afterAll(() => {
  for (const server of servers) server.close();
});

/** Answers the startup message in two pieces, as a network may do. */
function standIn(reply: Buffer, path?: string): Promise<{ port: number; received: Buffer[] }> {
  const received: Buffer[] = [];
  const server = createServer((socket) => {
    socket.on("data", (data) => {
      received.push(Buffer.from(data));
      socket.write(reply.subarray(0, 3));
      setTimeout(() => socket.write(reply.subarray(3)), 5);
    });
    socket.on("error", () => {});
  });
  servers.push(server);
  return new Promise((resolve) => {
    if (path) server.listen(path, () => resolve({ port: 0, received }));
    else
      server.listen(0, "127.0.0.1", () =>
        resolve({ port: (server.address() as AddressInfo).port, received }),
      );
  });
}

const target = { host: "127.0.0.1", user: "pantry", database: "pantry" };

describe("how PostgreSQL wants an app to sign in", () => {
  it("tells MD5, SCRAM and no password apart, without sending a password", async () => {
    const md5 = await standIn(answer(5, Buffer.from([1, 2, 3, 4])));
    expect(await authMethod({ ...target, port: md5.port })).toBe("md5");
    const scram = await standIn(answer(10, Buffer.from("SCRAM-SHA-256\0\0")));
    expect(await authMethod({ ...target, port: scram.port })).toBe("scram");
    const none = await standIn(answer(0));
    expect(await authMethod({ ...target, port: none.port })).toBe("none");
    expect(Buffer.concat(md5.received)).toEqual(startupMessage("pantry", "pantry"));
  });

  it.skipIf(process.platform === "win32")("asks over a socket folder", async () => {
    const folder = mkdtempSync(join(tmpdir(), "basis-auth-"));
    try {
      await standIn(answer(0), join(folder, ".s.PGSQL.5432"));
      expect(await authMethod({ ...target, host: folder, port: 5432 })).toBe("none");
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it("gives null for an error, a refused connection or silence", async () => {
    const error = await standIn(Buffer.from("E\0\0\0\x08SFATAL\0"));
    expect(await authMethod({ ...target, port: error.port })).toBeNull();
    expect(await authMethod({ ...target, port: 1 })).toBeNull();
    const silent = createServer(() => {});
    servers.push(silent);
    await new Promise<void>((resolve) => silent.listen(0, "127.0.0.1", resolve));
    const { port } = silent.address() as AddressInfo;
    expect(await authMethod({ ...target, port }, 50)).toBeNull();
    expect(methodFrom(Buffer.alloc(0))).toBeUndefined();
    expect(methodFrom(answer(7))).toBe("other");
  });
});

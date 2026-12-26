import { connect, type Socket } from "node:net";
import { join } from "node:path";
import type { ConnectionSettings } from "./settings.js";

/**
 * From Ablago (motom001/dms), path server/src/datenbank/anmeldeverfahren.ts: how PostgreSQL wants an app to sign in.
 * MD5 is deprecated from PostgreSQL 18 on, so an app can point to it.
 *
 * PostgreSQL itself is asked, without a password: the app opens a connection, sends the startup message with user
 * and database, reads which method the server wants and hangs up. That is the method that really holds: with "md5"
 * in pg_hba.conf and a password stored with SCRAM, PostgreSQL asks for SCRAM.
 */

/** `scram` is SCRAM-SHA-256, `none` is trust or peer (for example over the socket), `other` GSS, SSPI and so on. */
export type AuthMethod = "md5" | "scram" | "none" | "plain" | "other";

/** Numbers of the message "Authentication" (R) in protocol 3.0. */
const METHODS: Readonly<Record<number, AuthMethod>> = {
  0: "none",
  3: "plain",
  5: "md5",
  10: "scram",
};

/** Startup message of protocol 3.0: length, version, pairs of name and value, an empty string at the end. */
export function startupMessage(user: string, database: string): Buffer {
  const pairs = Buffer.from(`user\0${user}\0database\0${database}\0\0`, "utf8");
  const head = Buffer.alloc(8);
  head.writeInt32BE(8 + pairs.length, 0);
  head.writeInt32BE(196608, 4);
  return Buffer.concat([head, pairs]);
}

/** Undefined while the answer is not complete, null for an error or something else. */
export function methodFrom(answer: Buffer): AuthMethod | null | undefined {
  if (answer.length < 1) return undefined;
  if (answer[0] !== 0x52) return null;
  if (answer.length < 9) return undefined;
  return METHODS[answer.readInt32BE(5)] ?? "other";
}

/** Null when PostgreSQL does not answer or turns the connection down. A host starting with "/" is a socket folder. */
export function authMethod(
  settings: Pick<ConnectionSettings, "host" | "port" | "user" | "database">,
  limitMs = 3000,
): Promise<AuthMethod | null> {
  return new Promise((resolve) => {
    const { host, port } = settings;
    const socket: Socket = host.startsWith("/")
      ? connect(join(host, `.s.PGSQL.${port}`))
      : connect(port, host);
    let received = Buffer.alloc(0);
    const timer = setTimeout(() => finish(null), limitMs);
    function finish(method: AuthMethod | null) {
      clearTimeout(timer);
      socket.destroy();
      resolve(method);
    }
    socket.on("connect", () => socket.write(startupMessage(settings.user, settings.database)));
    socket.on("data", (data: Buffer) => {
      received = Buffer.concat([received, data]);
      const method = methodFrom(received);
      if (method !== undefined) finish(method);
    });
    socket.on("error", () => finish(null));
    socket.on("close", () => finish(null));
  });
}

import {
  createCipheriv,
  createECDH,
  createHash,
  createPrivateKey,
  hkdfSync,
  randomBytes,
  sign,
} from "node:crypto";
import type { Clock } from "../clock.js";
import { settingsFieldKind } from "../encryption/builtin-kinds.js";
import type { SecretKind } from "../encryption/kinds.js";
import { Refused } from "../errors.js";
import { type ServerKey, seal, unseal } from "../seal.js";
import type { SettingsRepo } from "../store/types.js";

/**
 * Web Push (#561): notifications to browsers and to web apps on the Home Screen, without a service of our own and
 * without a library. The message is encrypted for the device (RFC 8291); the push service of the browser maker only
 * passes it on. It learns the address of the app, which signs each message (VAPID, RFC 8292).
 *
 * The body follows Declarative Web Push (`web_push: 8030`): iOS and iPadOS from 18.4 and Safari show it themselves,
 * all others through `pushWorker` (web-app.ts).
 */

/** Only the push services of the browser makers: the server sends nowhere else a browser may name. */
const PUSH_HOSTS =
  /^(?:web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/u;
/** Devices per person. */
export const PUSH_DEVICES_MAX = 10;
const KEYS = "push.vapid";
const PURPOSE = "push.vapid";
const DEVICES = (accountId: string) => `push.devices.${accountId}`;
const SEND_TIMEOUT_MS = 10_000;

/** What `PushSubscription.toJSON()` gives in the browser. */
export interface PushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

interface StoredDevice extends PushSubscriptionInput {
  id: string;
  /** The browser as it named itself. */
  userAgent: string;
  createdAt: number;
  /** The key of the app the device agreed to; a new key needs a new yes. */
  forKey: string;
}

/** A device as its person sees it. */
export type PushDevice = Pick<StoredDevice, "id" | "userAgent" | "createdAt">;

export interface PushMessage {
  title: string;
  body: string;
  /** The address a tap opens, on the app's own origin. */
  navigate: string;
  /** A later message with the same tag replaces the one before. */
  tag?: string;
  lang?: string;
  /** How long the push service keeps it for a device that is off. Default one hour. */
  ttlSeconds?: number;
}

export interface PushResult {
  sent: number;
  failed: number;
}

export interface WebPushOptions {
  settings: SettingsRepo;
  /** The server key. A Buffer that keeps its identity when the key changes (`Encryption.key`). */
  key: ServerKey;
  /** The app's https address: whom a push service can turn to (VAPID `sub`). */
  subject: string;
  clock: Clock;
  fetch?: typeof fetch;
}

const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64url");

/** Id of a device: the hash of its address, so that the browser can find itself in the list. */
export const pushDeviceId = (endpoint: string) =>
  createHash("sha256").update(endpoint).digest("base64url");

/** Encrypts a message for a device (RFC 8291, `aes128gcm` of RFC 8188, one record). `own` is for tests. */
export function encryptPush(
  plain: Buffer,
  keys: PushSubscriptionInput["keys"],
  own: { privateKey?: Buffer; salt?: Buffer } = {},
): Buffer {
  const theirs = Buffer.from(keys.p256dh, "base64url");
  const ecdh = createECDH("prime256v1");
  if (own.privateKey) ecdh.setPrivateKey(own.privateKey);
  else ecdh.generateKeys();
  const mine = ecdh.getPublicKey();
  const salt = own.salt ?? randomBytes(16);
  const derive = (secret: Buffer, saltOf: Buffer, info: Buffer, length: number) =>
    Buffer.from(hkdfSync("sha256", secret, saltOf, info, length));
  const input = derive(
    ecdh.computeSecret(theirs),
    Buffer.from(keys.auth, "base64url"),
    Buffer.concat([Buffer.from("WebPush: info\0"), theirs, mine]),
    32,
  );
  const cek = derive(input, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
  const nonce = derive(input, salt, Buffer.from("Content-Encoding: nonce\0"), 12);
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const body = Buffer.concat([
    cipher.update(plain),
    cipher.update(Buffer.from([2])),
    cipher.final(),
  ]);
  const head = Buffer.alloc(5);
  head.writeUInt32BE(4096, 0);
  head.writeUInt8(mine.length, 4);
  return Buffer.concat([salt, head, mine, body, cipher.getAuthTag()]);
}

interface VapidKeys {
  publicKey: string;
  privateKey: Buffer;
}

/** The signed `Authorization` header for one push service (RFC 8292). */
export function vapidHeader(
  keys: VapidKeys,
  audience: string,
  subject: string,
  now: number,
): string {
  const point = Buffer.from(keys.publicKey, "base64url");
  const key = createPrivateKey({
    format: "jwk",
    key: {
      kty: "EC",
      crv: "P-256",
      x: b64(point.subarray(1, 33)),
      y: b64(point.subarray(33, 65)),
      d: b64(keys.privateKey),
    },
  });
  const part = (o: object) => b64(Buffer.from(JSON.stringify(o)));
  const claims = { aud: audience, exp: Math.floor(now / 1000) + 12 * 60 * 60, sub: subject };
  const text = `${part({ typ: "JWT", alg: "ES256" })}.${part(claims)}`;
  const signature = sign("sha256", Buffer.from(text), { key, dsaEncoding: "ieee-p1363" });
  return `vapid t=${text}.${b64(signature)}, k=${keys.publicKey}`;
}

function checked(input: PushSubscriptionInput): PushSubscriptionInput {
  const bad = () => new Refused("invalid", "subscription");
  let url: URL;
  try {
    url = new URL(input.endpoint);
  } catch {
    throw bad();
  }
  if (url.protocol !== "https:" || url.port || url.username || !PUSH_HOSTS.test(url.hostname))
    throw bad();
  if (input.endpoint.length > 2000) throw bad();
  const p256dh = Buffer.from(String(input.keys?.p256dh ?? ""), "base64url");
  const auth = Buffer.from(String(input.keys?.auth ?? ""), "base64url");
  if (p256dh.length !== 65 || p256dh[0] !== 4 || auth.length !== 16) throw bad();
  try {
    encryptPush(Buffer.from("x"), { p256dh: b64(p256dh), auth: b64(auth) });
  } catch {
    throw bad();
  }
  return { endpoint: input.endpoint, keys: { p256dh: b64(p256dh), auth: b64(auth) } };
}

/** The signing key as a kind of `Encryption`, so that a change of the server key reaches it. */
export const pushKeyKind = (settings: SettingsRepo): SecretKind =>
  settingsFieldKind({
    id: "push.key",
    label: { en: "Key for notifications", de: "Schlüssel für Mitteilungen" },
    purpose: PURPOSE,
    settings,
    key: KEYS,
    field: "privateKey",
  });

export class WebPush {
  private tail: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: WebPushOptions) {}

  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = this.tail.then(work, work);
    this.tail = next.catch(() => undefined);
    return next;
  }

  /** The app's key pair, made on first use; one that cannot be read any more is replaced. */
  private keys(): Promise<VapidKeys> {
    return this.inTurn(async () => {
      const { settings, key } = this.options;
      const stored = await settings.get<{ publicKey: string; privateKey: string }>(KEYS);
      if (stored) {
        try {
          return {
            publicKey: stored.publicKey,
            privateKey: unseal(key, PURPOSE, stored.privateKey),
          };
        } catch {
          // The server key is another one: devices have to agree again.
        }
      }
      const ecdh = createECDH("prime256v1");
      const publicKey = b64(ecdh.generateKeys());
      // A private key may come out shorter than 32 bytes; as a JWK it needs all of them.
      const raw = ecdh.getPrivateKey();
      const privateKey = Buffer.concat([Buffer.alloc(32 - raw.length), raw]);
      await settings.set(KEYS, { publicKey, privateKey: seal(key, PURPOSE, privateKey) });
      return { publicKey, privateKey };
    });
  }

  /** For `pushManager.subscribe({ applicationServerKey })`. */
  async publicKey(): Promise<string> {
    return (await this.keys()).publicKey;
  }

  private async stored(accountId: string): Promise<StoredDevice[]> {
    return (await this.options.settings.get<StoredDevice[]>(DEVICES(accountId))) ?? [];
  }

  private change(
    accountId: string,
    to: (devices: StoredDevice[]) => StoredDevice[],
  ): Promise<void> {
    return this.inTurn(async () => {
      const next = to(await this.stored(accountId));
      await this.options.settings.set(DEVICES(accountId), next.length ? next : null);
    });
  }

  async devices(accountId: string): Promise<PushDevice[]> {
    const { publicKey } = await this.keys();
    return (await this.stored(accountId))
      .filter((d) => d.forKey === publicKey)
      .map(({ id, userAgent, createdAt }) => ({ id, userAgent, createdAt }));
  }

  /** Keeps a device of this person; the same device again replaces what was kept. */
  async add(accountId: string, input: PushSubscriptionInput, userAgent: string): Promise<string> {
    const device = checked(input);
    const { publicKey } = await this.keys();
    const id = pushDeviceId(device.endpoint);
    await this.change(accountId, (all) => {
      const others = all.filter((d) => d.id !== id && d.forKey === publicKey);
      if (others.length >= PUSH_DEVICES_MAX) throw new Refused("conflict", "devices");
      const createdAt = this.options.clock();
      return [
        ...others,
        { ...device, id, userAgent: userAgent.slice(0, 300), createdAt, forKey: publicKey },
      ];
    });
    return id;
  }

  async remove(accountId: string, id: string): Promise<void> {
    await this.change(accountId, (all) => all.filter((d) => d.id !== id));
  }

  /** The account lost its access. */
  async endAccount(accountId: string): Promise<void> {
    await this.change(accountId, () => []);
  }

  /** Sends to every device of a person. A device the push service no longer knows is dropped. */
  async send(accountId: string, message: PushMessage): Promise<PushResult> {
    const keys = await this.keys();
    const devices = (await this.stored(accountId)).filter((d) => d.forKey === keys.publicKey);
    const { ttlSeconds = 3600, tag, lang, ...shown } = message;
    const plain = Buffer.from(
      JSON.stringify({
        web_push: 8030,
        notification: { ...shown, ...(tag ? { tag } : {}), ...(lang ? { lang } : {}) },
      }),
    );
    const answers = await Promise.all(
      devices.map((d) => this.post(d, keys, plain, ttlSeconds).catch(() => 0)),
    );
    const gone = devices
      .filter((_, i) => answers[i] === 404 || answers[i] === 410)
      .map((d) => d.id);
    if (gone.length) await this.change(accountId, (all) => all.filter((d) => !gone.includes(d.id)));
    const sent = answers.filter((status) => status >= 200 && status < 300).length;
    return { sent, failed: devices.length - sent };
  }

  private async post(
    device: StoredDevice,
    keys: VapidKeys,
    plain: Buffer,
    ttl: number,
  ): Promise<number> {
    const { subject, clock } = this.options;
    const answer = await (this.options.fetch ?? fetch)(device.endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      headers: {
        authorization: vapidHeader(keys, new URL(device.endpoint).origin, subject, clock()),
        "content-encoding": "aes128gcm",
        "content-type": "application/octet-stream",
        ttl: String(ttl),
        urgency: "high",
      },
      body: new Uint8Array(encryptPush(plain, device.keys)),
    });
    await answer.body?.cancel();
    return answer.status;
  }
}

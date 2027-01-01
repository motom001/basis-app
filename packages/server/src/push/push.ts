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
/** Waits before a notification is tried again, as long as it is still wanted. */
export const PUSH_RETRY_MS: readonly number[] = [5_000, 30_000, 120_000];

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
  /** When the push service last took a message for it. That is not yet an arrival: nobody reports one. */
  sentAt?: number;
  /** When the last message failed; gone as soon as one goes out again. */
  failedAt?: number;
  /** Since when the push service does not know it any more. */
  lostAt?: number;
}

/** A device as its person sees it. */
export type PushDevice = Pick<
  StoredDevice,
  "id" | "userAgent" | "createdAt" | "sentAt" | "failedAt"
>;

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
  /** Devices whose push service took the message. */
  sent: number;
  failed: number;
  /** Why it failed, one for each such device: the HTTP status, `timeout` or `unreachable`. */
  reasons?: string[];
}

export interface PushSendOptions {
  /**
   * Given, a message that failed for a passing reason is tried again ({@link PUSH_RETRY_MS}) while it has not run out
   * and this says yes. Left out, it is sent once, for a person who waits for the result.
   */
  stillWanted?: () => Promise<boolean>;
}

export interface WebPushOptions {
  settings: SettingsRepo;
  /** The server key. A Buffer that keeps its identity when the key changes (`Encryption.key`). */
  key: ServerKey;
  /** The app's https address: whom a push service can turn to (VAPID `sub`). */
  subject: string;
  clock: Clock;
  fetch?: typeof fetch;
  /** Default {@link PUSH_RETRY_MS}. */
  retryMs?: readonly number[];
}

/** How one try ended: the HTTP status, or why there is none. */
interface Attempt {
  status: number | "timeout" | "unreachable";
  /** The push service asks to wait this long. */
  waitMs?: number;
}

const went = ({ status }: Attempt) => typeof status === "number" && status >= 200 && status < 300;
const isGone = ({ status }: Attempt) => status === 404 || status === 410;
/** Busy, broken or not reachable: another try may help. Anything else stays refused. */
const passes = ({ status }: Attempt) =>
  typeof status !== "number" || status === 429 || status >= 500;

const pause = (ms: number) =>
  new Promise<void>((done) => {
    // A notification that waits for its next try does not keep a stopping app alive.
    setTimeout(done, ms).unref();
  });

const shownDevice = ({ id, userAgent, createdAt, sentAt, failedAt }: StoredDevice): PushDevice => ({
  id,
  userAgent,
  createdAt,
  ...(sentAt === undefined ? {} : { sentAt }),
  ...(failedAt === undefined ? {} : { failedAt }),
});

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

/** Whether a message can still reach it. */
const works = (device: StoredDevice, publicKey: string) =>
  device.lostAt === undefined && device.forKey === publicKey;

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
    return (await this.stored(accountId)).filter((d) => works(d, publicKey)).map(shownDevice);
  }

  /**
   * Devices that had notifications on and get none any more: the push service does not know them, or they agreed for
   * an earlier key. They stay here until they agree again or the person removes them.
   */
  async lost(accountId: string): Promise<PushDevice[]> {
    const { publicKey } = await this.keys();
    return (await this.stored(accountId)).filter((d) => !works(d, publicKey)).map(shownDevice);
  }

  /**
   * Keeps a device of this person; the same device again replaces what was kept. `replaces`: the id it had before its
   * browser gave it another address.
   */
  async add(
    accountId: string,
    input: PushSubscriptionInput,
    userAgent: string,
    replaces?: string,
  ): Promise<string> {
    const device = checked(input);
    const { publicKey } = await this.keys();
    const id = pushDeviceId(device.endpoint);
    await this.change(accountId, (all) => {
      const kept = all.filter((d) => d.id !== id && d.id !== replaces);
      const others = kept.filter((d) => works(d, publicKey));
      if (others.length >= PUSH_DEVICES_MAX) throw new Refused("conflict", "devices");
      const lost = kept.filter((d) => !works(d, publicKey)).slice(-PUSH_DEVICES_MAX);
      const createdAt = this.options.clock();
      return [
        ...lost,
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

  /**
   * Sends to every device of a person. What became of it stands at each device; one the push service no longer knows
   * moves to {@link lost}.
   */
  async send(
    accountId: string,
    message: PushMessage,
    options: PushSendOptions = {},
  ): Promise<PushResult> {
    const keys = await this.keys();
    const devices = (await this.stored(accountId)).filter((d) => works(d, keys.publicKey));
    if (!devices.length) return { sent: 0, failed: 0 };
    const { ttlSeconds = 3600, tag, lang, ...shown } = message;
    const plain = Buffer.from(
      JSON.stringify({
        web_push: 8030,
        notification: { ...shown, ...(tag ? { tag } : {}), ...(lang ? { lang } : {}) },
      }),
    );
    const ends = await Promise.all(
      devices.map((d) => this.deliver(d, keys, plain, ttlSeconds, options.stillWanted)),
    );
    const endOf = new Map(devices.map((d, i) => [d.id, ends[i]!]));
    const now = this.options.clock();
    await this.change(accountId, (all) =>
      all.map((d) => {
        const end = endOf.get(d.id);
        // Agreed again in the meantime: what failed was the one before.
        if (!end || !devices.some((was) => was.id === d.id && was.createdAt === d.createdAt))
          return d;
        const { failedAt: _failedAt, ...rest } = d;
        if (went(end)) return { ...rest, sentAt: now };
        return { ...rest, failedAt: now, ...(isGone(end) ? { lostAt: now } : {}) };
      }),
    );
    const failed = ends.filter((end) => !went(end));
    return {
      sent: ends.length - failed.length,
      failed: failed.length,
      ...(failed.length ? { reasons: failed.map((end) => String(end.status)) } : {}),
    };
  }

  /** Tries until it went out, was refused for good, ran out or is not wanted any more. */
  private async deliver(
    device: StoredDevice,
    keys: VapidKeys,
    plain: Buffer,
    ttlSeconds: number,
    stillWanted?: () => Promise<boolean>,
  ): Promise<Attempt> {
    const { clock, retryMs = PUSH_RETRY_MS } = this.options;
    const end = clock() + ttlSeconds * 1000;
    let last = await this.attempt(device, keys, plain, ttlSeconds);
    for (const ms of stillWanted ? retryMs : []) {
      if (went(last) || !passes(last)) break;
      const wait = Math.max(ms, last.waitMs ?? 0);
      if (clock() + wait >= end) break;
      await pause(wait);
      if (!(await stillWanted!())) break;
      last = await this.attempt(device, keys, plain, Math.ceil((end - clock()) / 1000));
    }
    return last;
  }

  private async attempt(
    device: StoredDevice,
    keys: VapidKeys,
    plain: Buffer,
    ttl: number,
  ): Promise<Attempt> {
    try {
      const answer = await this.post(device, keys, plain, ttl);
      const seconds = Number(answer.headers.get("retry-after"));
      return {
        status: answer.status,
        ...(Number.isFinite(seconds) && seconds > 0 ? { waitMs: seconds * 1000 } : {}),
      };
    } catch (error) {
      return { status: (error as Error)?.name === "TimeoutError" ? "timeout" : "unreachable" };
    }
  }

  private async post(
    device: StoredDevice,
    keys: VapidKeys,
    plain: Buffer,
    ttl: number,
  ): Promise<Response> {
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
    return answer;
  }
}

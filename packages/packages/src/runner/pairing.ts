/**
 * Pairing by a button on the device (#563): some devices (Philips Hue Bridge, Nanoleaf …) hand out a key only shortly
 * after somebody pressed a button on them. The package describes it under `code.pairing`; the package manager sends
 * the request itself and seals the key, so nobody has to send a request by hand or copy a key.
 */
import { X509Certificate } from "node:crypto";
import type { SettingField, SettingProblem } from "./settings.js";

export interface PackagePairing {
  /** The address setting of the device (one of `code.addresses`). */
  address: string;
  /** The secret setting the key goes into. */
  key: string;
  /** What to press, one sentence: "Press the round button on top of the bridge." */
  press: string;
  pressDe?: string;
  /** Where a person finds the number of the device, to compare it when no authority of the maker signed for it. */
  device?: string;
  deviceDe?: string;
  /** Certificates (PEM) of the maker's authorities: a device certificate one of them signed counts without a question. */
  authorities?: string;
  request: { method: "POST" | "PUT" | "GET"; path: string; body?: Record<string, unknown> };
  answer: {
    /** JSON pointer (RFC 6901) to the key in the answer. */
    key: string;
    /** How the answer looks while the button was not pressed: its status, or a value at a pointer. */
    waiting: { status: number } | { pointer: string; equals: string | number | boolean };
  };
}

/** What the settings page needs of it; the request and the answer stay on the server. */
export type PairingInfo = Pick<
  PackagePairing,
  "address" | "key" | "press" | "pressDe" | "device" | "deviceDe"
>;

/** Longest text of a pairing, in characters. */
export const PAIRING_TEXT_MAX = 300;
const BODY_MAX = 2000;
const PEM_MAX = 20_000;
const POINTER = /^(?:\/(?:[^/~]|~[01])+)+$/u;
const PATH = /^\/[A-Za-z0-9._~/-]*$/u;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown) =>
  typeof v === "string" && v.trim().length <= PAIRING_TEXT_MAX ? v.trim() : "";

/** The single certificates of a PEM text; null when one cannot be read or is no authority. */
function authoritiesOf(pem: unknown): string | null {
  if (typeof pem !== "string" || pem.length > PEM_MAX) return null;
  const blocks = pem.split(/(?=-----BEGIN CERTIFICATE-----)/u).filter((b) => b.trim());
  try {
    if (!blocks.length || !blocks.every((b) => new X509Certificate(b).ca)) return null;
  } catch {
    return null;
  }
  return pem.trim();
}

/** Reads `code.pairing`; null with a problem when a part is missing or does not fit. */
export function readPairing(
  raw: unknown,
  fields: readonly SettingField[],
  addresses: readonly string[],
  problems: SettingProblem[],
): PackagePairing | null {
  const bad = (part: string) => {
    problems.push({ key: "code.pairing", values: { part } });
    return null;
  };
  if (!isObj(raw)) return bad("pairing");
  const address = String(raw.address ?? "");
  if (!addresses.includes(address)) return bad("address");
  const key = String(raw.key ?? "");
  if (!fields.some((f) => f.key === key && f.type === "secret")) return bad("key");
  const de = isObj(raw.de) ? raw.de : {};
  const press = text(raw.press);
  const pressDe = text(de.press);
  if (!press || !pressDe) return bad("press");
  const device = text(raw.device);
  const deviceDe = text(de.device);
  if ((raw.device !== undefined || de.device !== undefined) && (!device || !deviceDe))
    return bad("device");
  const authorities = raw.authorities === undefined ? undefined : authoritiesOf(raw.authorities);
  if (authorities === null) return bad("authorities");
  const r = isObj(raw.request) ? raw.request : {};
  const method = r.method ?? "POST";
  if (method !== "POST" && method !== "PUT" && method !== "GET") return bad("request.method");
  if (typeof r.path !== "string" || !PATH.test(r.path)) return bad("request.path");
  if (
    r.body !== undefined &&
    (!isObj(r.body) || method === "GET" || JSON.stringify(r.body).length > BODY_MAX)
  )
    return bad("request.body");
  const a = isObj(raw.answer) ? raw.answer : {};
  if (typeof a.key !== "string" || !POINTER.test(a.key)) return bad("answer.key");
  const w = isObj(a.waiting) ? a.waiting : {};
  let waiting: PackagePairing["answer"]["waiting"];
  if (Number.isInteger(w.status)) waiting = { status: w.status as number };
  else if (
    typeof w.pointer === "string" &&
    POINTER.test(w.pointer) &&
    ["string", "number", "boolean"].includes(typeof w.equals)
  )
    waiting = { pointer: w.pointer, equals: w.equals as string | number | boolean };
  else return bad("answer.waiting");
  return {
    address,
    key,
    press,
    pressDe,
    ...(device ? { device, deviceDe } : {}),
    ...(authorities ? { authorities } : {}),
    request: { method, path: r.path, ...(isObj(r.body) ? { body: r.body } : {}) },
    answer: { key: a.key, waiting },
  };
}

/** The value at a JSON pointer, own properties only; undefined when there is none. */
export function atPointer(value: unknown, pointer: string): unknown {
  let v = value;
  for (const part of pointer.split("/").slice(1)) {
    const k = part.replace(/~1/gu, "/").replace(/~0/gu, "~");
    if (!v || typeof v !== "object" || !Object.hasOwn(v, k)) return undefined;
    v = (v as Obj)[k];
  }
  return v;
}

/** What an answer of the device means: the key, "press the button first", or neither. */
export function pairingAnswer(
  answer: PackagePairing["answer"],
  status: number,
  body: Uint8Array,
): { key: string } | "waiting" | null {
  let json: unknown = null;
  try {
    json = JSON.parse(new TextDecoder().decode(body));
  } catch {
    /* no JSON: only the status counts */
  }
  const key = atPointer(json, answer.key);
  if (status >= 200 && status < 300 && typeof key === "string" && key) return { key };
  const w = answer.waiting;
  const waiting = "status" in w ? status === w.status : atPointer(json, w.pointer) === w.equals;
  return waiting ? "waiting" : null;
}

/**
 * The address of a device as a person types it: `192.0.2.10` is enough. `https` when the package brings the
 * authorities of the maker, else `http` unless typed otherwise. Only scheme, host and port stay; null when it is none.
 */
export function pairingAddress(typed: unknown, https: boolean): string | null {
  if (typeof typed !== "string" || !typed.trim()) return null;
  const t = typed.trim();
  const full = /^https?:\/\//iu.test(t) ? t : `${https ? "https" : "http"}://${t}`;
  try {
    const u = new URL(https ? full.replace(/^http:/iu, "https:") : full);
    return !u.username && !u.password ? u.origin : null;
  } catch {
    return null;
  }
}

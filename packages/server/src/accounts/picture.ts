// After Ablago (motom001/dms #431), shared/src/profilbild.ts and server/src/konten/profilbilder.ts.
import { randomBytes } from "node:crypto";
import { Refused } from "../errors.js";
import type { Store } from "../store/types.js";
import { type Actor, SignedInAs } from "./accounts.js";

/**
 * Profile pictures (#578). The browser cuts the picture to a square and redraws it small; the server does
 * not trust that: only PNG, JPEG and WebP (never SVG) up to `PICTURE_MAX_BYTES` and `PICTURE_MAX_EDGE`
 * pixels, and everything that is not the image itself (EXIF, place, comments) is removed before it is
 * stored. It lies with the package's settings, so backup covers it, and goes when the account goes.
 */
export type PictureType = "image/png" | "image/jpeg" | "image/webp";

export interface Picture {
  type: PictureType;
  /** The image in base64. */
  data: string;
  /** New with every change, so the browser never shows an old one from its cache. */
  version: string;
}

export const PICTURE_MAX_BYTES = 512 * 1024;
export const PICTURE_MAX_EDGE = 1024;

/** The setting that holds a person's picture. */
export const pictureKey = (accountId: string) => `account.picture.${accountId}`;

export class AccountPictures {
  constructor(private readonly store: Store) {}

  get(accountId: string): Promise<Picture | null> {
    return this.store.settings.get<Picture>(pictureKey(accountId));
  }

  /** One's own picture, `null` removes it. An admin signed in as the person may not. */
  async setOwn(actor: Actor, bytes: Uint8Array | null): Promise<Picture | null> {
    if (!actor.account) throw new Refused("forbidden");
    if (actor.signedInBy) throw new SignedInAs();
    const picture = bytes && checked(bytes);
    await this.store.settings.set(pictureKey(actor.account.id), picture);
    return picture;
  }
}

function checked(bytes: Uint8Array): Picture {
  if (bytes.length > PICTURE_MAX_BYTES) throw new Refused("invalid", "picture-size");
  const info = pictureInfo(bytes);
  if (!info) throw new Refused("invalid", "picture-type");
  const { type, width, height } = info;
  if (!width || !height || Math.max(width, height) > PICTURE_MAX_EDGE)
    throw new Refused("invalid", "picture-size");
  const clean = withoutMetadata(bytes, type);
  if (!clean) throw new Refused("invalid", "picture-type");
  return {
    type,
    data: Buffer.from(clean).toString("base64"),
    version: randomBytes(6).toString("base64url"),
  };
}

const ascii = (b: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...b.subarray(at, at + length));
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

interface PictureInfo {
  type: PictureType;
  width: number;
  height: number;
}

/** Kind and size from the first bytes, never from a name or header; null = not an allowed image. */
export function pictureInfo(b: Uint8Array): PictureInfo | null {
  if (b.length > 30 && b[0] === 0x89 && ascii(b, 1, 3) === "PNG" && ascii(b, 12, 4) === "IHDR")
    return { type: "image/png", width: view(b).getUint32(16), height: view(b).getUint32(20) };
  if (b.length > 30 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return webpInfo(b);
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) return jpegInfo(b);
  return null;
}

function webpInfo(b: Uint8Array): PictureInfo | null {
  const v = view(b);
  const type = "image/webp";
  const u24 = (at: number) => v.getUint16(at, true) | (v.getUint8(at + 2) << 16);
  switch (ascii(b, 12, 4)) {
    case "VP8X":
      return { type, width: u24(24) + 1, height: u24(27) + 1 };
    case "VP8 ":
      return {
        type,
        width: v.getUint16(26, true) & 0x3fff,
        height: v.getUint16(28, true) & 0x3fff,
      };
    case "VP8L": {
      const bits = v.getUint32(21, true);
      return { type, width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    default:
      return null;
  }
}

/** Walks to the first frame (SOF), where height and width stand. */
function jpegInfo(b: Uint8Array): PictureInfo | null {
  const v = view(b);
  for (let at = 2; at + 9 < b.length; at += 2 + v.getUint16(at + 2)) {
    if (b[at] !== 0xff) return null;
    const marker = b[at + 1]!;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      return { type: "image/jpeg", height: v.getUint16(at + 5), width: v.getUint16(at + 7) };
  }
  return null;
}

/** Keeps only what the image needs to show; null when the file is cut off or broken. */
export function withoutMetadata(b: Uint8Array, type: PictureType): Uint8Array | null {
  if (type === "image/png") return cleanPng(b);
  if (type === "image/jpeg") return cleanJpeg(b);
  return cleanWebp(b);
}

const PNG_KEEP = new Set(["IHDR", "PLTE", "tRNS", "IDAT", "IEND"]);

function cleanPng(b: Uint8Array): Uint8Array | null {
  const parts = [b.subarray(0, 8)];
  for (let at = 8; at + 12 <= b.length;) {
    const end = at + 12 + view(b).getUint32(at);
    if (end > b.length) return null;
    const chunk = ascii(b, at + 4, 4);
    if (PNG_KEEP.has(chunk)) parts.push(b.subarray(at, end));
    if (chunk === "IEND") return Buffer.concat(parts);
    at = end;
  }
  return null;
}

/** Leaves out APP1 to APP15 (EXIF, XMP, place, preview) and comments. */
function cleanJpeg(b: Uint8Array): Uint8Array | null {
  const parts = [b.subarray(0, 2)];
  for (let at = 2; at + 4 <= b.length && b[at] === 0xff;) {
    const marker = b[at + 1]!;
    // From the start of the scan to the end everything is the image.
    if (marker === 0xda) return Buffer.concat([...parts, b.subarray(at)]);
    const end = at + 2 + view(b).getUint16(at + 2);
    if (end > b.length) return null;
    if (!((marker >= 0xe1 && marker <= 0xef) || marker === 0xfe)) parts.push(b.subarray(at, end));
    at = end;
  }
  return null;
}

function cleanWebp(b: Uint8Array): Uint8Array | null {
  const parts: Uint8Array[] = [];
  for (let at = 12; at + 8 <= b.length;) {
    const length = view(b).getUint32(at + 4, true);
    const end = at + 8 + length + (length % 2);
    if (end > b.length) return null;
    const chunk = ascii(b, at, 4);
    if (chunk === "VP8X") {
      const head = Uint8Array.from(b.subarray(at, end));
      head[8]! &= ~(0x08 | 0x04); // says there is EXIF and XMP
      parts.push(head);
    } else if (chunk !== "EXIF" && chunk !== "XMP ") parts.push(b.subarray(at, end));
    at = end;
  }
  if (parts.length === 0) return null;
  const all = Buffer.concat([b.subarray(0, 12), ...parts]);
  all.writeUInt32LE(all.length - 8, 4);
  return all;
}

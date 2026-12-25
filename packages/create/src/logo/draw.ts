/**
 * Turns the mark into pixels and files, with nothing but Node: a stroke covers a pixel by the
 * pixel's distance to it, which also gives smooth edges.
 */
import { deflateSync } from "node:zlib";
import type { Rgb } from "./colours.js";

type Segment = readonly [x1: number, y1: number, x2: number, y2: number];

const CURVE_STEPS = 16;

/** A path of M, L and C as straight pieces, scaled and moved. */
export function segments(path: string, scale: number, dx: number, dy: number): Segment[] {
  const out: Segment[] = [];
  let x = 0;
  let y = 0;
  const line = (nx: number, ny: number) => {
    out.push([x * scale + dx, y * scale + dy, nx * scale + dx, ny * scale + dy]);
    x = nx;
    y = ny;
  };
  for (const [, command, rest] of path.matchAll(/([MLC])([^MLC]*)/gu)) {
    const n = (rest ?? "")
      .trim()
      .split(/[\s,]+/u)
      .map(Number) as [number, number, ...number[]];
    if (command === "M") [x, y] = n;
    else if (command === "L") line(n[0], n[1]);
    else {
      const [x1, y1, x2, y2, x3, y3] = n as unknown as [
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      const x0 = x;
      const y0 = y;
      for (let i = 1; i <= CURVE_STEPS; i++) {
        const t = i / CURVE_STEPS;
        const u = 1 - t;
        const at = (a: number, b: number, c: number, d: number) =>
          u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * d;
        line(at(x0, x1, x2, x3), at(y0, y1, y2, y3));
      }
    }
  }
  return out;
}

export class Picture {
  /** RGBA, transparent at first. */
  readonly pixels: Uint8Array;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.pixels = new Uint8Array(width * height * 4);
  }

  private blend(x: number, y: number, [r, g, b]: Rgb, cover: number): void {
    if (cover <= 0) return;
    const at = (y * this.width + x) * 4;
    const p = this.pixels;
    const below = (p[at + 3] ?? 0) / 255;
    const alpha = cover + below * (1 - cover);
    const mix = (i: number, v: number) => {
      p[at + i] = Math.round((v * cover + (p[at + i] ?? 0) * below * (1 - cover)) / alpha);
    };
    mix(0, r);
    mix(1, g);
    mix(2, b);
    p[at + 3] = Math.round(alpha * 255);
  }

  /** A filled rectangle with round corners. */
  box(left: number, top: number, width: number, height: number, radius: number, colour: Rgb): void {
    const cx = left + width / 2;
    const cy = top + height / 2;
    for (let y = Math.max(0, Math.floor(top)); y < Math.min(this.height, top + height); y++)
      for (let x = Math.max(0, Math.floor(left)); x < Math.min(this.width, left + width); x++) {
        const qx = Math.abs(x + 0.5 - cx) - width / 2 + radius;
        const qy = Math.abs(y + 0.5 - cy) - height / 2 + radius;
        const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
        const distance = outside + Math.min(Math.max(qx, qy), 0) - radius;
        this.blend(x, y, colour, Math.min(1, Math.max(0, 0.5 - distance)));
      }
  }

  /** Lines of one width with round ends; crossing lines do not add up. */
  stroke(lines: readonly Segment[], width: number, colour: Rgb): void {
    const reach = width / 2 + 1;
    const cover = new Map<number, number>();
    for (const [x1, y1, x2, y2] of lines) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const length = dx * dx + dy * dy;
      const top = Math.max(0, Math.floor(Math.min(y1, y2) - reach));
      const bottom = Math.min(this.height - 1, Math.ceil(Math.max(y1, y2) + reach));
      const left = Math.max(0, Math.floor(Math.min(x1, x2) - reach));
      const right = Math.min(this.width - 1, Math.ceil(Math.max(x1, x2) + reach));
      for (let y = top; y <= bottom; y++)
        for (let x = left; x <= right; x++) {
          const px = x + 0.5 - x1;
          const py = y + 0.5 - y1;
          const t = length ? Math.min(1, Math.max(0, (px * dx + py * dy) / length)) : 0;
          const c = Math.min(1, width / 2 + 0.5 - Math.hypot(px - t * dx, py - t * dy));
          const at = y * this.width + x;
          if (c > (cover.get(at) ?? 0)) cover.set(at, c);
        }
    }
    for (const [at, c] of cover)
      this.blend(at % this.width, Math.floor(at / this.width), colour, c);
  }
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
const crc32 = (data: Uint8Array) => {
  let c = 0xffffffff;
  for (const byte of data) c = (CRC[(c ^ byte) & 255] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

export function png({ width, height, pixels }: Picture): Buffer {
  const chunk = (type: string, data: Uint8Array) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8); // 8 bits, RGBA
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++)
    rows.set(pixels.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(rows, { level: 9 })),
    chunk("IEND", new Uint8Array()),
  ]);
}

/** An .ico file that holds PNG pictures (understood by every browser of the last ten years). */
export function ico(pictures: readonly { readonly size: number; readonly png: Buffer }[]): Buffer {
  const head = Buffer.alloc(6 + 16 * pictures.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pictures.length, 4);
  let offset = head.length;
  pictures.forEach(({ size, png: data }, i) => {
    const at = 6 + 16 * i;
    head.set([size % 256, size % 256, 0, 0, 1, 0, 32, 0], at);
    head.writeUInt32LE(data.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...pictures.map((p) => p.png)]);
}

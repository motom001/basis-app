import { pictureInfo, withoutMetadata } from "./picture.js";

const text = (s: string) => Buffer.from(s, "latin1");
const u32 = (n: number, little = false) => {
  const b = Buffer.alloc(4);
  if (little) b.writeUInt32LE(n);
  else b.writeUInt32BE(n);
  return b;
};

/** Made-up images: the containers are right, the image data is not looked at. */
const chunk = (type: string, data: Buffer) =>
  Buffer.concat([u32(data.length), text(type), data, u32(0)]);
const png = (width: number, height: number) =>
  Buffer.concat([
    Buffer.from([0x89]),
    text("PNG\r\n\x1a\n"),
    chunk("IHDR", Buffer.concat([u32(width), u32(height), Buffer.from([8, 6, 0, 0, 0])])),
    chunk("tEXt", text("place: secret")),
    chunk("IDAT", text("image")),
    chunk("IEND", Buffer.alloc(0)),
  ]);
const segment = (marker: number, data: Buffer) =>
  Buffer.concat([Buffer.from([0xff, marker, 0, data.length + 2]), data]);
const jpeg = Buffer.concat([
  Buffer.from([0xff, 0xd8]),
  segment(0xe1, text("Exif secret")),
  segment(0xc0, Buffer.from([8, 0, 40, 0, 30, 1, 1, 1])),
  segment(0xda, Buffer.from([0])),
  text("image"),
  Buffer.from([0xff, 0xd9]),
]);
const riff = (type: string, data: Buffer) =>
  Buffer.concat([text(type), u32(data.length, true), data, Buffer.alloc(data.length % 2)]);
const webpBody = Buffer.concat([
  riff("VP8X", Buffer.from([0x0c, 0, 0, 0, 29, 0, 0, 39, 0, 0])),
  riff("VP8L", text("image")),
  riff("EXIF", text("secret")),
]);
const webp = Buffer.concat([text("RIFF"), u32(webpBody.length + 4, true), text("WEBP"), webpBody]);

describe("profile pictures (#578)", () => {
  it("reads kind and size from the bytes and removes what is not the image", () => {
    for (const [file, type] of [
      [png(30, 40), "image/png"],
      [jpeg, "image/jpeg"],
      [webp, "image/webp"],
    ] as const) {
      expect(pictureInfo(file), type).toEqual({ type, width: 30, height: 40 });
      const clean = Buffer.from(withoutMetadata(file, type)!);
      expect(clean.includes("secret"), type).toBe(false);
      expect(clean.includes("image"), type).toBe(true);
      expect(pictureInfo(clean), type).toEqual({ type, width: 30, height: 40 });
    }
  });

  it("keeps a WebP's own size and says there is no EXIF any more", () => {
    const clean = Buffer.from(withoutMetadata(webp, "image/webp")!);
    expect(clean.readUInt32LE(4)).toBe(clean.length - 8);
    expect(clean[20]! & 0x0c).toBe(0);
  });

  it("refuses anything else, and files that are cut off", () => {
    expect(pictureInfo(text("<svg xmlns='http://www.w3.org/2000/svg' onload='x()'/>"))).toBeNull();
    expect(pictureInfo(Buffer.alloc(0))).toBeNull();
    expect(withoutMetadata(png(1, 1).subarray(0, 60), "image/png")).toBeNull();
    expect(withoutMetadata(jpeg.subarray(0, 10), "image/jpeg")).toBeNull();
    expect(withoutMetadata(webp.subarray(0, 40), "image/webp")).toBeNull();
  });
});

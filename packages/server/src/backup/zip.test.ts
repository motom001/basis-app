// From Ablago (motom001/dms), server/test/zip-huelle.test.ts.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32 } from "node:zlib";
import { readZipDirectory, zipAround, type Zip, type ZipError } from "./zip.js";

const DATE = new Date(2026, 9, 29, 2, 0, 0);
const data = randomBytes(300_000);
const reads: Array<[number, number]> = [];
const make = (known: boolean, zip64?: boolean) =>
  zipAround(
    [
      { name: "LIESMICH.txt", data: Buffer.from("Hallo für alle\n") },
      { name: "facts.json", data: Buffer.from("{}\n") },
    ],
    {
      name: "a.backup",
      size: data.length,
      crc32: known ? crc32(data) : null,
      async *read({ start, end }) {
        reads.push([start, end]);
        for (let i = start; i <= end; i += 65_536)
          yield data.subarray(i, Math.min(end + 1, i + 65_536));
      },
    },
    DATE,
    zip64,
  );
async function bytes(z: Zip, start = 0, end = z.size - 1) {
  const parts: Buffer[] = [];
  for await (const b of z.open({ start, end })) parts.push(b as Buffer);
  return Buffer.concat(parts);
}
const hasUnzip = (() => {
  try {
    execFileSync("unzip", ["-v"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

describe("ZIP around one large file", () => {
  for (const [known, zip64] of [
    [true, false],
    [false, false],
    [true, true],
    [false, true],
  ] as const) {
    const what = `${known ? "CRC known" : "CRC follows"}${zip64 ? ", ZIP64" : ""}`;
    it(`${what}: size, directory and content are right, every range equals the same part of the whole`, async () => {
      const z = make(known, zip64);
      const whole = await bytes(z);
      expect(whole.length).toBe(z.size);
      expect(await bytes(make(known, zip64))).toEqual(whole);
      for (const [a, b] of [
        [0, 0],
        [10, 90],
        [100, 250_000],
        [z.size - 40, z.size - 1],
        [299_000, z.size - 1],
      ] as const)
        expect(await bytes(make(known, zip64), a, b)).toEqual(whole.subarray(a, b + 1));
      const path = join(await mkdtemp(join(tmpdir(), "basis-zip-")), "a.zip");
      await writeFile(path, whole);
      const entries = await readZipDirectory(path);
      expect(entries.map((e) => [e.name, e.method, e.size, e.packed])).toEqual([
        ["LIESMICH.txt", 0, 16, 16],
        ["facts.json", 0, 3, 3],
        ["a.backup", 0, data.length, data.length],
      ]);
      const at = entries[2]!.start;
      expect(whole.subarray(at, at + data.length)).toEqual(data);
      if (hasUnzip) execFileSync("unzip", ["-tq", path]);
    });
  }

  it("reads only the asked part of the large file; a known CRC needs no second reading", async () => {
    reads.length = 0;
    const z = make(true);
    await bytes(z, z.size - 10, z.size - 1);
    expect(reads).toEqual([]);
    await bytes(z, 1000, 1999);
    expect(reads).toHaveLength(1);
    expect(reads[0]![1] - reads[0]![0]).toBe(999);
  });

  it("names what is wrong with a file: not a ZIP, incomplete, too many entries", async () => {
    const path = join(await mkdtemp(join(tmpdir(), "basis-zip-")), "a.zip");
    const why = (max?: number) =>
      readZipDirectory(path, max).then(
        () => "ok",
        (e: ZipError) => e.reason,
      );
    await writeFile(path, "just some text that is not a ZIP");
    expect(await why()).toBe("not-a-zip");
    const whole = await bytes(make(true));
    await writeFile(path, whole);
    expect(await why(2)).toBe("too-many");
    await truncate(path, whole.length - 100);
    expect(await why()).toBe("incomplete");
  });
});

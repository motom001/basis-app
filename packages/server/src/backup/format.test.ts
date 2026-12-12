// From Ablago (motom001/dms), server/test/sicherungsformat.test.ts.
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  collect,
  deriveKey,
  fingerprint,
  keyFromText,
  readArchive,
  readHeader,
  sha256Of,
  writeArchive,
  type Entry,
} from "./format.js";

async function* sample(big: Buffer): AsyncGenerator<Entry> {
  yield { kind: "M", head: { format: 1, sources: ["a"] } };
  yield {
    kind: "D",
    head: { source: "a", path: "rows" },
    data: (async function* () {
      yield Buffer.from("1\n");
      yield Buffer.from("2\n");
    })(),
  };
  yield { kind: "D", head: { source: "a", path: "ab/abc", size: big.length }, data: big };
  yield { kind: "D", head: { source: "a", path: "empty", size: 0 }, data: Buffer.alloc(0) };
  yield { kind: "E", head: { items: { a: 3 } } };
}

async function readAll(path: string, key: Buffer) {
  const result: Array<{ kind: string; head: Record<string, unknown>; data: Buffer }> = [];
  for await (const e of readArchive(path, key))
    result.push({ kind: e.kind, head: e.head, data: await collect(e.data) });
  return result;
}

describe("backup archive format", () => {
  it("writes and reads entries of any size; the checksum matches", async () => {
    const dir = await mkdtemp(join(tmpdir(), "basis-format-"));
    const key = deriveKey(randomBytes(32));
    const big = randomBytes(3 * 1024 * 1024 + 17);
    const path = join(dir, "x.backup");
    const written = await writeArchive(path, key, "ABCD-EFGH-IJKL-MNOP", sample(big));
    expect(written.sha256).toBe(await sha256Of(path));
    expect((await readFile(path)).subarray(0, 16).toString("latin1")).toBe("BASIS-BACKUP v1\n");
    expect((await readHeader(path)).header.fingerprint).toBe("ABCD-EFGH-IJKL-MNOP");
    const e = await readAll(path, key);
    expect(e.map((x) => x.kind)).toEqual(["M", "D", "D", "D", "E"]);
    expect(e[1]!.data.toString()).toBe("1\n2\n");
    expect(e[2]!.data.equals(big)).toBe(true);
    expect(e[3]!.data.length).toBe(0);
    expect(e[4]!.head).toEqual({ items: { a: 3 } });
    // The contents are not in plain text in the file.
    expect((await readFile(path)).includes(big.subarray(0, 64))).toBe(false);
  });

  it("refuses a wrong key, a changed file and a file that is no backup", async () => {
    const dir = await mkdtemp(join(tmpdir(), "basis-format-"));
    const key = deriveKey(randomBytes(32));
    const path = join(dir, "x.backup");
    await writeArchive(path, key, "F", sample(randomBytes(5000)));
    await expect(readAll(path, deriveKey(randomBytes(32)))).rejects.toThrow(/wrong key|changed/);
    const b = await readFile(path);
    b[b.length - 40]! ^= 1;
    const broken = join(dir, "broken.backup");
    await writeFile(broken, b);
    await expect(readAll(broken, key)).rejects.toThrow(/wrong key|changed|damaged/);
    await writeFile(join(dir, "other"), "hello");
    await expect(readHeader(join(dir, "other"))).rejects.toThrow(/not a backup/);
  });

  it("reads keys from text and gives their fingerprint", () => {
    const key = randomBytes(32);
    const asText = key.toString("base64url");
    expect(keyFromText(`${asText.slice(0, 10)} ${asText.slice(10)}`)?.equals(key)).toBe(true);
    expect(keyFromText("too-short")).toBeNull();
    expect(fingerprint(key)).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
  });
});

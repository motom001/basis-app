import {
  hashPassword,
  parseHash,
  HashBusy,
  hashQueue,
  parseScrypt,
  scryptPasswords,
  setTestParameters,
  verifyPassword,
} from "./password-hash.js";

// Made with @node-rs/argon2 (argon2 reference code): password "x", OWASP parameters.
const KNOWN = [
  "",
  "argon2id",
  "v=19",
  "m=19456,t=2,p=1",
  "t6/jQIFo2xQ1Lv79XxNydQ",
  "tIPlk0hAcrakPd7dtKG8nhbaOzrbqnh6AkdK5LLMQb0",
].join("$");
const GREEDY = ["", "argon2id", "v=19", "m=9999999,t=1,p=1", "A".repeat(22), "A".repeat(43)].join(
  "$",
);

describe("password hashes", () => {
  afterEach(() => setTestParameters(null));

  it("hashes with Argon2id in PHC format and verifies", async () => {
    setTestParameters({ m: 64, t: 1, p: 1 });
    const stored = await hashPassword("correct horse battery staple");
    expect(stored.startsWith("$argon2id$v=19$m=64,t=1,p=1$")).toBe(true);
    expect(parseHash(stored)).toMatchObject({ m: 64, t: 1, p: 1 });
    expect(await verifyPassword("correct horse battery staple", stored)).toEqual({
      ok: true,
      stale: false,
    });
    expect(await verifyPassword("correct horse battery stapler", stored)).toEqual({
      ok: false,
      stale: false,
    });
  });

  it("checks a known hash of the reference implementation", async () => {
    expect(await verifyPassword("x", KNOWN)).toEqual({ ok: true, stale: false });
  });

  it("reports a weaker hash as stale after a correct password", async () => {
    setTestParameters({ m: 64, t: 1, p: 1 });
    const weak = await hashPassword("pw-123456789");
    setTestParameters({ m: 128, t: 1, p: 1 });
    expect(await verifyPassword("pw-123456789", weak)).toEqual({ ok: true, stale: true });
  });

  it("accepts Ablago's scrypt hashes and asks for a rehash", async () => {
    const { scryptSync, randomBytes } = await import("node:crypto");
    const salt = randomBytes(16);
    const hash = scryptSync("demo-pässword".normalize("NFKC"), salt, 32, { N: 1024, r: 8, p: 1 });
    const stored = ["scrypt", 1024, 8, 1, salt.toString("base64"), hash.toString("base64")].join(
      "$",
    );
    expect(await verifyPassword("demo-pässword", stored)).toEqual({ ok: true, stale: true });
    expect(await verifyPassword("demo-password", stored)).toEqual({ ok: false, stale: false });
    expect(parseScrypt(["scrypt", 3, 8, 1, "AAAA", "A".repeat(43)].join("$"))).toBeNull();
  });

  it("normalises passwords, so composed and decomposed umlauts match", async () => {
    setTestParameters({ m: 64, t: 1, p: 1 });
    const stored = await hashPassword("gr\u00fc\u00dfe-demo-1");
    expect((await verifyPassword("gru\u0308\u00dfe-demo-1", stored)).ok).toBe(true);
  });

  it("refuses unknown formats and planted hashes that ask for too much memory", async () => {
    setTestParameters({ m: 64, t: 1, p: 1 });
    expect(parseHash("scrypt$16384$8$1$abc$def")).toBeNull();
    expect(parseHash(GREEDY)).toBeNull();
    expect(await verifyPassword("x", null)).toEqual({ ok: false, stale: false });
    expect(await verifyPassword("x", "garbage")).toEqual({ ok: false, stale: false });
  });
});

describe("passwords that stay scrypt (#569)", () => {
  const cheap = { N: 1024, r: 8, p: 2 };
  const passwords = scryptPasswords(cheap);

  it("writes the scrypt form and does not call its own hashes stale", async () => {
    const stored = await passwords.hash("demo-pässword");
    expect(stored).toMatch(/^scrypt\$1024\$8\$2\$[^$]+\$[^$]+$/);
    expect(parseScrypt(stored)?.hash).toHaveLength(64);
    // Typed as "a" + combining dots on another device: the same password.
    expect(await passwords.verify("demo-pa\u0308ssword", stored)).toEqual({
      ok: true,
      stale: false,
    });
    expect(await passwords.verify("demo-password", stored)).toEqual({ ok: false, stale: false });
  });

  it("only a weaker hash is stale, a stronger one stays", async () => {
    const weak = await scryptPasswords({ ...cheap, p: 1 }).hash("demo-password");
    const strong = await scryptPasswords({ ...cheap, p: 3 }).hash("demo-password");
    expect(await passwords.verify("demo-password", weak)).toEqual({ ok: true, stale: true });
    expect(await passwords.verify("wrong", weak)).toEqual({ ok: false, stale: false });
    expect(await passwords.verify("demo-password", strong)).toEqual({ ok: true, stale: false });
    expect(passwords.stale(weak)).toBe(true);
    for (const x of [strong, null, undefined, "", "scrypt$x", KNOWN])
      expect(passwords.stale(x)).toBe(false);
  });

  it("checks an Argon2id hash too", async () => {
    expect(await passwords.verify("x", KNOWN)).toEqual({ ok: true, stale: false });
  });

  it("never accepts a missing or unreadable hash, but does the work", async () => {
    for (const x of [null, undefined, "", "scrypt$3$8$1$AAAA$AAAA", GREEDY]) {
      const answer = passwords.verify("", x);
      expect(hashQueue().running).toBe(1);
      expect(await answer).toEqual({ ok: false, stale: false });
    }
  });

  it("allows what scrypt really needs, and refuses more than 256 MiB", () => {
    const hash = (n: number, r: number, p: number) =>
      ["scrypt", n, r, p, "A".repeat(24), "A".repeat(88)].join("$");
    // 128 MiB for one lane after the other, not 8 x 128 MiB.
    expect(parseScrypt(hash(2 ** 17, 8, 8))).not.toBeNull();
    expect(parseScrypt(hash(2 ** 18, 8, 1))).toBeNull();
  });

  it("shares the queue: two at a time, fifty wait, then HashBusy", async () => {
    const all = Array.from({ length: 53 }, () => passwords.verify("demo", null));
    expect(hashQueue()).toEqual({ running: 2, waiting: 50 });
    const results = await Promise.allSettled(all);
    const refused = results.filter((r) => r.status === "rejected");
    expect(refused).toHaveLength(1);
    expect(refused[0]!.reason).toBeInstanceOf(HashBusy);
    expect(hashQueue()).toEqual({ running: 0, waiting: 0 });
  });
});

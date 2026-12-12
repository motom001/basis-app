import {
  hashPassword,
  parseHash,
  parseScrypt,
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

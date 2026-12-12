import { hashPassword, parseHash, setTestParameters, verifyPassword } from "./password-hash.js";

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

  it("refuses unknown formats and planted hashes that ask for too much memory", async () => {
    setTestParameters({ m: 64, t: 1, p: 1 });
    expect(parseHash("scrypt$16384$8$1$abc$def")).toBeNull();
    expect(parseHash(GREEDY)).toBeNull();
    expect(await verifyPassword("x", null)).toEqual({ ok: false, stale: false });
    expect(await verifyPassword("x", "garbage")).toEqual({ ok: false, stale: false });
  });
});

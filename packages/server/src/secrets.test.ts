import { hashToken, newId, newToken, sameSecret } from "./secrets.js";

describe("secrets", () => {
  it("makes tokens with a prefix and 256 random bits", () => {
    const a = newToken("bas_at_");
    expect(a).toMatch(/^bas_at_[A-Za-z0-9_-]{43}$/);
    expect(newToken("bas_at_")).not.toBe(a);
  });

  it("hashes tokens with SHA-256", () => {
    expect(hashToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("makes UUIDs and compares secrets", () => {
    expect(newId()).toMatch(/^[0-9a-f-]{36}$/);
    expect(sameSecret("x1", "x1")).toBe(true);
    expect(sameSecret("x1", "x2")).toBe(false);
    expect(sameSecret("x1", "x12")).toBe(false);
  });
});

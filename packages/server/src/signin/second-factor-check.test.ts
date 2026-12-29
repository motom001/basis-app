import { RoleRequirement, requirementSettings } from "./role-requirement.js";
import {
  type SecondFactorRecord,
  checkSecondFactor,
  hashRecoveryCode,
  newRecoveryCodes,
} from "./second-factor-check.js";
import { otpauthUri, stepAt, totp } from "./totp.js";

describe("second factor on an app's own tables (#569)", () => {
  const now = 1_700_000_000_000;
  const secret = Buffer.from("12345678901234567890");
  const codes = newRecoveryCodes();
  let stored: { lastStep: number | null; hashes: string[] };
  /** A record that stores by compare-and-set, as a table would. */
  const record = (over: Partial<SecondFactorRecord> = {}): SecondFactorRecord => {
    const lastStep = stored.lastStep;
    return {
      secret,
      lastStep,
      async useStep(step) {
        if (stored.lastStep !== lastStep) return false;
        stored.lastStep = step;
        return true;
      },
      async useRecoveryCode(hash) {
        const i = stored.hashes.indexOf(hash);
        if (i < 0) return false;
        stored.hashes.splice(i, 1);
        return true;
      },
      ...over,
    };
  };
  beforeEach(() => {
    stored = { lastStep: null, hashes: codes.map(hashRecoveryCode) };
  });

  it("accepts a code one step early or late, each step once", async () => {
    const at = stepAt(now);
    for (const step of [at - 1, at, at + 1])
      expect(await checkSecondFactor(record(), totp(secret, step), now)).toBe("totp");
    expect(await checkSecondFactor(record(), totp(secret, at + 1), now)).toBeNull();
    expect(await checkSecondFactor(record(), totp(secret, at), now)).toBeNull();
  });

  it("accepts a code only once when two requests arrive together", async () => {
    const code = totp(secret, stepAt(now));
    const [a, b] = [record(), record()];
    expect([await checkSecondFactor(a, code, now), await checkSecondFactor(b, code, now)]).toEqual([
      "totp",
      null,
    ]);
  });

  it("uses a recovery code up, however it is typed", async () => {
    expect(await checkSecondFactor(record(), ` ${codes[0]!.toLowerCase()} `, now)).toBe("recovery");
    expect(await checkSecondFactor(record(), codes[0]!, now)).toBeNull();
    expect(await checkSecondFactor(record(), codes[1]!.replaceAll("-", ""), now)).toBe("recovery");
    for (const x of ["", "K7PX", "------------"])
      expect(
        await checkSecondFactor(record({ useRecoveryCode: async () => true }), x, now),
      ).toBeNull();
  });

  it("writes a space in the app's name as %20 in the link for the QR code", () => {
    expect(otpauthUri(secret, "Demo Home", "ada@example.org")).toBe(
      "otpauth://totp/Demo%20Home%3Aada%40example.org?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Demo%20Home&algorithm=SHA1&digits=6&period=30",
    );
  });

  it("still takes a recovery code when the secret cannot be read", async () => {
    const broken = { secret: null };
    expect(await checkSecondFactor(record(broken), totp(secret, stepAt(now)), now)).toBeNull();
    expect(await checkSecondFactor(record(broken), codes[2]!, now)).toBe("recovery");
  });
});

describe("a requirement per role (#569)", () => {
  it("covers sessions from the moment it is on; without a moment every session", async () => {
    const values: Record<string, unknown> = { r: { admin: true } };
    const settings = {
      get: async <T>(k: string) => (values[k] as T | undefined) ?? null,
      set: async (k: string, v: unknown) => void (values[k] = v),
    };
    const rule = new RoleRequirement(
      requirementSettings(settings, { required: "r", since: "s" }),
      () => 50,
    );
    const no = async () => false;
    // Switched on before moments were kept.
    expect(await rule.state("admin", 1, no)).toBe("missing");
    expect(await rule.state("person", 1, no)).toBe("ok");

    expect(await rule.plan({ person: true })).toMatchObject({ switchedOn: true });
    expect(await rule.plan({ admin: false })).toMatchObject({ switchedOn: false });
    expect(await rule.set({ person: true })).toEqual({
      before: { admin: true, person: false },
      after: { admin: true, person: true },
    });
    expect(values.s).toEqual({ person: 50 });
    expect(await rule.state("person", 49, no)).toBe("pending");
    expect(await rule.state("person", 50, no)).toBe("missing");
    expect(await rule.state("person", undefined, no)).toBe("missing");
    expect(await rule.state("person", 50, async () => true)).toBe("ok");
    await rule.set({ person: false });
    expect(values.s).toEqual({});
  });
});

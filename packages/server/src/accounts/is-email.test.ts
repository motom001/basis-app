import { describe, expect, it } from "vitest";
import { isEmail } from "../email.js";
import { EMAIL } from "./accounts.js";

describe("isEmail", () => {
  const cases = [
    "lea@example.org",
    "a@b.c",
    "a@b.c.",
    "a@.b.c",
    "a@b..c",
    "@example.org",
    "lea@example",
    "lea@@example.org",
    "le a@example.org",
    "lea@exam ple.org",
    "lea@example.org\n",
    "a@b.",
    "a@.b",
    "",
  ];
  it.each(cases)("decides %j as the former regular expression did", (email) => {
    expect(isEmail(email)).toBe(EMAIL.test(email));
  });

  it("refuses more than 254 characters", () => {
    expect(isEmail(`${"a".repeat(250)}@b.cd`)).toBe(false);
  });

  it("stays fast on long hostile input", () => {
    const start = performance.now();
    isEmail(`!@!.${"!.".repeat(50_000)}`);
    expect(performance.now() - start).toBeLessThan(50);
  });
});

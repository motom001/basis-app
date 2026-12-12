/**
 * What a new password must be (#15): long enough, not absurdly long, not one of the most common passwords and
 * not the e-mail address. No rules about digits or symbols (NIST SP 800-63B): length counts.
 */
export const MIN_LENGTH = 10;
export const MAX_LENGTH = 256;

/** The most common passwords of at least `MIN_LENGTH` characters in public breach lists, lower case. */
const COMMON = new Set([
  "1234567890",
  "12345678910",
  "123456789a",
  "0987654321",
  "1q2w3e4r5t",
  "1qaz2wsx3edc",
  "qwertyuiop",
  "qwertyuiop123",
  "asdfghjkl1",
  "zxcvbnm123",
  "password12",
  "password123",
  "password1234",
  "passwort123",
  "passwort1234",
  "iloveyou12",
  "1111111111",
  "0000000000",
  "abcdefghij",
  "abc1234567",
  "qwerty1234",
  "qwertz1234",
  "qwertzuiop",
  "football12",
  "baseball12",
  "superman12",
  "welcome123",
  "letmein123",
  "changeme123",
  "administrator",
  "admin12345",
  "hallo12345",
  "sommer2026",
  "winter2026",
  "geheim1234",
]);

export type PasswordProblem = "too-short" | "too-long" | "common" | "is-email";

export function passwordProblem(password: string, email: string): PasswordProblem | null {
  const length = [...password].length;
  if (length < MIN_LENGTH) return "too-short";
  if (length > MAX_LENGTH) return "too-long";
  const lower = password.trim().toLowerCase();
  if (COMMON.has(lower) || /^(.)\1+$/.test(lower)) return "common";
  if (lower === email.trim().toLowerCase()) return "is-email";
  return null;
}

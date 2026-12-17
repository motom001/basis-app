/**
 * Is this an e-mail address in the simple form `local@domain.tld` (no spaces, one `@`, a dot inside the domain),
 * at most 254 characters? Same rule as `EMAIL`, without a regular expression, so a long input cannot make it slow.
 */
export function isEmail(email: string): boolean {
  if (email.length > 254 || /\s/.test(email)) return false;
  const at = email.indexOf("@");
  if (at < 1 || at !== email.lastIndexOf("@")) return false;
  // A dot with at least one character before and after it.
  return email.slice(at + 2, -1).includes(".");
}

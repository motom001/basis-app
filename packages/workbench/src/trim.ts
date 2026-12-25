/**
 * Trimming without regular expressions: `/\/+$/` looks for the end at every slash and can take quadratic time on a
 * long run of slashes (CodeQL js/polynomial-redos). These walk the string once.
 */

/** The string without the given character at its end, however many there are. */
export function withoutTrailing(s: string, char: string): string {
  let end = s.length;
  while (end > 0 && s[end - 1] === char) end--;
  return s.slice(0, end);
}

/** An address or a path without slashes at its end: `https://example.org//` → `https://example.org`. */
export const withoutSlash = (s: string): string => withoutTrailing(s, "/");

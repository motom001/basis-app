/**
 * The rights of the one table (ADR 0006): create, read, update, delete, execute. Each is refused, allowed after
 * a confirmation of each call, or allowed. A row of a column holds the rights it sets; what it leaves out comes
 * from the group above. A level of #197 (`none`, `read`, `confirm`, `write`) is short for all five.
 */
export type Right = "C" | "R" | "U" | "D" | "X";
export const RIGHTS: readonly Right[] = ["C", "R", "U", "D", "X"];

/** `ask`: allowed, but each call is confirmed first. Reading is never asked. */
export type Grant = "no" | "ask" | "yes";
export const GRANTS: readonly Grant[] = ["no", "ask", "yes"];

export type Grants = Partial<Record<Right, Grant>>;
export type AllGrants = Record<Right, Grant>;

/** Levels, lowest first (#197). */
export type Level = "none" | "read" | "confirm" | "write";

/** What a row of a stored column holds: a level, or the rights it sets. */
export type TableRow = Level | Grants;
export type RightsTable = Record<string, TableRow>;

/**
 * The row above every package. A column that has it stands on its own: it no longer follows the column of new
 * apps. No tool or group can have this name.
 */
export const ROOT = "*";

/** A tool that changes something and does not say what needs all four: nobody can tell which it will use. */
export const CHANGES: readonly Right[] = ["C", "U", "D", "X"];

const OF_LEVEL: Record<Level, AllGrants> = {
  none: { C: "no", R: "no", U: "no", D: "no", X: "no" },
  read: { C: "no", R: "yes", U: "no", D: "no", X: "no" },
  confirm: { C: "ask", R: "yes", U: "ask", D: "ask", X: "ask" },
  write: { C: "yes", R: "yes", U: "yes", D: "yes", X: "yes" },
};

export const grantsOfLevel = (level: Level): AllGrants => OF_LEVEL[level];

export const grantsOfRow = (row: TableRow | undefined): Grants =>
  row === undefined ? {} : typeof row === "string" ? OF_LEVEL[row] : row;

export const lowerGrant = (a: Grant, b: Grant): Grant =>
  GRANTS.indexOf(a) <= GRANTS.indexOf(b) ? a : b;

export const lowerGrants = (a: AllGrants, b: AllGrants): AllGrants => ({
  C: lowerGrant(a.C, b.C),
  R: lowerGrant(a.R, b.R),
  U: lowerGrant(a.U, b.U),
  D: lowerGrant(a.D, b.D),
  X: lowerGrant(a.X, b.X),
});

export const sameGrants = (a: AllGrants, b: AllGrants): boolean =>
  RIGHTS.every((r) => a[r] === b[r]);

/** What holds when all of `needs` are used in one call: the lowest of them. */
export const grantFor = (grants: AllGrants, needs: readonly Right[]): Grant =>
  needs.reduce<Grant>((lowest, r) => lowerGrant(lowest, grants[r]), "yes");

/** The level closest to these rights, never above them; for places that still speak of levels. */
export function levelOfGrants(grants: AllGrants): Level {
  const change = grantFor(grants, CHANGES);
  if (grants.R === "no") return "none";
  return change === "yes" ? "write" : change === "ask" ? "confirm" : "read";
}

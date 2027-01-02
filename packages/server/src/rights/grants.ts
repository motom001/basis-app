/**
 * The rights of the one table (ADR 0006): create, read, update, delete, execute. Each is refused, allowed after
 * a confirmation of each call, or allowed. A row of a column holds the rights it sets; what it leaves out comes
 * from the group above. A level of #197 (`none`, `read`, `confirm`, `write`) is short for all five.
 */
export type Right = "C" | "R" | "U" | "D" | "X";
export const RIGHTS: readonly Right[] = ["C", "R", "U", "D", "X"];

/** `ask`: allowed, but each call is confirmed first, reading too (#592). */
export type Grant = "no" | "ask" | "yes";
export const GRANTS: readonly Grant[] = ["no", "ask", "yes"];

export type Grants = Partial<Record<Right, Grant>>;
export type AllGrants = Record<Right, Grant>;

/** Levels, lowest first (#197). */
export type Level = "none" | "read" | "confirm" | "write";

/**
 * What a row of a stored column holds: a level, or the rights it sets. `unasked`: those of them an admin allowed without
 * asking, by name. Only these run unasked where a change of the person is asked by default.
 */
export type TableRow = Level | (Grants & { unasked?: readonly Right[] });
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

/** The rights a row allows without asking because an admin said so. */
export const unaskedOfRow = (row: TableRow | undefined): readonly Right[] =>
  row === undefined || typeof row === "string" ? [] : (row.unasked ?? []);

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

/**
 * The level closest to these rights, never above them; for places that still speak of levels. No level asks before
 * reading, so that counts as `none`.
 */
export function levelOfGrants(grants: AllGrants): Level {
  const change = grantFor(grants, CHANGES);
  if (grants.R !== "yes") return "none";
  return change === "yes" ? "write" : change === "ask" ? "confirm" : "read";
}

/**
 * What the calls of a tool need. A list: every call needs all of it. By an input (`action`), each of its values has a
 * list of its own: `{ by: "action", values: { rename: ["U"], remove: ["D"] } }`.
 */
export type NeededRights = readonly Right[] | RightsByInput;
export interface RightsByInput {
  readonly by: string;
  readonly values: Readonly<Record<string, readonly Right[]>>;
}

export const isByInput = (needs: NeededRights): needs is RightsByInput => !Array.isArray(needs);

/** Whether a value from outside is a list of rights, or lists by an input. */
export function isNeeded(value: unknown): value is NeededRights {
  const list = (v: unknown) =>
    Array.isArray(v) && v.every((r) => (RIGHTS as readonly unknown[]).includes(r));
  if (!value || typeof value !== "object" || Array.isArray(value)) return list(value);
  const { by, values } = value as { by?: unknown; values?: unknown };
  return (
    typeof by === "string" &&
    !!values &&
    typeof values === "object" &&
    Object.values(values).every(list)
  );
}

const union = (...lists: readonly (readonly Right[])[]): readonly Right[] =>
  RIGHTS.filter((r) => lists.some((l) => l.includes(r)));

const ofValue = (needs: RightsByInput, value: unknown): readonly Right[] => {
  const list =
    typeof value === "string" && Object.hasOwn(needs.values, value) ? needs.values[value]! : [];
  return list.length ? list : CHANGES;
};

/** Every right some call of the tool needs. */
export const allNeeded = (needs: NeededRights): readonly Right[] =>
  isByInput(needs)
    ? union(...Object.keys(needs.values).map((v) => ofValue(needs, v)))
    : union(needs);

/**
 * The rights one call needs. A value the tool does not name needs C, U, D and X: nobody knows what it does. Without
 * the arguments, everything some call needs.
 */
export function neededFor(needs: NeededRights, args?: unknown): readonly Right[] {
  if (args === undefined) return allNeeded(needs);
  if (!isByInput(needs)) return union(needs);
  const given = args && typeof args === "object" ? (args as Record<string, unknown>) : {};
  return ofValue(needs, Object.hasOwn(given, needs.by) ? given[needs.by] : undefined);
}

/** What a call needs under both: nobody may do more by it than under either one. */
export function bothNeeded(now: NeededRights, before: NeededRights): NeededRights {
  if (!isByInput(now)) return union(now, allNeeded(before));
  const of = (value: string) =>
    !isByInput(before) ? before : before.by === now.by ? ofValue(before, value) : CHANGES;
  return {
    by: now.by,
    values: Object.fromEntries(
      Object.keys(now.values).map((v) => [v, union(ofValue(now, v), of(v))]),
    ),
  };
}

export const sameNeeds = (a: NeededRights, b: NeededRights): boolean => {
  const text = (n: NeededRights) =>
    JSON.stringify(
      isByInput(n)
        ? [
            n.by,
            Object.keys(n.values)
              .sort()
              .map((v) => [v, union(ofValue(n, v))]),
          ]
        : union(n),
    );
  return text(a) === text(b);
};

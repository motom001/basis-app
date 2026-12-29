import type { Clock } from "../clock.js";

/**
 * A way to sign in that is required per role: the second factor (#16) and passkeys (#44) share these rules. A
 * requirement applies only to sessions that start after it was switched on; running ones keep working.
 */

/** Whom a requirement covers: admins, or everyone else. */
export type RequirementGroup = "admin" | "person";
export type Requirement = Record<RequirementGroup, boolean>;
export type RequirementSince = Partial<Record<RequirementGroup, number>>;

/**
 * Must this person still set it up?
 * - `missing`: yes, and this session started after the requirement: set it up before going on.
 * - `pending`: yes, but the session was already running: keep working, with a notice.
 * - `ok`: no.
 */
export type RequirementState = "ok" | "pending" | "missing";

/** Where a requirement is kept. `since` may be missing for a group: then it covers every session. */
export interface RequirementStore {
  required(): Promise<Partial<Requirement> | null>;
  since(): Promise<RequirementSince | null>;
  save(required: Requirement, since: RequirementSince): Promise<void>;
}

/** `RequirementStore` on two settings. */
export function requirementSettings(
  settings: { get<T>(key: string): Promise<T | null>; set(key: string, v: unknown): Promise<void> },
  keys: { required: string; since: string },
): RequirementStore {
  return {
    required: () => settings.get<Partial<Requirement>>(keys.required),
    since: () => settings.get<RequirementSince>(keys.since),
    async save(required, since) {
      await settings.set(keys.since, since);
      await settings.set(keys.required, required);
    },
  };
}

export class RoleRequirement {
  constructor(
    private readonly store: RequirementStore,
    private readonly clock: Clock,
  ) {}

  async get(): Promise<Requirement> {
    return { admin: false, person: false, ...(await this.store.required()) };
  }

  /** What `change` would lead to. `switchedOn`: it newly covers at least one group. */
  async plan(
    change: Partial<Requirement>,
  ): Promise<{ before: Requirement; after: Requirement; switchedOn: boolean }> {
    const before = await this.get();
    const after = { admin: change.admin ?? before.admin, person: change.person ?? before.person };
    return {
      before,
      after,
      switchedOn: (["admin", "person"] as const).some((g) => after[g] && !before[g]),
    };
  }

  /** Switches it per group; a group that is newly covered counts from now on. */
  async set(change: Partial<Requirement>): Promise<{ before: Requirement; after: Requirement }> {
    const { before, after } = await this.plan(change);
    const since = { ...(await this.store.since()) };
    for (const g of ["admin", "person"] as const) {
      if (after[g] && !before[g]) since[g] = this.clock();
      if (!after[g]) delete since[g];
    }
    await this.store.save(after, since);
    return { before, after };
  }

  /** See `RequirementState`. `fulfilled` is asked only when the requirement covers the group. */
  async state(
    group: RequirementGroup,
    sessionStartedAt: number | undefined,
    fulfilled: () => Promise<boolean>,
  ): Promise<RequirementState> {
    if (!(await this.get())[group] || (await fulfilled())) return "ok";
    const since = (await this.store.since())?.[group];
    return sessionStartedAt !== undefined && since !== undefined && sessionStartedAt < since
      ? "pending"
      : "missing";
  }
}

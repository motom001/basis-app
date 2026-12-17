// After Ablago (motom001/dms), shared/src/model/konto.ts (Abwesenheit, VERTRETER_SCHRITTE).
import { type Clock, systemClock } from "../clock.js";
import { Forbidden, Refused } from "../errors.js";
import type { AuditLog } from "../log/audit.js";
import type { Store } from "../store/types.js";
import { type Actor, isAdmin } from "./accounts.js";

/**
 * Absence with a deputy (#174). While a person is away, the app can send what would reach them (tasks,
 * mentions, notices) to the deputy: `deputyFor(accountId, day)`. `from` and `to` are days (`YYYY-MM-DD`), both
 * included and both optional; without them the absence holds until it is switched off. The deputy stays
 * stored when the absence is off, for the next time.
 */
export interface Absence {
  on: boolean;
  from: string | null;
  to: string | null;
  deputyId: string | null;
}

export const NO_ABSENCE: Absence = Object.freeze({
  on: false,
  from: null,
  to: null,
  deputyId: null,
});

/** A chain of deputies is followed this many steps at most. */
export const DEPUTY_STEPS = 3;

/** The setting that holds a person's absence (also written by the import, #346). */
export const absenceKey = (accountId: string) => `account.absence.${accountId}`;
const DAY = /^\d{4}-\d{2}-\d{2}$/u;

/** Does the absence hold on this day (`YYYY-MM-DD`)? */
export function absenceApplies(absence: Absence | null | undefined, day: string): boolean {
  return (
    !!absence?.on && (!absence.from || absence.from <= day) && (!absence.to || absence.to >= day)
  );
}

export class Absences {
  constructor(
    private readonly store: Store,
    private readonly log: AuditLog,
    private readonly clock: Clock = systemClock,
  ) {}

  async get(accountId: string): Promise<Absence> {
    return (await this.store.settings.get<Absence>(absenceKey(accountId))) ?? NO_ABSENCE;
  }

  /** Sets one's own absence, or anyone's as an admin. */
  async set(actor: Actor, accountId: string, input: unknown): Promise<Absence> {
    if (actor.account?.id !== accountId && !isAdmin(actor)) throw new Forbidden();
    if (!(await this.store.accounts.get(accountId))) throw new Refused("not-found");
    const absence = await this.check(accountId, input);
    await this.store.settings.set(absenceKey(accountId), absence);
    await this.log.record({
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action: "account.absence",
      target: accountId,
      result: "ok",
      details: { ...absence, at: this.clock() },
    });
    return absence;
  }

  /**
   * Who stands in for this person on this day: the deputy, or the deputy's deputy when that one is away too,
   * at most `DEPUTY_STEPS` steps, never in a circle and never a locked account. Null when the person is not
   * away or nobody fits.
   */
  async deputyFor(accountId: string, day: string): Promise<string | null> {
    const seen = new Set([accountId]);
    let current = accountId;
    let found: string | null = null;
    for (let step = 0; step < DEPUTY_STEPS; step++) {
      const absence = await this.get(current);
      if (!absenceApplies(absence, day) || !absence.deputyId) break;
      const next = absence.deputyId;
      if (seen.has(next)) break;
      const deputy = await this.store.accounts.get(next);
      if (!deputy || deputy.locked) break;
      found = next;
      seen.add(next);
      current = next;
    }
    return found;
  }

  private async check(accountId: string, input: unknown): Promise<Absence> {
    if (!input || typeof input !== "object") throw new Refused("invalid", "absence");
    const i = input as Record<string, unknown>;
    const day = (v: unknown) => {
      if (v === null || v === undefined || v === "") return null;
      if (typeof v !== "string" || !DAY.test(v) || Number.isNaN(Date.parse(v)))
        throw new Refused("invalid", "absence");
      return v;
    };
    const from = day(i.from);
    const to = day(i.to);
    if (from && to && from > to) throw new Refused("invalid", "absence");
    let deputyId: string | null = null;
    if (i.deputyId !== null && i.deputyId !== undefined && i.deputyId !== "") {
      if (typeof i.deputyId !== "string" || i.deputyId === accountId)
        throw new Refused("invalid", "absence");
      const deputy = await this.store.accounts.get(i.deputyId);
      if (!deputy || deputy.locked) throw new Refused("invalid", "absence");
      deputyId = deputy.id;
    }
    return { on: i.on === true, from, to, deputyId };
  }
}

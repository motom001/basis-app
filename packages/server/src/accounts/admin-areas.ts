// After Ablago (motom001/dms), shared/src/verwaltungsrecht.ts (#818).
import { type Clock, systemClock } from "../clock.js";
import { Forbidden, Refused } from "../errors.js";
import type { AuditLog } from "../log/audit.js";
import type { Account, Store } from "../store/types.js";
import { type Actor, isAdmin, requireFresh } from "./accounts.js";

/**
 * Admin rights per Workbench area (#174), stored on the person. An admin manages either everything ("full
 * administration", `null`, the default, which also covers areas added later) or a choice of areas, each named
 * by its path under /workbench. A person who is not an admin manages nothing (`[]`).
 *
 * The split keeps order and guards against slips, not against intent: a real boundary is only giving admin
 * rights and changing the accounts of other admins, which needs full administration (`requireFull`).
 */
export type AdminAreasValue = readonly string[] | null;

/** The setting that holds an admin's areas (also written by the import, #346). */
export const adminAreasKey = (accountId: string) => `account.admin-areas.${accountId}`;
const AREA = /^[a-z0-9][a-z0-9.-]{0,63}$/u;

export class AdminAreas {
  constructor(
    private readonly store: Store,
    private readonly log: AuditLog,
    private readonly clock: Clock = systemClock,
  ) {}

  /** What this account may manage: `null` = everything, `[]` = nothing. */
  async of(account: Account): Promise<AdminAreasValue> {
    if (account.role !== "admin" || account.locked) return [];
    return (await this.store.settings.get<string[]>(adminAreasKey(account.id))) ?? null;
  }

  /**
   * For the Workbench's `Rights` port: `null` = may manage everything, a list = these areas, `false` = nothing.
   * Only sessions carry admin rights (`isAdmin`).
   */
  async managedAreas(actor: Actor): Promise<AdminAreasValue | false> {
    if (actor.account === null) return null;
    if (!isAdmin(actor)) return false;
    return this.of(actor.account);
  }

  /** True for the app itself and for admins with full administration. */
  async isFull(actor: Actor): Promise<boolean> {
    return (await this.managedAreas(actor)) === null;
  }

  /** Throws unless the actor has full administration. */
  async requireFull(actor: Actor): Promise<void> {
    if (!(await this.isFull(actor))) throw new Forbidden("full-admin");
  }

  /**
   * Sets an admin's areas: `null` = full administration, a list = these areas (cleaned, sorted, without
   * duplicates). Needs full administration and a fresh sign-in; one's own rights cannot be changed.
   */
  async set(actor: Actor, accountId: string, areas: AdminAreasValue): Promise<AdminAreasValue> {
    await this.requireFull(actor);
    requireFresh(actor);
    if (actor.account?.id === accountId) throw new Refused("self");
    const account = await this.store.accounts.get(accountId);
    if (!account) throw new Refused("not-found");
    if (account.role !== "admin") throw new Refused("invalid", "not-admin");
    const clean = cleanAreas(areas);
    const before = (await this.store.settings.get<string[]>(adminAreasKey(accountId))) ?? null;
    if (same(before, clean)) return clean;
    await this.store.settings.set(adminAreasKey(accountId), clean);
    await this.log.record({
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action: "account.admin-areas",
      target: accountId,
      result: "ok",
      details: { before: text(before), after: text(clean), at: this.clock() },
    });
    return clean;
  }
}

/** `null` stays `null`; a list keeps only well-formed area paths, sorted and once each. */
export function cleanAreas(areas: unknown): AdminAreasValue {
  if (areas === null) return null;
  if (!Array.isArray(areas)) throw new Refused("invalid", "areas");
  const list = areas.filter((a): a is string => typeof a === "string");
  if (list.length !== areas.length || list.some((a) => !AREA.test(a)))
    throw new Refused("invalid", "areas");
  return [...new Set(list)].sort();
}

const text = (v: AdminAreasValue) => (v === null ? "*" : v.length ? v.join(", ") : "–");
const same = (a: AdminAreasValue, b: AdminAreasValue) => text(a) === text(b);

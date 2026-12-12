// From Ablago (motom001/dms), server/src/konten/ (service accounts of packages, #338/#673) and
// shared/src/systemkonten.ts (what is unusual about one).
import { type Actor, isAdmin, requireFresh } from "../accounts/accounts.js";
import { type Clock, systemClock } from "../clock.js";
import { Forbidden, Refused } from "../errors.js";
import type { AuditLog } from "../log/audit.js";
import {
  type Account,
  type LogQuery,
  type ServiceAccount,
  type ServiceAccountOwner,
  type ServiceAccountRepo,
  type Store,
  StoreConflict,
} from "../store/types.js";

/** The role a service account carries in its `Actor`. Not an admin, not a person: `Rights` gives it nothing. */
export const SERVICE_ROLE = "service";

/** A service account as admins see it: with the mark for far-reaching rights. */
export interface ServiceAccountView extends ServiceAccount {
  farReaching: boolean;
}

/** A request of a package's code to the app's API (the same shape as `ApiRequest` of `@basis-app/packages`). */
export interface ServiceApiRequest {
  method: string;
  path: string;
  body?: unknown;
  binary?: Uint8Array;
  type?: string;
}

/** The app's API, called as a service account. The app routes the request with `actor` as the one asking. */
export type ServiceApiCall = (
  actor: Actor,
  request: ServiceApiRequest,
) => Promise<{ status: number; body: Uint8Array }>;

/**
 * The port `ServiceAccounts` of `@basis-app/packages` (its `ports.ts`), built by `forRunner`. Structural: the
 * server does not depend on the package manager.
 */
export interface RunnerServiceAccounts {
  ensure(
    pkg: { id: string; name: string },
    rights: readonly string[],
  ): Promise<{ id: string; name?: string }>;
  remove(packageId: string): Promise<void>;
  paused(packageId: string): Promise<boolean>;
  call(
    account: { id: string; name?: string },
    request: ServiceApiRequest,
  ): Promise<{ status: number; body: Uint8Array }>;
}

export interface ServiceAccountsOptions {
  store: Store;
  log: AuditLog;
  clock?: Clock;
  /** Where the accounts are kept; default `store.serviceAccounts`. */
  repo?: ServiceAccountRepo;
  /**
   * An admin paused the account: stop the package's code now (Ablago: the runner unloads it). `ownerId` is the
   * package id, or the program id when `account.owner` is `program` (then end its connection).
   */
  onPause?(ownerId: string, account: ServiceAccount): void | Promise<void>;
  /** An admin resumed the account: the package's code may run again. */
  onResume?(ownerId: string, account: ServiceAccount): void | Promise<void>;
  /**
   * Far-reaching rights, marked in the list (Ablago: may change every folder type, or read every one and use the
   * network). Default: none are.
   */
  farReaching?(rights: readonly string[]): boolean;
  /** The last activity is written at most this often per account; default one minute. */
  touchEveryMs?: number;
}

/** Package ids are reversed domains or short names; program ids may be addresses (client metadata documents). */
const PACKAGE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u;
const PROGRAM_ID = /^\S{1,512}$/u;
const RIGHT = /^[A-Za-z0-9][A-Za-z0-9_.:*-]{0,127}$/u;
const MAX_RIGHTS = 500;
const SYSTEM: Actor = { account: null, via: "system", viaId: null };

/** Id of the service account of a package or program: the same again after a reinstall, so the log stays readable. */
export function serviceAccountId(owner: ServiceAccountOwner, ownerId: string): string {
  return `${owner}:${ownerId}`;
}

/** Whether the actor is a service account (not a person, not the app itself). */
export function isServiceActor(actor: Actor): boolean {
  return actor.via === "service";
}

/**
 * The `Account` a service account carries in its `Actor`, so that every service that logs `actor.account.id`
 * records it. Role `service` and always locked: it can never sign in, `isAdmin` is false, `requireFresh` refuses
 * and `Rights` gives it `none` for every tool. What it may do comes from `ServiceAccounts.authorize` only.
 */
function asAccount(a: ServiceAccount): Account {
  return {
    id: a.id,
    email: `service@${a.owner}.invalid`,
    name: a.name,
    role: SERVICE_ROLE,
    locked: true,
    locale: null,
    lastSignInAt: null,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  };
}

/**
 * Service accounts (#72): the account under which a package's code or a connected program acts. Each belongs to one
 * package or program, carries exactly the rights confirmed at install, cannot sign in, has no second factor and is
 * never an admin; they live in their own table, apart from people. An admin can pause one (the app stops the
 * package's code), and it goes with its package. Every change is logged; actions taken as a service account are
 * logged with `via: "service"`, the account as `actor` and the package id as `viaId`.
 */
export class ServiceAccounts {
  private readonly repo: ServiceAccountRepo;
  private readonly clock: Clock;
  private readonly lastTouch = new Map<string, number>();

  constructor(private readonly options: ServiceAccountsOptions) {
    const repo = options.repo ?? options.store.serviceAccounts;
    if (!repo) throw new Error("The store keeps no service accounts; pass `repo`");
    this.repo = repo;
    this.clock = options.clock ?? systemClock;
  }

  /**
   * Creates the service account of a package, or sets its rights to exactly `rights` when it exists (an update of
   * the package). The install step calls it after the admin confirmed the rights. A paused account stays paused.
   */
  async createForPackage(
    packageId: string,
    rights: readonly string[],
    options: { name?: string; by?: Actor } = {},
  ): Promise<ServiceAccount> {
    if (!PACKAGE_ID.test(packageId)) throw new Refused("invalid", "package id");
    return this.ensure("package", packageId, rights, options);
  }

  /** Like `createForPackage`, for a connected program (for example an OAuth client acting on its own). */
  async createForProgram(
    programId: string,
    rights: readonly string[],
    options: { name?: string; by?: Actor } = {},
  ): Promise<ServiceAccount> {
    if (!PROGRAM_ID.test(programId)) throw new Refused("invalid", "program id");
    return this.ensure("program", programId, rights, options);
  }

  /** Removes the service account together with its package. Its entries in the log stay. */
  removeForPackage(packageId: string, options: { by?: Actor } = {}): Promise<boolean> {
    return this.remove("package", packageId, options.by ?? SYSTEM);
  }

  removeForProgram(programId: string, options: { by?: Actor } = {}): Promise<boolean> {
    return this.remove("program", programId, options.by ?? SYSTEM);
  }

  /** The service account of a package or program, for the app itself (no rights check). */
  find(owner: ServiceAccountOwner, ownerId: string): Promise<ServiceAccount | null> {
    return this.repo.get(serviceAccountId(owner, ownerId));
  }

  /**
   * The actor under which a package's code acts, for every call it makes and for the log. Also given while the
   * account is paused (then `authorize` denies everything); refused with `not-found` when there is none.
   */
  actorFor(packageId: string): Promise<Actor> {
    return this.actorOf("package", packageId);
  }

  actorForProgram(programId: string): Promise<Actor> {
    return this.actorOf("program", programId);
  }

  /** Whether the package's code must not run: its account is paused, or it has none. */
  async paused(packageId: string): Promise<boolean> {
    const a = await this.find("package", packageId);
    return !a || a.paused;
  }

  /**
   * May the service account use this right now? `allow` only when the actor is a service account that exists, is
   * not paused and had the right confirmed at install; `deny` for everything else, people included (ask `Rights`
   * for them). Counts as activity.
   */
  async authorize(actor: Actor, right: string): Promise<"allow" | "deny"> {
    if (!isServiceActor(actor) || !actor.account) return "deny";
    const a = await this.repo.get(actor.account.id);
    if (!a || a.paused || !a.rights.includes(right)) return "deny";
    await this.touch(a.id);
    return "allow";
  }

  /** Notes that the service account acted (last activity); written at most once a minute. */
  async touch(id: string): Promise<void> {
    const now = this.clock();
    const last = this.lastTouch.get(id);
    if (last !== undefined && now - last < (this.options.touchEveryMs ?? 60_000)) return;
    this.lastTouch.set(id, now);
    await this.repo.touch(id, now);
  }

  /** All service accounts, packages first. Admins only. */
  async list(actor: Actor): Promise<ServiceAccountView[]> {
    if (!isAdmin(actor)) throw new Forbidden();
    return (await this.repo.list()).map((a) => this.view(a));
  }

  async get(actor: Actor, id: string): Promise<ServiceAccountView> {
    if (!isAdmin(actor)) throw new Forbidden();
    const a = await this.repo.get(id);
    if (!a) throw new Refused("not-found");
    return this.view(a);
  }

  /** Pauses a service account: it acts no more and the app stops the package's code (`onPause`). Admins only. */
  async pause(actor: Actor, id: string): Promise<ServiceAccountView> {
    if (!isAdmin(actor)) throw new Forbidden();
    const current = await this.repo.get(id);
    if (!current) throw new Refused("not-found");
    if (current.paused) return this.view(current);
    const updated = (await this.repo.update(
      id,
      { paused: true, pausedAt: this.clock(), pausedBy: actor.account?.id ?? null },
      this.clock(),
    ))!;
    await this.record(actor, "service-account.pause", updated, {});
    await this.options.onPause?.(updated.ownerId, updated);
    return this.view(updated);
  }

  /**
   * Resumes a paused service account. It gets its confirmed rights back, so this needs a fresh sign-in, like
   * raising rights in Ablago. Admins only.
   */
  async resume(actor: Actor, id: string): Promise<ServiceAccountView> {
    if (!isAdmin(actor)) throw new Forbidden();
    const current = await this.repo.get(id);
    if (!current) throw new Refused("not-found");
    if (!current.paused) return this.view(current);
    requireFresh(actor);
    const updated = (await this.repo.update(
      id,
      { paused: false, pausedAt: null, pausedBy: null },
      this.clock(),
    ))!;
    await this.record(actor, "service-account.resume", updated, {});
    await this.options.onResume?.(updated.ownerId, updated);
    return this.view(updated);
  }

  /** The log query for everything one service account did (`AuditLog.read(admin, logQuery(id))`). */
  logQuery(id: string, q: Omit<LogQuery, "actor"> = {}): LogQuery {
    return { ...q, actor: id };
  }

  /**
   * The port `ServiceAccounts` of `@basis-app/packages` for its runner: `ensure` = `createForPackage`, `remove` =
   * `removeForPackage`, `paused`, and `call`, which runs the app's API (`api`) as the package's service account.
   */
  forRunner(api: ServiceApiCall): RunnerServiceAccounts {
    const enc = new TextEncoder();
    return {
      ensure: async (pkg, rights) => {
        const a = await this.createForPackage(pkg.id, rights, { name: pkg.name });
        return { id: a.id, name: a.name };
      },
      remove: async (packageId) => {
        await this.removeForPackage(packageId);
      },
      paused: (packageId) => this.paused(packageId),
      call: async (account, request) => {
        const a = await this.repo.get(account.id);
        if (!a) return { status: 404, body: enc.encode("no such service account") };
        if (a.paused) return { status: 423, body: enc.encode("the service account is paused") };
        await this.touch(a.id);
        return api(this.actorOfAccount(a), request);
      },
    };
  }

  private async ensure(
    owner: ServiceAccountOwner,
    ownerId: string,
    rights: readonly string[],
    options: { name?: string; by?: Actor },
  ): Promise<ServiceAccount> {
    const clean = [...new Set(rights)].sort();
    if (clean.length > MAX_RIGHTS || !clean.every((r) => RIGHT.test(r)))
      throw new Refused("invalid", "rights");
    const name = (options.name ?? ownerId).trim().slice(0, 200) || ownerId;
    const id = serviceAccountId(owner, ownerId);
    const by = options.by ?? SYSTEM;
    const current = await this.repo.get(id);
    if (current) {
      const same = current.name === name && current.rights.join("\n") === clean.join("\n");
      if (same) return current;
      const updated = (await this.repo.update(id, { name, rights: clean }, this.clock()))!;
      await this.record(by, "service-account.rights", updated, {
        added: clean.filter((r) => !current.rights.includes(r)),
        removed: current.rights.filter((r) => !clean.includes(r)),
      });
      return updated;
    }
    try {
      const created = await this.repo.create(
        { id, owner, ownerId, name, rights: clean },
        this.clock(),
      );
      await this.record(by, "service-account.create", created, { rights: clean });
      return created;
    } catch (error) {
      // Two installs at once: the other one was first.
      if (error instanceof StoreConflict) return this.ensure(owner, ownerId, rights, options);
      throw error;
    }
  }

  private async remove(owner: ServiceAccountOwner, ownerId: string, by: Actor): Promise<boolean> {
    const current = await this.find(owner, ownerId);
    if (!current) return false;
    const removed = await this.repo.delete(current.id);
    this.lastTouch.delete(current.id);
    if (removed) await this.record(by, "service-account.remove", current, {});
    return removed;
  }

  private async actorOf(owner: ServiceAccountOwner, ownerId: string): Promise<Actor> {
    const a = await this.find(owner, ownerId);
    if (!a) throw new Refused("not-found");
    return this.actorOfAccount(a);
  }

  private actorOfAccount(a: ServiceAccount): Actor {
    return { account: asAccount(a), via: "service", viaId: a.ownerId, fresh: false };
  }

  private view(a: ServiceAccount): ServiceAccountView {
    return { ...a, farReaching: this.options.farReaching?.(a.rights) ?? false };
  }

  private async record(
    actor: Actor,
    action: string,
    target: ServiceAccount,
    details: Record<string, unknown>,
  ): Promise<void> {
    await this.options.log.record({
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action,
      target: target.id,
      result: "ok",
      details: { owner: target.owner, [target.owner]: target.ownerId, ...details },
    });
  }
}

/** Numbers for the header of the collapsed group (Ablago: `systemkontenKopf`). */
export interface ServiceAccountsSummary {
  count: number;
  packages: number;
  programs: number;
  paused: number;
  farReaching: number;
}

export function serviceAccountsSummary(
  list: readonly ServiceAccountView[],
): ServiceAccountsSummary {
  return {
    count: list.length,
    packages: list.filter((a) => a.owner === "package").length,
    programs: list.filter((a) => a.owner === "program").length,
    paused: list.filter((a) => a.paused).length,
    farReaching: list.filter((a) => a.farReaching).length,
  };
}

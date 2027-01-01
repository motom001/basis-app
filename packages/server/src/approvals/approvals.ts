import { createHash } from "node:crypto";
import type { Actor } from "../accounts/accounts.js";
import type { Clock } from "../clock.js";
import { Forbidden, Refused } from "../errors.js";
import type { AuditLog } from "../log/audit.js";
import { canonical } from "../log/chain.js";
import { maskSecrets } from "../log/requests.js";
import type { WebPush } from "../push/push.js";
import type { Right } from "../rights/grants.js";
import type { GroupInfo } from "../rights/rights.js";
import { newId } from "../secrets.js";
import type { ShortEntry, Store } from "../store/types.js";
import { approvalText } from "./texts.js";

/**
 * The app itself asks the person before an AI assistant (#561) or a program with an API key changes something, or reads
 * where that is asked. A call at "ask" is held: the
 * person gets a push notification, sees what would happen on the page of the app, and allows or denies it. The
 * caller gets no code it could send back itself; it only learns the outcome.
 *
 * - A request is bound to person, connection, tool and a hash of the input. The same call finds its request again,
 *   so an assistant that was told "still waiting" goes on waiting by calling again.
 * - An answer counts once, for one call.
 * - A release lets one connection change one system without asking for a short time. Deleting always asks, and so does
 *   reading where the rights say so (#592): a release is about changes.
 *
 * Only the person themselves answers, signed in in the browser (`Actor.via` = `session`), never an admin signed in
 * as them. Everything lives in the short-lived state of the store, so it survives a restart and ends by itself.
 */

/** The person has this long to answer. */
export const APPROVAL_MS = 10 * 60_000;
/** An allowed call must be made within this time. */
export const ALLOWED_MS = 5 * 60_000;
/** After a no, the same call is refused without asking again for this long. */
export const DENIED_MS = 60_000;
/** A call waits this long before it answers "still waiting": below the 60 seconds many proxies and clients allow. */
export const HOLD_MS = 40_000;
/** How long a release may last. */
export const RELEASE_MINUTES: readonly number[] = [15, 60];
/** Requests one person can have waiting at once. */
export const WAITING_MAX = 20;
/** The input as the person sees it, cut here. */
const INPUT_MAX = 4000;
const PREVIEW_MAX = 4000;

const REQUEST = "approval";
const ANSWER = "approval.answer";
/** Marks a request as answered, also after its answer was used: an answer counts once. */
const ANSWERED = "approval.answered";
const RELEASE = "approval.release";

type Title = { en: string; de: string };

interface StoredRequest {
  id: string;
  viaId: string | null;
  app: string | null;
  tool: string;
  title: Title;
  scope: string;
  scopeTitle: Title;
  preview: string;
  input: string;
  deletes: boolean;
  /** It only reads. */
  reads?: true;
  askedAt: number;
}

/** A call that waits for its person. */
export interface ApprovalRequest extends Omit<StoredRequest, "viaId"> {
  /** Until when it can be answered. */
  until: number;
}

/** One connection may change one system without asking until then. */
export interface Release {
  id: string;
  app: string | null;
  /** The system, for example `docker`, or one connection of it, `docker.@nas`. */
  scope: string;
  scopeTitle: Title;
  since: number;
  until: number;
}

export type ApprovalOutcome = "allowed" | "denied" | "waiting";

export interface ApprovalsOptions {
  store: Store;
  log: AuditLog;
  clock: Clock;
  /** Where the person answers, for example `https://home.example.org/approvals`. */
  url: string;
  /** Tells the person's devices; without it, they see requests only on the page. */
  push?: WebPush;
  /** Default {@link HOLD_MS}. */
  holdMs?: number;
  /** How often a held call looks for the answer. Default 500 ms. */
  pollMs?: number;
}

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);

/** The system of a tool, with the instance when the package has several: `wallbox.@garage.status` → `wallbox.@garage`. */
export function scopeOf(tool: string): string {
  const [system, instance] = tool.split(".");
  return instance?.startsWith("@") ? `${system}.${instance}` : system!;
}

function scopeTitle(scope: string, groups: readonly GroupInfo[]): Title {
  const title = (name: string) => groups.find((g) => g.name === name)?.title;
  const system = title(scope.split(".")[0]!) ?? { en: scope, de: scope };
  const own = scope.includes(".") ? title(scope) : undefined;
  return own ? { en: `${system.en}: ${own.en}`, de: `${system.de}: ${own.de}` } : system;
}

const onlyReads = (needs: readonly Right[]) => needs.every((r) => r === "R");

/** Whether a release may start with this request or let it through. */
const releasable = (request: Pick<ApprovalRequest, "deletes" | "reads">) =>
  !request.deletes && !request.reads;

export class Approvals {
  readonly url: string;
  private readonly store: Store;
  private readonly log: AuditLog;
  private readonly clock: Clock;
  private readonly holdMs: number;
  private readonly pollMs: number;
  /** The newest call that waits for each request; an older one of the same request stops, so only one runs. */
  private readonly waiters = new Map<string, symbol>();

  constructor(private readonly options: ApprovalsOptions) {
    this.url = options.url;
    this.store = options.store;
    this.log = options.log;
    this.clock = options.clock;
    this.holdMs = options.holdMs ?? HOLD_MS;
    this.pollMs = options.pollMs ?? 500;
  }

  private key(actor: Actor, tool: string, args: unknown): string {
    const hash = createHash("sha256")
      .update(canonical([actor.viaId, tool, args ?? null]))
      .digest("hex");
    return `${actor.account!.id}:${hash}`;
  }

  private releaseKey(accountId: string, viaId: string | null, scope: string): string {
    return `${accountId}:${viaId ?? ""}:${scope}`;
  }

  /** May this connection change this system without asking right now? Never for a call that deletes or only reads. */
  async released(actor: Actor, tool: string, needs: readonly Right[]): Promise<boolean> {
    if (needs.includes("D") || onlyReads(needs)) return false;
    const key = this.releaseKey(actor.account!.id, actor.viaId, scopeOf(tool));
    return (await this.store.short.get(RELEASE, key)) !== null;
  }

  /**
   * Holds a call until its person answered, at most `holdMs`. `ask` gives what the person sees and runs only for a
   * new request. An answer `allowed` is used up by this: run the tool now.
   */
  async hold(input: {
    actor: Actor;
    tool: string;
    args: unknown;
    ask: () => Promise<{
      app: string | null;
      title: Title;
      groups: readonly GroupInfo[];
      needs: readonly Right[];
      preview: string;
    }>;
  }): Promise<{ outcome: ApprovalOutcome; preview: string; until: number; isNew: boolean }> {
    const { actor, tool, args } = input;
    const account = actor.account!;
    const key = this.key(actor, tool, args);
    let entry = await this.store.short.get(REQUEST, key);
    let isNew = false;
    if (!entry) {
      const waiting = await this.store.short.list(REQUEST, `${account.id}:`, WAITING_MAX);
      if (waiting.length >= WAITING_MAX) throw new Refused("blocked", "Too many open requests");
      const shown = await input.ask();
      const scope = scopeOf(tool);
      const value: StoredRequest = {
        id: newId(),
        viaId: actor.viaId,
        app: shown.app,
        tool,
        title: shown.title,
        scope,
        scopeTitle: scopeTitle(scope, shown.groups),
        preview: clip(shown.preview, PREVIEW_MAX),
        input: clip(JSON.stringify(maskSecrets(args ?? {}), null, 2), INPUT_MAX),
        deletes: shown.needs.includes("D"),
        ...(onlyReads(shown.needs) ? { reads: true as const } : {}),
        askedAt: this.clock(),
      };
      isNew = await this.store.short.claim(REQUEST, key, APPROVAL_MS, value);
      entry = await this.store.short.get(REQUEST, key);
      if (!entry) throw new Error("The request was not kept");
      if (isNew) this.tell(account.id, account.locale, key, value);
    }
    const request = entry.value as StoredRequest;
    const said = (outcome: ApprovalOutcome) => ({
      outcome,
      preview: request.preview,
      until: entry.until ?? this.clock(),
      isNew,
    });
    const me = Symbol(request.id);
    this.waiters.set(request.id, me);
    // Real time, not `clock`: this is how long the caller's connection stays open.
    const end = Date.now() + this.holdMs;
    try {
      for (;;) {
        if (this.waiters.get(request.id) !== me) return said("waiting");
        const answer = await this.store.short.get(ANSWER, request.id);
        if (answer) {
          if ((answer.value as { allow: boolean }).allow !== true) return said("denied");
          // Taken once: one yes, one call.
          if (!(await this.store.short.take(ANSWER, request.id))) return said("waiting");
          await this.store.short.delete(REQUEST, key);
          return said("allowed");
        }
        const left = end - Date.now();
        if (left <= 0) return said("waiting");
        await new Promise((done) => setTimeout(done, Math.min(this.pollMs, left)));
      }
    } finally {
      if (this.waiters.get(request.id) === me) this.waiters.delete(request.id);
    }
  }

  /**
   * The push notification: which app wants what, not the details. It never holds up the call. It is tried again only
   * while the request still waits; what became of it stands in the log.
   */
  private tell(
    accountId: string,
    locale: string | null,
    key: string,
    request: StoredRequest,
  ): void {
    const { push } = this.options;
    if (!push) return;
    const lang = locale?.startsWith("de") ? "de" : "en";
    const stillWanted = async () =>
      !(await this.store.short.get(ANSWERED, request.id)) &&
      ((await this.store.short.get(REQUEST, key))?.value as StoredRequest | undefined)?.id ===
        request.id;
    const work = async () => {
      const result = await push
        .send(
          accountId,
          {
            title: approvalText(lang).push(request.app),
            body: `${request.scopeTitle[lang]}: ${request.title[lang]}`,
            navigate: `${this.url}#${request.id}`,
            tag: request.id,
            lang,
            ttlSeconds: APPROVAL_MS / 1000,
          },
          { stillWanted },
        )
        .catch((error: unknown) => ({
          sent: 0,
          failed: 1,
          reasons: [(error as Error)?.name ?? "Error"],
        }));
      // No device has notifications on: nothing was meant to go out.
      if (!result.sent && !result.failed) return;
      await this.log.record({
        actor: accountId,
        via: "system",
        viaId: null,
        action: "approval.notify",
        target: request.tool,
        result: result.failed ? "failed" : "ok",
        details: { app: request.app, ...result },
      });
    };
    void work().catch(() => undefined);
  }

  /** The person at the browser; nobody else answers for them. */
  private person(actor: Actor): string {
    if (!actor.account || actor.account.locked || actor.via !== "session" || actor.signedInBy)
      throw new Forbidden();
    return actor.account.id;
  }

  private async open(
    accountId: string,
  ): Promise<{ key: string; request: ApprovalRequest; viaId: string | null }[]> {
    const out = [];
    for (const e of await this.store.short.list(REQUEST, `${accountId}:`)) {
      const { viaId, ...rest } = e.value as StoredRequest;
      if (await this.store.short.get(ANSWERED, rest.id)) continue;
      out.push({ key: e.key, viaId, request: { ...rest, until: e.until ?? 0 } });
    }
    return out.sort((a, b) => a.request.askedAt - b.request.askedAt);
  }

  /** What waits for this person, oldest first. */
  async waiting(actor: Actor): Promise<ApprovalRequest[]> {
    return (await this.open(this.person(actor))).map((o) => o.request);
  }

  async releases(actor: Actor): Promise<Release[]> {
    const list = await this.store.short.list(RELEASE, `${this.person(actor)}:`);
    return list.map((e: ShortEntry) => ({
      ...(e.value as Omit<Release, "until">),
      until: e.until ?? 0,
    }));
  }

  /**
   * The person's answer. With `releaseMinutes` the connection may change this system without asking for that long;
   * what already waits for the same system is allowed with it, except deleting and reading.
   */
  async answer(
    actor: Actor,
    id: string,
    input: { allow: boolean; releaseMinutes?: number },
  ): Promise<void> {
    const accountId = this.person(actor);
    const open = await this.open(accountId);
    const found = open.find((o) => o.request.id === id);
    if (!found) throw new Refused("not-found");
    const minutes = input.allow ? input.releaseMinutes : undefined;
    if (minutes !== undefined && (!RELEASE_MINUTES.includes(minutes) || !releasable(found.request)))
      throw new Refused("invalid");
    if (!(await this.give(found, input.allow))) throw new Refused("not-found");
    const { request, viaId } = found;
    await this.record(actor, input.allow ? "approval.allow" : "approval.deny", request.tool, {
      app: request.app,
      preview: request.preview,
    });
    if (minutes === undefined) return;
    const now = this.clock();
    const release: Omit<Release, "until"> = {
      id: newId(),
      app: request.app,
      scope: request.scope,
      scopeTitle: request.scopeTitle,
      since: now,
    };
    await this.store.short.set(
      RELEASE,
      this.releaseKey(accountId, viaId, request.scope),
      release,
      now + minutes * 60_000,
    );
    await this.record(actor, "approval.release", request.scope, { app: request.app, minutes });
    for (const other of open)
      if (
        other !== found &&
        other.viaId === viaId &&
        other.request.scope === request.scope &&
        releasable(other.request)
      )
        await this.give(other, true);
  }

  /** Keeps the answer; false when someone was faster. */
  private async give(
    open: { key: string; request: ApprovalRequest; viaId: string | null },
    allow: boolean,
  ): Promise<boolean> {
    const { until: _until, ...request } = open.request;
    const ms = allow ? ALLOWED_MS : DENIED_MS;
    if (!(await this.store.short.claim(ANSWERED, request.id, APPROVAL_MS + ALLOWED_MS)))
      return false;
    // First the request, which lives as long as its answer so that the same call finds it, then the answer: a held
    // call acts on the answer at once and removes both.
    const value: StoredRequest = { ...request, viaId: open.viaId };
    await this.store.short.set(REQUEST, open.key, value, this.clock() + ms);
    await this.store.short.set(ANSWER, request.id, { allow }, this.clock() + ms);
    return true;
  }

  async endRelease(actor: Actor, id: string): Promise<void> {
    const accountId = this.person(actor);
    for (const e of await this.store.short.list(RELEASE, `${accountId}:`)) {
      const release = e.value as Release;
      if (release.id !== id) continue;
      await this.store.short.delete(RELEASE, e.key);
      await this.record(actor, "approval.release-end", release.scope, { app: release.app });
      return;
    }
    throw new Refused("not-found");
  }

  /** The account lost its access: nothing waits and nothing is released any more. */
  async endAccount(accountId: string): Promise<void> {
    for (const kind of [REQUEST, RELEASE])
      await this.store.short.delete(kind, `${accountId}:`, { prefix: true });
  }

  private async record(
    actor: Actor,
    action: string,
    target: string,
    details: Record<string, unknown>,
  ): Promise<void> {
    await this.log.record({
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action,
      target,
      result: "ok",
      details,
    });
  }
}

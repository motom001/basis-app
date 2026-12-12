import { createHash } from "node:crypto";
import type { Actor } from "../accounts/accounts.js";
import type { Clock } from "../clock.js";
import { canonical } from "../log/chain.js";
import type { AuditLog } from "../log/audit.js";
import { hashToken, newToken } from "../secrets.js";
import type { Store } from "../store/types.js";
import type { Rights, Through } from "./rights.js";

/**
 * Preview first, change only after confirmation (#26). A tool with the level `confirm` returns a preview and a
 * one-time token bound to account, connection, tool and a hash of the arguments. The same call with the token
 * carries out the change; other arguments, a second use or an expired token are refused. Both steps are logged
 * (`previewed`, `confirmed`).
 */

export const CONFIRM_PREFIX = "bas_cf_";
/** A preview can be confirmed this long. */
export const CONFIRM_MS = 5 * 60_000;
const KIND = "tool.confirm";

interface Pending {
  account: string;
  viaId: string | null;
  tool: string;
  args: string;
}

const argsHash = (args: unknown) =>
  createHash("sha256")
    .update(canonical(args ?? null))
    .digest("hex");

export type GuardedResult<P, R> =
  | { status: "done"; result: R }
  | { status: "preview"; preview: P; token: string; expiresAt: number }
  | { status: "denied"; reason: "rights" | "token" };

export class Confirmations {
  constructor(
    private readonly store: Store,
    private readonly log: AuditLog,
    private readonly clock: Clock,
    private readonly rights: Rights,
  ) {}

  private record(
    actor: Actor,
    tool: string,
    result: "ok" | "refused" | "previewed" | "confirmed",
    details: Record<string, unknown>,
  ) {
    return this.log.record({
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action: "tool.call",
      target: tool,
      result,
      details,
    });
  }

  /**
   * Runs a tool under the rights: `allow` runs it, `confirm` without a token returns the preview and a token,
   * `confirm` with the right token runs it, everything else is denied. `summary` goes into the log; keep secrets
   * out of it.
   */
  async run<P, R>(input: {
    actor: Actor;
    tool: string;
    through: Through | null;
    args: unknown;
    token?: string | null;
    preview: () => Promise<P>;
    run: () => Promise<R>;
    summary?: Record<string, unknown>;
  }): Promise<GuardedResult<P, R>> {
    const { actor, tool } = input;
    const summary = input.summary ?? {};
    if (actor.account === null) throw new Error("A tool runs for a person");
    const decision = await this.rights.authorize({
      account: actor.account,
      tool,
      through: input.through,
    });
    if (decision === "deny") {
      await this.record(actor, tool, "refused", { ...summary, reason: "rights" });
      return { status: "denied", reason: "rights" };
    }
    if (decision === "allow") {
      const result = await input.run();
      await this.record(actor, tool, "ok", summary);
      return { status: "done", result };
    }
    const hash = argsHash(input.args);
    if (!input.token) {
      const preview = await input.preview();
      const token = newToken(CONFIRM_PREFIX);
      const expiresAt = this.clock() + CONFIRM_MS;
      const pending: Pending = { account: actor.account.id, viaId: actor.viaId, tool, args: hash };
      await this.store.short.set(KIND, hashToken(token), pending, expiresAt);
      await this.record(actor, tool, "previewed", summary);
      return { status: "preview", preview, token, expiresAt };
    }
    // Taken once, whatever comes next: a token that does not fit is used up too.
    const entry = await this.store.short.take(KIND, hashToken(input.token));
    const p = entry?.value as Pending | undefined;
    if (
      !p ||
      p.account !== actor.account.id ||
      p.viaId !== actor.viaId ||
      p.tool !== tool ||
      p.args !== hash
    ) {
      await this.record(actor, tool, "refused", { ...summary, reason: "token" });
      return { status: "denied", reason: "token" };
    }
    const result = await input.run();
    await this.record(actor, tool, "confirmed", summary);
    return { status: "done", result };
  }
}

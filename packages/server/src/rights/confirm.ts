import { createHash } from "node:crypto";
import type { Actor } from "../accounts/accounts.js";
import type { Approvals } from "../approvals/approvals.js";
import type { Clock } from "../clock.js";
import { canonical } from "../log/chain.js";
import type { AuditLog } from "../log/audit.js";
import { maskText, type RequestLog } from "../log/requests.js";
import { hashToken, newToken } from "../secrets.js";
import type { Store } from "../store/types.js";
import type { Rights, Through } from "./rights.js";

/**
 * Preview first, change only after confirmation (#26). A tool with the level `confirm` returns a preview and a
 * one-time token bound to account, connection, tool and a hash of the arguments. The same call with the token
 * carries out the change; other arguments, a second use or an expired token are refused. Both steps are logged
 * (`previewed`, `confirmed`); with `logged`, the log keeps the preview and the result of a change as text (#293).
 *
 * The token shows only that the caller asked twice, not that a person agreed: an AI assistant can send it back by
 * itself. With `approvals` (#561) a call of an AI assistant or an API key gets no token; the app asks the person
 * directly.
 *
 * Reading that is asked (#592) goes the same way; its preview only says that nothing changes.
 */

export const CONFIRM_PREFIX = "bas_cf_";
/** A preview can be confirmed this long. */
export const CONFIRM_MS = 5 * 60_000;
const KIND = "tool.confirm";
/** Longest preview or result text the log keeps (#293). */
export const LOGGED_TEXT_MAX = 2000;
const clip = (text: string) =>
  text.length > LOGGED_TEXT_MAX ? `${text.slice(0, LOGGED_TEXT_MAX)}…` : text;
/** Longest reason of a failure the line of the log keeps. */
export const LOGGED_WHY_MAX = 300;

/** Why a call failed, short and masked, from the answer of the tool or the `reason` of a thrown error. */
function whyOf(value: unknown): { why?: string } {
  const text =
    typeof value === "string"
      ? value
      : value && typeof value === "object"
        ? ((value as { text?: unknown }).text ?? (value as { reason?: unknown }).reason)
        : undefined;
  if (typeof text !== "string" || !text.trim()) return {};
  // Masked before it is cut, so that no half of a secret stays.
  const why = maskText(text).replace(/\s+/gu, " ").trim();
  return { why: why.length > LOGGED_WHY_MAX ? `${why.slice(0, LOGGED_WHY_MAX)}…` : why };
}

interface Pending {
  account: string;
  viaId: string | null;
  tool: string;
  args: string;
  /** The preview as the log keeps it, for the line of the confirmation. */
  preview?: string;
}

const argsHash = (args: unknown) =>
  createHash("sha256")
    .update(canonical(args ?? null))
    .digest("hex");

/**
 * One step of a tool call, for the log of requests (#322): a call of the package to its connection, summed per method,
 * host and status, or the run itself with its time and memory. The line never holds a path or a body; its raw
 * requests (#411, masked) are kept only when the request log is set to.
 */
export type ToolStep =
  | {
      kind: "net";
      method: string;
      host: string;
      status: number | null;
      count: number;
      sent: number;
      received: number;
      refused?: true;
      /** The requests raw (#411), masked and cut by the runner; the request log decides whether to keep them. */
      raw?: readonly RawRequest[];
    }
  | { kind: "run"; ms: number; memoryMB?: number; ok: boolean; error?: string };

/** One request of a package to its device and the device's answer (#411), as the runner takes it. */
export interface RawRequest {
  readonly at: string;
  readonly ms: number;
  readonly request: {
    readonly method: string;
    readonly url: string;
    readonly headers: Readonly<Record<string, string>>;
    readonly body?: RawRequestBody;
  };
  readonly answer?: {
    readonly status: number;
    readonly headers: Readonly<Record<string, string>>;
    readonly body?: RawRequestBody;
  };
  readonly error?: string;
}

/** A body: its text (masked, maybe cut), or only its size when it is not text. */
export interface RawRequestBody {
  readonly bytes: number;
  readonly text?: string;
  readonly cut?: true;
  readonly binary?: true;
  readonly stream?: true;
}

/** Steps kept per call; a package that calls many hosts keeps the first ones. */
export const TOOL_STEPS_MAX = 20;

/** A tool failed while it ran; the line is already in the log, with its time and steps. */
export class ToolRunFailed extends Error {
  constructor(readonly reason: unknown) {
    super(reason instanceof Error ? reason.message : String(reason));
    this.name = "ToolRunFailed";
  }
}

/**
 * A preview throws this when the change cannot be made, with the reason for the caller: nobody is asked then, and the
 * call ends as a run would whose answer says `failed`.
 */
export class PreviewRefused extends Error {
  constructor(readonly text: string) {
    super("The preview refused the change");
    this.name = "PreviewRefused";
  }
}

/** By its name, so that packages which do not know this one can throw their own. */
export const previewRefused = (error: unknown): string | null =>
  error instanceof Error && error.name === "PreviewRefused"
    ? String((error as { text?: unknown }).text ?? "")
    : null;

export type GuardedResult<P, R> =
  | { status: "done"; result: R }
  | { status: "preview"; preview: P; token: string; expiresAt: number }
  /** The person has not answered yet (#561); the same call goes on waiting. */
  | { status: "waiting"; preview: string; url: string; until: number }
  /** `person`: the person said no (#561). */
  | { status: "denied"; reason: "rights" | "token" | "person" };

/** One call of a tool, as {@link Confirmations.run} takes it. */
export interface GuardedCall<P, R> {
  actor: Actor;
  tool: string;
  through: Through | null;
  args: unknown;
  token?: string | null;
  preview: () => Promise<P>;
  /** Runs the tool; `trace` takes its steps for the log (#322). */
  run: (trace: (step: ToolStep) => void) => Promise<R>;
  summary?: Record<string, unknown>;
  /** A read may be left out of the log when the request log says so (#338); default `read`. */
  kind?: "read" | "write";
  /** Name of the calling app, for the person who is asked (#561). */
  app?: string;
  logged?: { preview?: (preview: P) => string; result?: (result: R) => string };
  /** Whether a result says that the tool could not do its job: the log then gets `failed`. */
  failed?: (result: R) => boolean;
}

export class Confirmations {
  constructor(
    private readonly store: Store,
    private readonly log: AuditLog,
    private readonly clock: Clock,
    private readonly rights: Rights,
    /** What is kept besides the line (#338); without it, the steps go into the line as before. */
    private readonly requests?: RequestLog,
    /**
     * Asks the person itself when an AI assistant (#561) or a program with an API key calls; without it, the caller
     * gets the token.
     */
    readonly approvals?: Approvals,
  ) {}

  /**
   * Logs a call that ran outside {@link run} (the REST API "as another sees it") the same way: the line, and the
   * details as the request log keeps them (#338).
   */
  note(
    actor: Actor,
    tool: string,
    result: "ok" | "failed",
    details: Record<string, unknown>,
    call: { kind?: "read" | "write"; steps?: ToolStep[]; input?: unknown; answer?: unknown } = {},
  ): Promise<void> {
    return this.record(actor, tool, result, details, call);
  }

  private async record(
    actor: Actor,
    tool: string,
    result: "ok" | "refused" | "previewed" | "confirmed" | "failed",
    details: Record<string, unknown>,
    call: { kind?: "read" | "write"; steps?: ToolStep[]; input?: unknown; answer?: unknown } = {},
  ): Promise<void> {
    const line = {
      actor: actor.account?.id ?? null,
      via: actor.via,
      viaId: actor.viaId,
      action: "tool.call",
      target: tool,
      result,
      details,
    } as const;
    if (this.requests) {
      await this.requests.record({
        line,
        kind: call.kind ?? "read",
        ...(call.steps ? { steps: call.steps } : {}),
        ...(call.input !== undefined ? { input: call.input } : {}),
        ...(call.answer !== undefined ? { answer: call.answer } : {}),
      });
      return;
    }
    await this.log.record({
      ...line,
      details: call.steps?.length ? { ...details, steps: call.steps } : details,
    });
  }

  /**
   * Runs a tool under the rights: `allow` runs it, `confirm` without a token returns the preview and a token,
   * `confirm` with the right token runs it, everything else is denied. `summary` goes into the log; keep secrets
   * out of it. `logged` turns preview and result into the text the log keeps (cut at {@link LOGGED_TEXT_MAX}); give
   * it for tools that change something, never with secrets in the texts. A preview that throws {@link PreviewRefused}
   * ends the call before anybody is asked: `done` with the answer `{ text, failed: true }`.
   */
  async run<P, R>(input: GuardedCall<P, R>): Promise<GuardedResult<P, R>> {
    try {
      return await this.guard(input);
    } catch (error) {
      const text = previewRefused(error);
      if (text === null) throw error;
      const answer = { text, failed: true as const };
      await this.record(
        input.actor,
        input.tool,
        "failed",
        { ...input.summary, reason: "preview", ...whyOf(answer) },
        { kind: input.kind ?? "read", input: input.args, answer },
      );
      // `R` is the answer of a tool, which may say that it failed.
      return { status: "done", result: answer as R };
    }
  }

  private async guard<P, R>(input: GuardedCall<P, R>): Promise<GuardedResult<P, R>> {
    const { actor, tool } = input;
    const summary = input.summary ?? {};
    const resultText = (result: R) =>
      input.logged?.result ? { result: clip(input.logged.result(result)) } : {};
    const kind = input.kind ?? "read";
    // Time and steps of the run (#322); a failure is logged here with them, then passed on.
    const timed = async (
      result: "ok" | "confirmed",
      extra: Record<string, unknown>,
    ): Promise<R> => {
      const steps: ToolStep[] = [];
      const started = this.clock();
      const trace = (step: ToolStep) => {
        if (steps.length < TOOL_STEPS_MAX) steps.push(step);
      };
      const ms = () => Math.max(0, this.clock() - started);
      let r: R;
      try {
        r = await input.run(trace);
      } catch (error) {
        await this.record(
          actor,
          tool,
          "failed",
          {
            ...summary,
            ...extra,
            ms: ms(),
            error: error instanceof Error ? error.name : "error",
            ...whyOf(error),
          },
          { kind, steps, input: input.args },
        );
        throw new ToolRunFailed(error);
      }
      const failed = input.failed?.(r) ?? false;
      await this.record(
        actor,
        tool,
        failed ? "failed" : result,
        // A failure keeps its reason in the line, whatever the request log keeps: without it nobody can act on it.
        { ...summary, ...extra, ms: ms(), ...resultText(r), ...(failed ? whyOf(r) : {}) },
        { kind, steps, input: input.args, answer: r },
      );
      return r;
    };
    if (actor.account === null) throw new Error("A tool runs for a person");
    const decision = await this.rights.authorize({
      account: actor.account,
      tool,
      through: input.through,
      // Checked against the schema by now; some tools need different rights by one of them (ADR 0006).
      args: input.args ?? {},
    });
    if (decision === "deny") {
      await this.record(
        actor,
        tool,
        "refused",
        { ...summary, reason: "rights" },
        { kind, input: input.args },
      );
      return { status: "denied", reason: "rights" };
    }
    if (decision === "allow") {
      return { status: "done", result: await timed("ok", {}) };
    }
    // Whoever calls without the person at the browser: an AI assistant, or a program with an API key.
    if (this.approvals && (actor.via === "connection" || actor.via === "api"))
      return this.askPerson(input, timed);
    const hash = argsHash(input.args);
    if (!input.token) {
      const preview = await input.preview();
      const token = newToken(CONFIRM_PREFIX);
      const expiresAt = this.clock() + CONFIRM_MS;
      const shown = input.logged?.preview ? clip(input.logged.preview(preview)) : undefined;
      const pending: Pending = {
        account: actor.account.id,
        viaId: actor.viaId,
        tool,
        args: hash,
        ...(shown !== undefined && { preview: shown }),
      };
      await this.store.short.set(KIND, hashToken(token), pending, expiresAt);
      await this.record(
        actor,
        tool,
        "previewed",
        { ...summary, ...(shown !== undefined && { preview: shown }) },
        { kind, input: input.args, answer: preview },
      );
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
      await this.record(
        actor,
        tool,
        "refused",
        { ...summary, reason: "token" },
        { kind, input: input.args },
      );
      return { status: "denied", reason: "token" };
    }
    const result = await timed("confirmed", p.preview !== undefined ? { preview: p.preview } : {});
    return { status: "done", result };
  }

  /** A call of an AI assistant (#561) or an API key that is asked: released for a short time, or held until the person answered. */
  private async askPerson<P, R>(
    input: {
      actor: Actor;
      tool: string;
      through: Through | null;
      args: unknown;
      app?: string;
      kind?: "read" | "write";
      preview: () => Promise<P>;
      summary?: Record<string, unknown>;
      logged?: { preview?: (preview: P) => string };
    },
    timed: (result: "ok" | "confirmed", extra: Record<string, unknown>) => Promise<R>,
  ): Promise<GuardedResult<P, R>> {
    const { actor, tool, args } = input;
    const kind = input.kind ?? "read";
    const approvals = this.approvals!;
    const summary = input.summary ?? {};
    const needs = await this.rights.neededBy(tool, args);
    if (await approvals.released(actor, tool, needs))
      return { status: "done", result: await timed("ok", { released: true }) };
    const textOf = (preview: P) =>
      input.logged?.preview
        ? input.logged.preview(preview)
        : typeof preview === "string"
          ? preview
          : JSON.stringify(preview);
    const held = await approvals.hold({
      actor,
      tool,
      args,
      ask: async () => {
        const preview = textOf(await input.preview());
        await this.record(
          actor,
          tool,
          "previewed",
          { ...summary, preview: clip(preview) },
          { kind, input: args, answer: preview },
        );
        return {
          app: input.app ?? null,
          title: this.rights.info(tool)?.title ?? { en: tool, de: tool },
          groups: this.rights.groups(),
          needs,
          preview,
        };
      },
    });
    if (held.outcome === "waiting")
      return { status: "waiting", preview: held.preview, url: approvals.url, until: held.until };
    const refused = async (reason: "person" | "rights"): Promise<GuardedResult<P, R>> => {
      await this.record(actor, tool, "refused", { ...summary, reason }, { kind, input: args });
      return { status: "denied", reason };
    };
    if (held.outcome === "denied") return refused("person");
    // The rights may have changed while the call was held.
    const now = await this.rights.authorize({
      account: actor.account!,
      tool,
      through: input.through,
      args: args ?? {},
    });
    if (now === "deny") return refused("rights");
    return {
      status: "done",
      result: await timed("confirmed", { preview: clip(held.preview), by: "person" }),
    };
  }
}

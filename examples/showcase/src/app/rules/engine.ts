/**
 * Mockup of the rule engine of ADR 0003 (rights from rules, after Ablago's folder-type rights). Pure and
 * generic: the app names its rights (CustosHome starts with `R` only) and its kinds of condition; a rule set
 * is a standard plus rules from top to bottom. `evaluate` returns the result and every step, so the test
 * run can show what came in, which rule matched, what it set and how it stands afterwards.
 *
 * Lives in the showcase while it is a mockup; once accepted it moves to `@basis-app/rules`.
 */

/** What a rule does to one right: grant it (✓), take it away (✗). Rights a rule leaves out stay as they are (–). */
export type Mark = "grant" | "deny";

export type Granted<R extends string> = Readonly<Record<R, boolean>>;

export interface Condition {
  /** Kind of condition, e.g. `app` or `tool`; the app defines the kinds. */
  readonly kind: string;
  readonly value: string;
  /** "not": the condition holds when the test does not. */
  readonly not?: boolean;
}

export interface Rule<R extends string> {
  readonly id: string;
  readonly name: string;
  /** All must hold. No condition: the rule always holds. */
  readonly when: readonly Condition[];
  readonly then: Partial<Record<R, Mark>>;
  /** If the rule holds, the rules below it are not checked. */
  readonly stop?: boolean;
}

export interface RuleSet<R extends string> {
  /** Holds as long as no rule says otherwise. */
  readonly standard: Granted<R>;
  readonly rules: readonly Rule<R>[];
}

/** One test per kind of condition. A kind missing here counts as unknown. */
export type Tests<C> = Readonly<Record<string, (value: string, context: C) => boolean>>;

export interface ConditionResult {
  readonly condition: Condition;
  /** `null`: kind unknown (a rule set from a newer version). */
  readonly holds: boolean | null;
}

export interface Step<R extends string> {
  /** `null` for the standard. */
  readonly rule: Rule<R> | null;
  /**
   * `yes` / `no`; `unknown` if a condition's kind is not known (then only the rule's ✗ apply, so an
   * unknown condition never grants more); `skipped` after a stop.
   */
  readonly matched: "yes" | "no" | "unknown" | "skipped";
  readonly conditions: readonly ConditionResult[];
  /** What the step changed. */
  readonly sets: Partial<Record<R, boolean>>;
  readonly after: Granted<R>;
}

export interface Trace<R extends string> {
  readonly result: Granted<R>;
  readonly steps: readonly Step<R>[];
}

export function evaluate<R extends string, C>(
  set: RuleSet<R>,
  context: C,
  tests: Tests<C>,
): Trace<R> {
  let now: Record<R, boolean> = { ...set.standard };
  const steps: Step<R>[] = [{ rule: null, matched: "yes", conditions: [], sets: {}, after: now }];
  let stopped = false;
  for (const rule of set.rules) {
    if (stopped) {
      steps.push({ rule, matched: "skipped", conditions: [], sets: {}, after: now });
      continue;
    }
    const conditions = rule.when.map((condition): ConditionResult => {
      const test = tests[condition.kind];
      if (!test) return { condition, holds: null };
      const holds = test(condition.value, context);
      return { condition, holds: condition.not ? !holds : holds };
    });
    const fails = conditions.some((c) => c.holds === false);
    const unknown = !fails && conditions.some((c) => c.holds === null);
    const matched = fails ? "no" : unknown ? "unknown" : "yes";
    const sets: Partial<Record<R, boolean>> = {};
    if (matched !== "no") {
      const next = { ...now };
      for (const right of Object.keys(rule.then) as R[]) {
        const mark = rule.then[right];
        if (mark === "deny") sets[right] = next[right] = false;
        else if (mark === "grant" && matched === "yes") sets[right] = next[right] = true;
      }
      now = next;
      if (matched === "yes" && rule.stop) stopped = true;
    }
    steps.push({ rule, matched, conditions, sets, after: now });
  }
  return { result: now, steps };
}

// --- CustosHome, step 1: who (which connected app) may read where (which system, group, tool) ---

export type HomeRight = "R";
export const HOME_RIGHTS: readonly HomeRight[] = ["R"];

export interface HomeContext {
  /** The connected app (connection id); `new` for an app that is not connected yet. */
  readonly app: string;
  /** Full tool name, e.g. `docker.containers.logs`. */
  readonly tool: string;
}

/** Kinds of condition of step 1. Later kinds (role, time, date, away) are added here. */
export const HOME_TESTS: Tests<HomeContext> = {
  app: (value, c) => c.app === value,
  tool: (value, c) => c.tool === value || c.tool.startsWith(`${value}.`),
};

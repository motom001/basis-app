/**
 * Rights from rules (ADR 0003), after Ablago's folder-type rights: a standard, then rules from top to bottom.
 * Each rule that holds sets its rights (+ grant, − take away; a right it leaves out stays as it is), and a
 * rule with "stop" ends the check. Pure and without dependencies, so the server decides with it and the
 * Workbench shows the very same steps as a test run.
 *
 * The app names its rights (CustosHome starts with `R` only; Ablago has C, R, U, D, P) and its kinds of
 * condition, each a test against a context it defines.
 */

/** What a rule does to one right. */
export type Mark = "grant" | "deny";

export type Granted<R extends string> = Readonly<Record<R, boolean>>;

export interface Condition {
  /** Kind of condition, e.g. `app` or `tool`; the app defines the kinds. */
  readonly kind: string;
  readonly value: string;
  /** The condition holds when the test does not. */
  readonly not?: boolean;
}

export interface Rule<R extends string> {
  readonly id: string;
  readonly name: string;
  /** All must hold. No condition: the rule always holds. */
  readonly when: readonly Condition[];
  /** What the rule does to each right it names. */
  readonly does: Partial<Record<R, Mark>>;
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
   * `yes` / `no`; `unknown` if a condition's kind is not known (then only what the rule takes away
   * applies, so an unknown condition never grants more); `skipped` after a stop.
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

/** The rights for one context, with every step that led there. */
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
      const test = Object.hasOwn(tests, condition.kind) ? tests[condition.kind] : undefined;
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
      for (const right of Object.keys(rule.does) as R[]) {
        if (!Object.hasOwn(next, right)) continue;
        const mark = rule.does[right];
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

/** `value` is the path itself or a group above it: `docker.containers` holds for `docker.containers.list`. */
export function inPath(value: string, path: string): boolean {
  return path === value || path.startsWith(`${value}.`);
}

export const LIMITS = { rules: 200, conditions: 20, name: 100, value: 200 } as const;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;

/**
 * Checks a rule set as it comes from a browser or the store: null if it does not fit. Every right must be in
 * the standard; rules may only name known rights. Unknown kinds of condition are kept (they never grant).
 */
export function parseRuleSet<R extends string>(
  value: unknown,
  rights: readonly R[],
): RuleSet<R> | null {
  if (!isRecord(value) || !isRecord(value.standard) || !Array.isArray(value.rules)) return null;
  const standard = {} as Record<R, boolean>;
  for (const right of rights) {
    const v = value.standard[right];
    if (typeof v !== "boolean") return null;
    standard[right] = v;
  }
  if (value.rules.length > LIMITS.rules) return null;
  const ids = new Set<string>();
  const rules: Rule<R>[] = [];
  for (const r of value.rules) {
    if (!isRecord(r) || !text(r.id, LIMITS.name) || !r.id || ids.has(r.id)) return null;
    if (!text(r.name, LIMITS.name) || !Array.isArray(r.when) || !isRecord(r.does)) return null;
    if (r.when.length > LIMITS.conditions) return null;
    if (r.stop !== undefined && typeof r.stop !== "boolean") return null;
    ids.add(r.id);
    const when: Condition[] = [];
    for (const c of r.when) {
      if (!isRecord(c) || !text(c.kind, 40) || !c.kind || !text(c.value, LIMITS.value)) return null;
      if (c.not !== undefined && typeof c.not !== "boolean") return null;
      when.push({ kind: c.kind, value: c.value, ...(c.not ? { not: true } : {}) });
    }
    const does: Partial<Record<R, Mark>> = {};
    for (const [right, mark] of Object.entries(r.does)) {
      if (!rights.includes(right as R) || (mark !== "grant" && mark !== "deny")) return null;
      does[right as R] = mark;
    }
    rules.push({
      id: r.id,
      name: r.name,
      when,
      does,
      ...(r.stop ? { stop: true } : {}),
    });
  }
  return { standard, rules };
}

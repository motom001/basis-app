import { BASE_REASONS, type Reason } from "./base.ts";
import { groupOf } from "./rule.ts";

/** What is looked at; the components of `@basis-app/workbench/server` fit. */
export interface Part {
  /** `apk`, `deb` and `runtime` stand beside our code; everything else counts as part of it. */
  readonly kind: string;
  readonly name: string;
  readonly version: string;
  readonly licence: string;
}

export interface Finding extends Part {
  /**
   * `never`: may not go along. `inside`: only fine as a program of its own, but is part of the app.
   * `reason`: fine beside the app, but nobody has said why it is there. `changed`: the reason was
   * given for another licence. `unknown`: not a licence the rule knows. `none`: names no licence.
   */
  readonly problem: "never" | "inside" | "reason" | "changed" | "unknown" | "none";
}

const BESIDE_KINDS = new Set(["apk", "deb", "runtime"]);

/**
 * Holds the parts of an app or an image against the rule. `own` are the app's reasons for what it adds,
 * by package name; a reason also settles a licence the rule does not know. Nothing settles `never`.
 */
export function checkParts(
  parts: readonly Part[],
  own: Readonly<Record<string, Reason>> = {},
): Finding[] {
  return parts.flatMap((part): Finding[] => {
    const group = groupOf(part.licence);
    if (group === "allowed") return [];
    if (group === "never") return [{ ...part, problem: "never" }];
    const given = [own, BASE_REASONS].flatMap((list) =>
      Object.hasOwn(list, part.name) ? [list[part.name]!] : [],
    );
    // MPL-2.0 works per file: an unchanged package may also be part of the app.
    const perFile = !/\bL?GPL-/iu.test(part.licence);
    if (group === "beside" && !BESIDE_KINDS.has(part.kind))
      return perFile ? [] : [{ ...part, problem: "inside" }];
    if (given.some((reason) => reason.licence === part.licence)) return [];
    if (given.length > 0) return [{ ...part, problem: "changed" }];
    return [{ ...part, problem: group === "beside" ? "reason" : group }];
  });
}

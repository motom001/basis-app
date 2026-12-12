// From Ablago (motom001/dms), server/src/geheimnisse/geheimnisse.ts.
import type { Label } from "./ports.js";

/** One stored value of a kind: where it is (`ref`, for example an account id) and the value as stored. */
export interface StoredSecret {
  ref: string;
  /** As stored: sealed (`v1.…`), plain (not encrypted yet), or empty / null (not set). */
  value: string | null;
  /** Purpose the value is sealed with, if it differs from the kind's. */
  purpose?: string;
  /** Who or what it belongs to, for the list of unreadable values (a name, never the value). */
  title?: string;
}

/** A new sealed value for a stored one, at a key change. */
export interface ResealedSecret {
  ref: string;
  /** The value as it was read; a kind may skip the update when it changed in the meantime. */
  before: string;
  value: string;
}

/**
 * A kind of encrypted value, registered by the app or a package (for example "mail password", "second factor",
 * the secret fields of a package's settings). The overview counts every kind, also with 0; a key change
 * re-encrypts every value through `replace`.
 */
export interface SecretKind {
  /** Unique, such as `mail.password` or `package.weather.apiKey`. */
  id: string;
  /** What it is: "Mail server password". */
  label: Label;
  /** Where a person enters it again when it cannot be read: "Workbench → Mail". */
  where?: Label;
  /** Purpose (additional data) the values are sealed with. */
  purpose: string;
  /** All stored values of this kind. */
  list(): Promise<StoredSecret[]>;
  /** Writes re-encrypted values (key change). */
  replace(values: ResealedSecret[]): Promise<void>;
  /** After a key change, for example to forget values kept in memory (`mail.reload()`). */
  afterChange?(): Promise<void>;
}

/** Count of one kind for the overview. */
export interface KindCount {
  id: string;
  label: string;
  where: string | null;
  /** Encrypted values. */
  count: number;
  /** Of these, not readable with the key in place. */
  unreadable: number;
  /** Values stored without encryption. */
  unencrypted: number;
  /** The kind could not be read at all (an error in its `list`). */
  failed: boolean;
}

/** A value that needs attention: it cannot be read, or it is not encrypted. */
export interface SecretIssue {
  kind: string;
  label: string;
  ref: string;
  title: string | null;
  problem: "unreadable" | "unencrypted";
  where: string | null;
}

/** Is this a value sealed by `seal.ts` (`v1.iv.tag.body`)? */
export function isSealed(value: unknown): value is string {
  if (typeof value !== "string" || !value.startsWith("v1.")) return false;
  return value.split(".").length === 4;
}

/** The registry: kinds in the order they were registered; an id counts once. */
export class SecretKinds {
  private readonly kinds: SecretKind[] = [];

  register(kind: SecretKind): void {
    if (!/^[a-z0-9][a-z0-9._-]*$/u.test(kind.id))
      throw new Error(`The id of a secret kind is invalid: "${kind.id}"`);
    if (this.kinds.some((k) => k.id === kind.id))
      throw new Error(`The secret kind "${kind.id}" is registered twice`);
    this.kinds.push(kind);
  }

  list(): readonly SecretKind[] {
    return this.kinds;
  }

  /**
   * Counts every kind (also with 0) and lists values that cannot be read (`readable` says false) or are stored
   * without encryption.
   */
  async overview(
    locale: "en" | "de",
    readable: (purpose: string, value: string) => boolean,
  ): Promise<{ kinds: KindCount[]; issues: SecretIssue[] }> {
    const kinds: KindCount[] = [];
    const issues: SecretIssue[] = [];
    for (const kind of this.kinds) {
      const label = kind.label[locale];
      const where = kind.where?.[locale] ?? null;
      const count: KindCount = {
        id: kind.id,
        label,
        where,
        count: 0,
        unreadable: 0,
        unencrypted: 0,
        failed: false,
      };
      kinds.push(count);
      let values: StoredSecret[];
      try {
        values = await kind.list();
      } catch {
        count.failed = true;
        continue;
      }
      for (const v of values) {
        if (v.value === null || v.value === "") continue;
        const issue = (problem: SecretIssue["problem"]) =>
          issues.push({ kind: kind.id, label, ref: v.ref, title: v.title ?? null, problem, where });
        if (!isSealed(v.value)) {
          count.unencrypted++;
          issue("unencrypted");
          continue;
        }
        count.count++;
        if (!readable(v.purpose ?? kind.purpose, v.value)) {
          count.unreadable++;
          issue("unreadable");
        }
      }
    }
    return { kinds, issues };
  }
}

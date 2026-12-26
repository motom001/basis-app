import {
  Document,
  isMap,
  isScalar,
  isSeq,
  LineCounter,
  parseDocument,
  type Node,
  type Pair,
} from "yaml";
import type { Locale } from "../startup/texts.js";
import {
  checkSchema,
  REFERENCE_PATTERN,
  type FieldPath,
  type Finding,
  type SetupSchema,
} from "./schema.js";
import { setupFileText, type SetupFileTextKey, type SetupFileWording } from "./texts.js";

/**
 * The setup of an app as a file (#522, from Ablago, motom001/dms, server/src/einrichtung/einrichtungsdatei.ts): YAML,
 * or JSON, which is YAML too, checked against a JSON Schema the app publishes. The app keeps its own names for the
 * fields and says how the file becomes its plan; this part reads, checks, names line and field of what does not fit,
 * and writes the file with short comments. Writing and reading give the same file.
 *
 * No secrets: a password stands in the file at most as a reference to an environment variable (`reference`), and what
 * the schema does not know is refused, so a key has no place either.
 */

/** What does not fit in a file: line (from 1, when known), field such as `account.email` or `packages[1].id`, text. */
export interface SetupFileError {
  line: number | null;
  field: string;
  text: string;
}

export interface SetupFileResult<Plan> {
  /** Null when something does not fit. */
  plan: Plan | null;
  errors: SetupFileError[];
  /** What the person should know although the file fits, such as a part that no longer counts. */
  notes: string[];
}

type Raw = Record<string, unknown>;

/** A contradiction the schema cannot see. `at: "name"` points at the field's name instead of its value. */
export interface SetupFileProblem {
  path: FieldPath;
  text: string;
  at?: "value" | "name";
}

export interface SetupFileOptions<Plan> {
  /** Name of the app, for the texts. */
  app: string;
  schema: SetupSchema;
  /** The fields of a checked file as the app's plan. */
  toPlan(file: Raw): Plan;
  /** The plan as the fields of the file, in their order; without passwords. */
  toFile(plan: Plan): Raw;
  /** Contradictions between fields; runs only when the schema fits. */
  problems?: ((file: Raw, locale: Locale) => SetupFileProblem[]) | undefined;
  /**
   * Older forms of the file: gives the file in today's form. `renamed` says which first-level name of today stands
   * under which older one in the file, so that errors name what the person sees.
   */
  upgrade?:
    ((file: Raw, locale: Locale) => { file: Raw; renamed?: Raw; notes?: string[] }) | undefined;
  /** Comments: on top of the file (`head`) and above fields, by path such as `mail` or `optional.help-online`. */
  comments?: ((locale: Locale) => { head?: string[]; fields?: Record<string, string> }) | undefined;
  /** The app's own words for single messages, with the same placeholders; the others keep the shared wording. */
  wording?: ((locale: Locale) => SetupFileWording) | undefined;
  /** The example in the hint on passwords; without it `${PASSWORD}`. */
  referenceExample?: string | undefined;
  /** Without it 64 KB. */
  maxBytes?: number | undefined;
}

/** The field for a password: never the password itself, at most a reference to an environment variable. */
export const reference = (description?: string): SetupSchema => ({
  type: "string",
  pattern: REFERENCE_PATTERN,
  ...(description ? { description } : {}),
});

const isRaw = (value: unknown): value is Raw =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const fieldName = (path: FieldPath) =>
  path.map((p, i) => (typeof p === "number" ? `[${p}]` : i ? `.${p}` : p)).join("");

const pairOf = (node: unknown, name: string): Pair | undefined =>
  isMap(node)
    ? node.items.find((pair) => (isScalar(pair.key) ? pair.key.value : pair.key) === name)
    : undefined;

/** The line of a field: of its value or its name; when it is missing, of the section above. */
function lineOf(
  doc: Document.Parsed,
  lines: LineCounter,
  path: FieldPath,
  atName: boolean,
): number | null {
  let node = doc.contents as Node | null;
  let found = node;
  for (const [i, part] of path.entries()) {
    if (!node) break;
    let next: Node | null = null;
    if (isSeq(node) && typeof part === "number") next = (node.items[part] as Node) ?? null;
    else {
      const pair = pairOf(node, String(part));
      const name = atName && i === path.length - 1;
      if (pair) next = (name ? pair.key : (pair.value ?? pair.key)) as Node | null;
    }
    node = next;
    if (node) found = node;
  }
  const start = found?.range?.[0];
  return start === undefined ? null : lines.linePos(start).line;
}

export class SetupFile<Plan> {
  private readonly maxBytes: number;

  constructor(private readonly options: SetupFileOptions<Plan>) {
    this.maxBytes = options.maxBytes ?? 64 * 1024;
  }

  private text(
    locale: Locale,
    key: SetupFileTextKey,
    values?: Record<string, string | number>,
  ): string {
    return setupFileText(locale, key, values, this.options.wording?.(locale));
  }

  /** Reads a file; when something does not fit, no plan but the errors with line and field. */
  read(text: unknown, locale: Locale = "en"): SetupFileResult<Plan> {
    const t = (key: SetupFileTextKey, values?: Record<string, string | number>) =>
      this.text(locale, key, values);
    const refuse = (errors: SetupFileError[], notes: string[] = []) => ({
      plan: null,
      errors,
      notes,
    });
    const whole = (message: string, line: number | null = null) => ({
      line,
      field: t("file"),
      text: message,
    });
    if (typeof text !== "string" || !text.trim()) return refuse([whole(t("error.empty-file"))]);
    if (Buffer.byteLength(text) > this.maxBytes)
      return refuse([whole(t("error.too-large", { kb: Math.floor(this.maxBytes / 1024) }))]);

    const lines = new LineCounter();
    const doc = parseDocument(text, { lineCounter: lines, prettyErrors: true, uniqueKeys: true });
    if (doc.errors.length)
      return refuse(
        doc.errors.map((e) => {
          const first = e.message.split("\n")[0]!;
          const place = first.lastIndexOf(" at line ");
          const message = place === -1 ? first : first.slice(0, place);
          return whole(t("error.syntax", { message }), e.linePos?.[0].line ?? null);
        }),
      );

    let raw: unknown;
    try {
      // No aliases: a small file must not become a huge one.
      raw = doc.toJS({ maxAliasCount: 0 });
    } catch (e) {
      return refuse([whole(t("error.syntax", { message: (e as Error).message }))]);
    }
    let renamed: Raw = {};
    let notes: string[] = [];
    if (this.options.upgrade && isRaw(raw)) {
      const upgraded = this.options.upgrade({ ...raw }, locale);
      raw = upgraded.file;
      renamed = upgraded.renamed ?? {};
      notes = upgraded.notes ?? [];
    }

    const findings: Finding[] = [];
    checkSchema(raw, this.options.schema, [], findings);
    // Line and field as they stand in the file, also under an older name.
    const inFile = (path: FieldPath): FieldPath => {
      const old = path.length ? renamed[String(path[0])] : undefined;
      return typeof old === "string" ? [old, ...path.slice(1)] : path;
    };
    const error = (path: FieldPath, message: string, atName: boolean, missing = false) => {
      const at = inFile(path);
      return {
        line: missing ? lineOf(doc, lines, at.slice(0, -1), true) : lineOf(doc, lines, at, atName),
        field: fieldName(at) || t("file"),
        text: message,
      };
    };
    if (findings.length)
      return refuse(
        findings.map((f) =>
          error(f.path, this.message(f, locale), f.code === "unknown", f.code === "required"),
        ),
        notes,
      );
    const problems = this.options.problems?.(raw as Raw, locale) ?? [];
    if (problems.length)
      return refuse(
        problems.map((p) => error(p.path, p.text, p.at === "name")),
        notes,
      );
    return { plan: this.options.toPlan(raw as Raw), errors: [], notes };
  }

  private message(f: Finding, locale: Locale): string {
    return this.text(locale, `error.${f.code}`, {
      app: this.options.app,
      field: fieldName(f.path),
      example: this.options.referenceExample ?? "${PASSWORD}",
      ...(f.code === "type" && f.schema.type
        ? { expected: this.text(locale, `type.${f.schema.type}`) }
        : {}),
      ...f.values,
    });
  }

  /** Writes a plan as YAML with short comments. */
  write(plan: Plan, locale: Locale = "en"): string {
    const doc = new Document(this.options.toFile(plan));
    const comments = this.options.comments?.(locale) ?? {};
    if (comments.head?.length) doc.commentBefore = comments.head.map((l) => ` ${l}`).join("\n");
    for (const [path, text] of Object.entries(comments.fields ?? {})) {
      const parts = path.split(".");
      const name = parts.pop()!;
      const key = pairOf(parts.length ? doc.getIn(parts, true) : doc.contents, name)?.key;
      if (isScalar(key)) key.commentBefore = ` ${text}`;
    }
    return doc.toString({ lineWidth: 0 });
  }

  /** The published schema as a file, for editors and the manual. */
  schemaText(): string {
    return `${JSON.stringify(this.options.schema, null, 2)}\n`;
  }
}

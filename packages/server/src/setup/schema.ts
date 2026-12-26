/**
 * The part of JSON Schema (2020-12) a setup file needs: type, const, enum, pattern, lengths, ranges, fields, lists and
 * `if`/`then`/`else`. An app publishes the same schema for editors, so it stays plain JSON Schema.
 */
export interface SetupSchema {
  $schema?: string;
  $id?: string;
  title?: string;
  description?: string;
  type?: "object" | "array" | "string" | "integer" | "boolean";
  const?: unknown;
  enum?: readonly unknown[];
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  properties?: Record<string, SetupSchema>;
  required?: readonly string[];
  additionalProperties?: boolean | SetupSchema;
  propertyNames?: SetupSchema;
  items?: SetupSchema;
  maxItems?: number;
  if?: SetupSchema;
  then?: SetupSchema;
  else?: SetupSchema;
}

/** A reference to an environment variable in place of a password, such as `${MY_APP_MAIL_PASSWORD}`. */
export const REFERENCE_PATTERN = "^\\$\\{[A-Z][A-Z0-9_]{0,63}\\}$";
const REFERENCE = new RegExp(REFERENCE_PATTERN, "u");
export const isReference = (value: unknown): value is string =>
  typeof value === "string" && REFERENCE.test(value);

export const EMAIL_PATTERN = "^[^\\s@]+@[^\\s@]+$";
export const ADDRESS_PATTERN = "^https?://";

/** What does not fit, by its kind; the words come later (`file.ts`). */
export type FindingCode =
  | "const"
  | "enum"
  | "type"
  | "empty"
  | "long"
  | "reference"
  | "email"
  | "address"
  | "pattern"
  | "range"
  | "many"
  | "required"
  | "unknown";

export type FieldPath = ReadonlyArray<string | number>;

export interface Finding {
  path: FieldPath;
  code: FindingCode;
  values: Record<string, string | number>;
  /** The schema of the field, for the type it expects. */
  schema: SetupSchema;
}

function hasType(value: unknown, type: NonNullable<SetupSchema["type"]>): boolean {
  switch (type) {
    case "object":
      return value !== null && typeof value === "object" && !Array.isArray(value);
    case "array":
      return Array.isArray(value);
    case "integer":
      return Number.isInteger(value);
    default:
      return typeof value === type;
  }
}

const BY_PATTERN: Readonly<Record<string, FindingCode>> = {
  [REFERENCE_PATTERN]: "reference",
  [EMAIL_PATTERN]: "email",
  [ADDRESS_PATTERN]: "address",
};

const byPattern = (s: SetupSchema) => BY_PATTERN[s.pattern ?? ""] ?? "pattern";

function checkString(value: string, schema: SetupSchema, add: Add): void {
  if (schema.minLength !== undefined && value.length < schema.minLength)
    add(value ? byPattern(schema) : "empty");
  else if (schema.maxLength !== undefined && value.length > schema.maxLength)
    add("long", { max: schema.maxLength });
  else if (schema.pattern && !new RegExp(schema.pattern, "u").test(value)) add(byPattern(schema));
}

type Add = (code: FindingCode, values?: Record<string, string | number>) => void;

function nameFits(name: string, rule: SetupSchema | undefined): boolean {
  if (!rule) return true;
  if (rule.pattern && !new RegExp(rule.pattern, "u").test(name)) return false;
  return name.length <= (rule.maxLength ?? Infinity);
}

function checkObject(
  value: Record<string, unknown>,
  schema: SetupSchema,
  path: FieldPath,
  out: Finding[],
): void {
  for (const name of schema.required ?? [])
    if (!Object.hasOwn(value, name))
      out.push({ path: [...path, name], code: "required", values: {}, schema });
  for (const [name, inner] of Object.entries(value)) {
    const at = [...path, name];
    const known =
      schema.properties && Object.hasOwn(schema.properties, name) ? schema.properties[name] : null;
    if (known) {
      checkSchema(inner, known, at, out);
      continue;
    }
    const more = schema.additionalProperties;
    // Without a word on further fields a section with named fields takes only these: a typo must not get lost.
    if (more === false || (more === undefined && schema.properties))
      out.push({ path: at, code: "unknown", values: {}, schema });
    else if (!nameFits(name, schema.propertyNames))
      out.push({ path: at, code: "pattern", values: {}, schema });
    else if (typeof more === "object") checkSchema(inner, more, at, out);
  }
  if (schema.if) {
    const probe: Finding[] = [];
    checkSchema(value, schema.if, path, probe);
    const branch = probe.length ? schema.else : schema.then;
    if (branch) checkSchema(value, branch, path, out);
  }
}

/** Checks a value against the schema and adds what does not fit to `out`. */
export function checkSchema(
  value: unknown,
  schema: SetupSchema,
  path: FieldPath,
  out: Finding[],
): void {
  const add: Add = (code, values = {}) => out.push({ path, code, values, schema });
  if (schema.const !== undefined && value !== schema.const)
    return void add("const", { value: String(schema.const) });
  if (schema.enum && !schema.enum.includes(value))
    return void add("enum", { values: schema.enum.join(", ") });
  if (schema.type && !hasType(value, schema.type)) return void add("type");
  if (typeof value === "string") checkString(value, schema, add);
  if (
    typeof value === "number" &&
    (value < (schema.minimum ?? -Infinity) || value > (schema.maximum ?? Infinity))
  )
    add("range", { min: schema.minimum ?? "", max: schema.maximum ?? "" });
  if (Array.isArray(value)) {
    if (schema.maxItems !== undefined && value.length > schema.maxItems)
      add("many", { max: schema.maxItems });
    if (schema.items)
      for (const [i, item] of value.entries()) checkSchema(item, schema.items, [...path, i], out);
  } else if (value !== null && typeof value === "object" && isObjectSchema(schema))
    checkObject(value as Record<string, unknown>, schema, path, out);
}

const isObjectSchema = (s: SetupSchema) => s.type === "object";

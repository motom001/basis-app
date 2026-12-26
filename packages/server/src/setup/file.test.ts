import { describe, expect, it } from "vitest";
import {
  ADDRESS_PATTERN,
  EMAIL_PATTERN,
  SetupFile,
  isReference,
  reference,
  setupFileTexts,
  type SetupSchema,
} from "./index.js";

/** A made-up app: a pinboard with its own field names. */
interface Plan {
  board: string;
  account: { name: string; email: string; password?: string };
  use?: "home" | "work";
  company?: string;
  packages: Array<{ id: string; on: Record<string, boolean> }> | null;
  help: boolean;
  address: string | null;
}

const schema: SetupSchema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  type: "object",
  additionalProperties: false,
  required: ["pinboard-setup", "board", "account"],
  properties: {
    "pinboard-setup": { const: 1 },
    board: { type: "string", minLength: 1, maxLength: 30 },
    account: {
      type: "object",
      additionalProperties: false,
      properties: {
        name: { type: "string", maxLength: 100 },
        email: { type: "string", minLength: 3, pattern: EMAIL_PATTERN },
        password: reference(),
        protection: { enum: ["full", "password"] },
      },
      if: {
        type: "object",
        additionalProperties: true,
        required: ["protection"],
        properties: { protection: { const: "password" } },
      },
      else: { type: "object", required: ["email"] },
    },
    use: { enum: ["home", "work"] },
    company: { type: "string" },
    packages: {
      type: "array",
      maxItems: 3,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id"],
        properties: {
          id: { type: "string", pattern: "^[a-z][a-z-]*$" },
          on: {
            type: "object",
            propertyNames: { pattern: "^[a-z-]+$", maxLength: 10 },
            additionalProperties: { type: "boolean" },
          },
        },
      },
    },
    optional: {
      type: "object",
      additionalProperties: false,
      properties: {
        address: { type: "string", minLength: 1, pattern: ADDRESS_PATTERN },
        port: { type: "integer", minimum: 1, maximum: 65535 },
        "help-online": { type: "boolean" },
      },
    },
  },
};

type Raw = Record<string, any>;
const file = new SetupFile<Plan>({
  app: "Pinboard",
  schema,
  referenceExample: "${PINBOARD_PASSWORD}",
  toPlan: (f: Raw) => ({
    board: f.board,
    account: {
      name: f.account.name ?? "",
      email: f.account.email ?? "",
      ...(f.account.password ? { password: f.account.password } : {}),
    },
    ...(f.use ? { use: f.use } : {}),
    ...(f.company ? { company: f.company } : {}),
    packages: f.packages?.map((p: Raw) => ({ id: p.id, on: p.on ?? {} })) ?? null,
    help: f.optional?.["help-online"] === true,
    address: f.optional?.address ?? null,
  }),
  toFile: (p) => ({
    "pinboard-setup": 1,
    board: p.board,
    account: p.account,
    ...(p.use ? { use: p.use } : {}),
    ...(p.company ? { company: p.company } : {}),
    ...(p.packages ? { packages: p.packages } : {}),
    optional: {
      ...(p.address ? { address: p.address } : {}),
      ...(p.help ? { "help-online": true } : {}),
    },
  }),
  problems: (f) =>
    f.company && f.use !== "work"
      ? [{ path: ["company"], text: "A company needs “use: work”.", at: "name" }]
      : [],
  upgrade: (f) => {
    const notes: string[] = [];
    if ("guest" in f) {
      delete f.guest;
      notes.push("A guest is no longer set up here.");
    }
    if ("account" in f || !("admin" in f)) return { file: f, notes };
    const { admin, ...rest } = f;
    return { file: { ...rest, account: admin }, renamed: { account: "admin" }, notes };
  },
  comments: (locale) => ({
    head: [locale === "de" ? "Einrichtung der Pinnwand" : "Setup of the pinboard"],
    fields: { account: "Your account", "optional.help-online": "Opens the help online" },
  }),
});

const HEAD = "pinboard-setup: 1\nboard: Kitchen\naccount: { email: lena@example.org }\n";
const places = (text: string) => file.read(text).errors.map((e) => `${e.line} ${e.field}`);

describe("setup file: there and back", () => {
  const plan: Plan = {
    board: "Kitchen",
    account: { name: "Lena", email: "lena@example.org", password: "${PINBOARD_PASSWORD}" },
    use: "work",
    company: "Example Ltd",
    packages: [{ id: "weather", on: { daily: true } }],
    help: true,
    address: "https://pinboard.example.org",
  };

  it("gives the same plan and the same file", () => {
    for (const p of [plan, { ...plan, packages: null, help: false }, { ...plan, packages: [] }]) {
      const text = file.write(p);
      expect(file.read(text)).toEqual({ plan: p, errors: [], notes: [] });
      expect(file.write(file.read(text).plan!)).toBe(text);
    }
  });

  it("writes comments on top, above a section and above a field inside one", () => {
    const text = file.write(plan, "de");
    expect(text).toMatch(/^# Einrichtung der Pinnwand\n/u);
    expect(text).toMatch(/^# Your account\naccount:$/mu);
    expect(text).toMatch(/^ {2}# Opens the help online\n {2}help-online: true$/mu);
  });

  it("reads JSON, which is YAML too", () => {
    const text = JSON.stringify({
      "pinboard-setup": 1,
      board: "Büro",
      account: { email: "a@example.org" },
    });
    expect(file.read(text).plan?.board).toBe("Büro");
  });

  it("publishes the schema as it is", () => {
    expect(JSON.parse(file.schemaText())).toEqual(schema);
    expect(file.schemaText().endsWith("}\n")).toBe(true);
  });
});

describe("setup file: what does not fit", () => {
  it("names line and field, all at once", () => {
    const text = [
      "pinboard-setup: 1",
      'board: ""',
      "account:",
      "  name: Lena",
      "packages:",
      "  - id: weather",
      "  - name: No id",
      "optional:",
      "  address: ftp://nas",
      "  port: 70000",
      "  help-online: maybe",
      "use: garden",
    ].join("\n");
    expect(places(text)).toEqual([
      "2 board",
      "3 account.email",
      "7 packages[1].id",
      "7 packages[1].name",
      "9 optional.address",
      "10 optional.port",
      "11 optional.help-online",
      "12 use",
    ]);
    expect(file.read(text).errors.map((e) => e.text)).toEqual([
      "Must not be empty.",
      "Missing. This field is required.",
      "Missing. This field is required.",
      "Unknown field. A typo, or from a newer version of Pinboard?",
      "The address must start with http:// or https://.",
      "Allowed is 1 to 65535.",
      "Expected is true or false.",
      "Allowed are: home, work.",
    ]);
    expect(file.read(text, "de").errors[7]?.text).toBe("Erlaubt sind: home, work.");
  });

  it("refuses a password in plain, and takes a reference", () => {
    const text = (p: string) =>
      `pinboard-setup: 1\nboard: X\naccount:\n  email: a@example.org\n  password: ${p}\n`;
    const [error] = file.read(text("secret123")).errors;
    expect([error?.line, error?.field]).toEqual([5, "account.password"]);
    expect(error?.text).toContain("${PINBOARD_PASSWORD}");
    expect(error?.text).not.toContain("secret123");
    expect(file.read(text("${PINBOARD_PASSWORD}")).errors).toEqual([]);
    expect(isReference("${PINBOARD_PASSWORD}")).toBe(true);
    expect(isReference("$PASSWORD")).toBe(false);
  });

  it("checks conditions, lists, names of free fields and an e-mail address", () => {
    expect(
      file.read("pinboard-setup: 1\nboard: X\naccount: { protection: password }\n").errors,
    ).toEqual([]);
    expect(file.read(HEAD.replace("lena@example.org", "x")).errors[0]?.text).toBe(
      "Not a valid e-mail address.",
    );
    const four = "packages: [{ id: a }, { id: b }, { id: c }, { id: d }]\n";
    expect(file.read(HEAD + four).errors[0]?.text).toBe("At most 3 entries.");
    expect(places(`${HEAD}packages:\n  - id: a\n    on:\n      Daily: true\n`)).toEqual([
      "7 packages[0].on.Daily",
    ]);
    expect(places(`${HEAD}packages:\n  - id: a\n    on:\n      daily: 1\n`)).toEqual([
      "7 packages[0].on.daily",
    ]);
  });

  it("does not take a name every object has for a known field", () => {
    expect(places(`${HEAD}constructor: 1\n`)).toEqual(["4 constructor"]);
    expect(places("pinboard-setup: 1\nboard: X\n")).toEqual(["1 account"]);
  });

  it("explains a wrong version, broken YAML, doubled fields, an empty and a huge file", () => {
    expect(file.read(HEAD.replace(": 1", ": 2")).errors[0]?.text).toContain("“pinboard-setup: 1”");
    const broken = file.read("pinboard-setup: 1\nboard: [X\naccount:\n").errors[0]!;
    expect(broken.field).toBe("File");
    expect(broken.line).toBeGreaterThanOrEqual(2);
    expect(broken.text).toMatch(/^Not valid YAML: /u);
    expect(broken.text).not.toMatch(/ at line /u);
    expect(file.read(`${HEAD}board: Y\n`).errors[0]?.text).toMatch(/YAML/u);
    expect(file.read("  ").errors[0]).toEqual({
      line: null,
      field: "File",
      text: "The file is empty.",
    });
    expect(file.read(null, "de").errors[0]?.field).toBe("Datei");
    expect(file.read("x".repeat(64 * 1024 + 1)).errors[0]?.text).toContain("64 KB");
    expect(file.read("just text").errors[0]?.text).toBe("Expected is a section with fields.");
  });

  it("does not follow aliases, so a small file cannot become a huge one", () => {
    expect(file.read("a: &a [x, x]\nb: [*a, *a]\n").errors[0]?.text).toMatch(/YAML/u);
  });

  it("asks the app for contradictions once the schema fits", () => {
    expect(places(`${HEAD}company: Example Ltd\n`)).toEqual(["4 company"]);
    expect(places(`${HEAD}company: Example Ltd\nuse: work\n`)).toEqual([]);
  });
});

describe("setup file: older forms", () => {
  it("reads them, with notes, and names errors as they stand in the file", () => {
    const old = "pinboard-setup: 1\nboard: X\nadmin:\n  email: a@example.org\nguest: Jonas\n";
    const read = file.read(old);
    expect(read.plan?.account.email).toBe("a@example.org");
    expect(read.notes).toEqual(["A guest is no longer set up here."]);
    expect(places(old.replace("a@example.org", "none"))).toEqual(["4 admin.email"]);
  });
});

it("has the same texts in both languages", () => {
  expect(Object.keys(setupFileTexts.de)).toEqual(Object.keys(setupFileTexts.en));
});

describe("an app's own wording", () => {
  it("replaces the messages it names and keeps the others", () => {
    const own = new SetupFile<null>({
      app: "Pinboard",
      schema,
      toPlan: () => null,
      toFile: () => ({}),
      wording: (locale) =>
        locale === "de"
          ? { "error.const": "Format {value} von {app} erwartet.", "type.object": "ein Kapitel" }
          : {},
    });
    const texts = (locale: "de" | "en") =>
      own
        .read("pinboard-setup: 2\nboard: ''\naccount: x\n", locale)
        .errors.map((error) => error.text);
    expect(texts("de")).toEqual([
      "Format 1 von Pinboard erwartet.",
      "Darf nicht leer sein.",
      "Erwartet wird ein Kapitel.",
    ]);
    expect(texts("en")[0]).toBe("Unknown version. This Pinboard reads “pinboard-setup: 1”.");
  });
});

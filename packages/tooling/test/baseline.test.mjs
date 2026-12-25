import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BASELINE_FILE,
  baselineOf,
  compare,
  countRules,
  knipFindings,
  oxlintFindings,
  risen,
} from "../baseline.mjs";

const finding = (file, rule, line = 1) => ({ file, rule, line, message: rule ?? "broken" });

describe("reading reports", () => {
  it("names oxlint's rules like the configuration does", () => {
    const [found, broken] = oxlintFindings({
      diagnostics: [
        {
          message: "Unexpected var",
          code: "eslint(no-var)",
          filename: "src\\a.ts",
          labels: [{ span: { line: 3 } }],
        },
        { message: "Unexpected token", filename: "src/b.ts", labels: [] },
      ],
    });
    expect(found).toEqual({
      file: "src/a.ts",
      rule: "eslint/no-var",
      line: 3,
      message: "Unexpected var",
    });
    expect(broken.rule).toBeNull();
  });

  it("lists knip's exports by name, but never unused files or packages", () => {
    const found = knipFindings({
      issues: [
        {
          file: "src/a.ts",
          exports: [{ name: "old", line: 7 }],
          duplicates: [[{ name: "a", line: 1 }, { name: "b" }]],
          files: [],
          unlisted: [{ name: "left-pad" }],
        },
      ],
    });
    expect(found.map((f) => f.rule)).toEqual(["exports:old", "duplicates:a = b", null]);
    expect(found[0].line).toBe(7);
  });
});

describe("comparing", () => {
  const listed = { "a.ts": { "eslint/no-var": 2 } };

  it("lets listed findings pass and shows new ones", () => {
    const same = [finding("a.ts", "eslint/no-var"), finding("a.ts", "eslint/no-var", 2)];
    expect(compare(same, listed)).toEqual({ added: [], gone: [] });
    const more = [...same, finding("a.ts", "eslint/no-var", 3), finding("b.ts", "eslint/eqeqeq")];
    expect(compare(more, listed).added).toHaveLength(4);
  });

  it("wants a fixed finding out of the baseline", () => {
    expect(compare([finding("a.ts", "eslint/no-var")], listed).gone).toEqual([
      { file: "a.ts", rule: "eslint/no-var", count: 1 },
    ]);
  });

  it("never lets a finding without a rule pass", () => {
    expect(baselineOf([finding("a.ts", null)])).toEqual({});
    expect(compare([finding("a.ts", null)], {}).added).toHaveLength(1);
  });

  it("writes the baseline sorted, so its diff stays small", () => {
    const b = baselineOf([finding("b.ts", "z"), finding("a.ts", "y"), finding("a.ts", "x")]);
    expect(JSON.stringify(b)).toBe('{"a.ts":{"x":1,"y":1},"b.ts":{"z":1}}');
  });
});

describe("the count never rises", () => {
  const base = { oxlint: { "a.ts": { "eslint/no-var": 2 } } };

  it("lets entries move to another file, but not grow", () => {
    const moved = { oxlint: { "b.ts": { "eslint/no-var": 2 } } };
    expect(risen("oxlint", base, moved)).toEqual([]);
    const grown = { oxlint: { "a.ts": { "eslint/no-var": 2 }, "b.ts": { "eslint/no-var": 1 } } };
    expect(risen("oxlint", base, grown)).toEqual([{ rule: "eslint/no-var", before: 2, now: 3 }]);
  });

  it("counts knip's names by kind", () => {
    expect(countRules({ "a.ts": { "exports:a": 1, "exports:b": 1, "types:T": 1 } })).toEqual({
      exports: 2,
      types: 1,
    });
  });

  it("lets a new rule start with a reason, once", () => {
    const start = { oxlint: { "a.ts": { "eslint/no-var": 2, "eslint/complexity": 5 } } };
    expect(risen("oxlint", base, start)).toHaveLength(1);
    const raised = { "oxlint eslint/complexity": "New limit of 20 (#1)" };
    expect(risen("oxlint", base, { ...start, raised })).toEqual([]);
    const later = { raised, oxlint: { "a.ts": { "eslint/no-var": 2, "eslint/complexity": 6 } } };
    expect(risen("oxlint", { ...start, raised }, later)).toHaveLength(1);
  });

  it("takes the first baseline as the starting point", () => {
    expect(risen("oxlint", null, base)).toEqual([]);
  });
});

describe("the command", () => {
  const script = fileURLToPath(new URL("../baseline.mjs", import.meta.url));
  let dir;
  const git = (...args) =>
    execFileSync(
      "git",
      [
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.org",
        "-c",
        "commit.gpgsign=false",
      ].concat(args),
      { cwd: dir },
    );
  const report = (...lines) =>
    writeFileSync(
      join(dir, "report.json"),
      JSON.stringify({
        diagnostics: lines.map((line) => ({
          message: "Unexpected var",
          code: "eslint(no-var)",
          filename: "a.ts",
          labels: [{ span: { line } }],
        })),
      }),
    );
  const call = (command, ...args) =>
    spawnSync(process.execPath, [script, command, "oxlint", "--report", "report.json", ...args], {
      cwd: dir,
      encoding: "utf8",
      env: { ...process.env, GITHUB_ACTIONS: "true" },
    });

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "baseline-"));
    mkdirSync(join(dir, ".github"));
    git("init", "-q");
    report(1, 2);
    expect(call("write").status).toBe(0);
    git("add", BASELINE_FILE);
    git("commit", "-qm", "base");
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("passes with the same findings and fails at the line of a new one", () => {
    expect(call("check", "--base", "HEAD").status).toBe(0);
    report(1, 2, 9);
    const result = call("check", "--base", "HEAD");
    expect(result.status).toBe(1);
    expect(result.stdout).toContain(
      "::error file=a.ts,line=9,title=oxlint eslint/no-var::Unexpected var",
    );
  });

  it("does not accept a new finding that was simply listed", () => {
    report(1, 2, 9);
    call("write");
    expect(call("check").status).toBe(0);
    const result = call("check", "--base", "HEAD");
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("2 → 3");
  });

  it("fails until a fixed finding is taken out, then passes", () => {
    report(1);
    expect(call("check", "--base", "HEAD").stdout).toContain("npx basis-baseline write oxlint");
    call("write");
    expect(call("check", "--base", "HEAD").status).toBe(0);
    expect(JSON.parse(readFileSync(join(dir, BASELINE_FILE), "utf8"))).toEqual({
      oxlint: { "a.ts": { "eslint/no-var": 1 } },
    });
  });

  it("fails instead of passing when the report or the base is missing", () => {
    expect(call("check", "--base", "0000000").status).not.toBe(0);
    writeFileSync(join(dir, "report.json"), "");
    expect(call("check").status).not.toBe(0);
  });
});

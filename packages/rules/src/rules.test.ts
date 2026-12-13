import { describe, expect, it } from "vitest";
import { evaluate, inPath, parseRuleSet, type RuleSet, type Tests } from "./index.js";

type R = "R";
interface Context {
  app: string;
  tool: string;
}
const TESTS: Tests<Context> = {
  app: (value, c) => c.app === value,
  tool: (value, c) => inPath(value, c.tool),
};

const DOCKER: RuleSet<R> = {
  standard: { R: false },
  rules: [
    {
      id: "r1",
      name: "containers",
      when: [{ kind: "tool", value: "docker.containers" }],
      does: { R: "grant" },
    },
    {
      id: "r2",
      name: "logs only for claude",
      when: [
        { kind: "tool", value: "docker.containers.logs" },
        { kind: "app", value: "claude", not: true },
      ],
      does: { R: "deny" },
      stop: true,
    },
    {
      id: "r3",
      name: "claude reads all",
      when: [{ kind: "app", value: "claude" }],
      does: { R: "grant" },
    },
  ],
};
const run = (set: RuleSet<R>, app: string, tool: string) => evaluate(set, { app, tool }, TESTS);

describe("rules from top to bottom (ADR 0003)", () => {
  it("starts with the standard and lets a matching rule grant", () => {
    const trace = run(DOCKER, "other", "docker.containers.list");
    expect(trace.result.R).toBe(true);
    expect(trace.steps.map((s) => s.matched)).toEqual(["yes", "yes", "no", "no"]);
    expect(trace.steps[1]!.sets).toEqual({ R: true });
  });

  it("stops after a matching rule with stop and marks the rest as skipped", () => {
    const trace = run(DOCKER, "other", "docker.containers.logs");
    expect(trace.result.R).toBe(false);
    expect(trace.steps.map((s) => s.matched)).toEqual(["yes", "yes", "yes", "skipped"]);
  });

  it("negates a condition with not", () => {
    const trace = run(DOCKER, "claude", "docker.containers.logs");
    expect(trace.steps[2]!.matched).toBe("no");
    expect(trace.result.R).toBe(true);
  });

  it("matches a group by its path, not by a shared beginning of the name", () => {
    expect(inPath("docker.con", "docker.containers.list")).toBe(false);
    expect(inPath("docker.containers", "docker.containers.list")).toBe(true);
    expect(inPath("docker.containers.list", "docker.containers.list")).toBe(true);
  });

  it("applies only what a rule with an unknown condition takes away", () => {
    const set: RuleSet<R> = {
      standard: { R: true },
      rules: [
        { id: "a", name: "night", when: [{ kind: "time", value: "22-06" }], does: { R: "deny" } },
        {
          id: "b",
          name: "grant",
          when: [{ kind: "time", value: "22-06" }],
          does: { R: "grant" },
          stop: true,
        },
      ],
    };
    const trace = run(set, "x", "docker.images.list");
    expect(trace.result.R).toBe(false);
    expect(trace.steps.map((s) => s.matched)).toEqual(["yes", "unknown", "unknown"]);
    expect(trace.steps[2]!.sets).toEqual({});
  });

  it("does not take a kind of condition from the prototype", () => {
    const set: RuleSet<R> = {
      standard: { R: false },
      rules: [
        { id: "a", name: "x", when: [{ kind: "toString", value: "" }], does: { R: "grant" } },
      ],
    };
    expect(run(set, "x", "y").result.R).toBe(false);
  });

  it("lets a rule without conditions always match and one without marks leave the right", () => {
    const set: RuleSet<R> = {
      standard: { R: true },
      rules: [{ id: "a", name: "keep", when: [], does: {} }],
    };
    const trace = run(set, "x", "y");
    expect(trace.steps[1]!.matched).toBe("yes");
    expect(trace.result.R).toBe(true);
  });
});

describe("parseRuleSet", () => {
  it("takes a valid set and drops empty optional fields", () => {
    const parsed = parseRuleSet(
      {
        standard: { R: true },
        rules: [
          {
            id: "a",
            name: "n",
            when: [{ kind: "app", value: "x", not: false }],
            does: { R: "deny" },
            stop: false,
          },
        ],
      },
      ["R"],
    );
    expect(parsed).toEqual({
      standard: { R: true },
      rules: [{ id: "a", name: "n", when: [{ kind: "app", value: "x" }], does: { R: "deny" } }],
    });
  });

  it("refuses unknown rights, missing standards, duplicate ids and bad marks", () => {
    expect(parseRuleSet({ standard: {}, rules: [] }, ["R"])).toBeNull();
    expect(
      parseRuleSet(
        { standard: { R: true }, rules: [{ id: "a", name: "", when: [], does: { C: "grant" } }] },
        ["R"],
      ),
    ).toBeNull();
    expect(
      parseRuleSet(
        { standard: { R: true }, rules: [{ id: "a", name: "", when: [], does: { R: "maybe" } }] },
        ["R"],
      ),
    ).toBeNull();
    const rule = { id: "a", name: "", when: [], does: {} };
    expect(parseRuleSet({ standard: { R: true }, rules: [rule, rule] }, ["R"])).toBeNull();
    expect(parseRuleSet("nope", ["R"])).toBeNull();
  });
});

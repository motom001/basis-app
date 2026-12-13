import { describe, expect, it } from "vitest";
import { HOME_TESTS, evaluate, type HomeRight, type RuleSet } from "./engine.js";
import { demoSystems } from "./demo.js";

const docker = demoSystems(true).find((s) => s.name === "docker")!.rules;
const run = (set: RuleSet<HomeRight>, app: string, tool: string) =>
  evaluate(set, { app, tool }, HOME_TESTS);

describe("rules from top to bottom (ADR 0003)", () => {
  it("starts with the standard and lets a matching rule grant", () => {
    const trace = run(docker, "demo-other", "docker.containers.list");
    expect(trace.result.R).toBe(true);
    expect(trace.steps.map((s) => s.matched)).toEqual(["yes", "yes", "no", "no"]);
    expect(trace.steps[1]!.sets).toEqual({ R: true });
  });

  it("stops after a matching rule with Stop and marks the rest as not checked", () => {
    const trace = run(docker, "demo-other", "docker.containers.logs");
    expect(trace.result.R).toBe(false);
    expect(trace.steps.map((s) => s.matched)).toEqual(["yes", "yes", "yes", "skipped"]);
  });

  it("negates a condition with not", () => {
    const trace = run(docker, "demo-claude", "docker.containers.logs");
    expect(trace.steps[2]!.matched).toBe("no");
    expect(trace.result.R).toBe(true);
  });

  it("matches a group by its path, not by a shared prefix of the name", () => {
    const set: RuleSet<HomeRight> = {
      standard: { R: false },
      rules: [
        { id: "a", name: "a", when: [{ kind: "tool", value: "docker.con" }], does: { R: "grant" } },
      ],
    };
    expect(run(set, "x", "docker.containers.list").result.R).toBe(false);
    expect(run(set, "x", "docker.con.list").result.R).toBe(true);
  });

  it("applies only the ✗ of a rule with an unknown condition, so it never grants more", () => {
    const set: RuleSet<HomeRight> = {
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

  it("lets a rule without conditions always match and “–” leave the right", () => {
    const set: RuleSet<HomeRight> = {
      standard: { R: true },
      rules: [{ id: "a", name: "keep", when: [], does: {} }],
    };
    const trace = run(set, "x", "y");
    expect(trace.steps[1]!.matched).toBe("yes");
    expect(trace.result.R).toBe(true);
  });
});

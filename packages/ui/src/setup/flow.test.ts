import { describe, expect, it, vi } from "vitest";
import { SetupFlow, SKIPPED, SUMMARY, type SetupFlowOptions } from "./flow.js";

type Step = "name" | "account" | "extras";
type Stage = "create" | "mail" | "extras";
interface Answers {
  name: string;
  token?: string;
}

function memory() {
  const kept = new Map<string, string>();
  return {
    kept,
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  };
}

function make(
  more: Partial<SetupFlowOptions<Answers, Step, Stage, { password: string }>> = {},
  work: Partial<Record<Stage, () => Promise<string | void>>> = {},
) {
  const storage = memory();
  const options: SetupFlowOptions<Answers, Step, Stage, { password: string }> = {
    empty: () => ({ name: "" }),
    noSecrets: () => ({ password: "" }),
    steps: () => ["name", "account", "extras"],
    stages: [
      { id: "create", steps: ["account", "name"], run: work.create ?? (async () => {}) },
      { id: "mail", steps: ["extras"], run: work.mail ?? (async () => SKIPPED) },
      { id: "extras", run: work.extras ?? (async () => "one hint") },
    ],
    interruptedText: () => "cut off",
    storage,
    storageKey: "setup",
    ...more,
  };
  return { flow: new SetupFlow(options), storage, options };
}

describe("collecting", () => {
  it("goes through the steps to the summary, and back to before the first", () => {
    const { flow } = make();
    expect(flow.get().view).toBe("name");
    flow.next("name");
    flow.next("account");
    expect(flow.notVisited()).toEqual(["extras"]);
    flow.next("extras");
    expect(flow.get().view).toBe(SUMMARY);
    expect(flow.back(SUMMARY)).toBe(true);
    expect(flow.get().view).toBe("extras");
    flow.back("extras");
    flow.back("account");
    expect(flow.back("name")).toBe(false);
  });

  it("after a change goes to what does not fit, then back to the summary", () => {
    const { flow } = make();
    for (const s of ["name", "account", "extras"] as const) flow.next(s);
    flow.setProblems({ extras: ["Mail server missing"], name: ["Too long"] });
    expect(flow.firstOpen()).toBe("name");
    flow.change("name");
    flow.next("name");
    expect(flow.get().view).toBe("extras");
    expect(flow.get().problems).toEqual({ extras: ["Mail server missing"] });
    flow.next("extras");
    expect(flow.get().view).toBe(SUMMARY);
  });

  it("asks for a step again when another answer changed what it offers", () => {
    const { flow } = make();
    for (const s of ["name", "account", "extras"] as const) flow.next(s);
    flow.change("name");
    flow.reopen("extras");
    expect(flow.notVisited()).toEqual(["extras"]);
    flow.next("name");
    expect(flow.get().view).toBe("extras");
  });

  it("leaves out steps this setup does not have", () => {
    const { flow } = make({ steps: () => ["name", "extras"] });
    flow.next("name");
    expect(flow.get().view).toBe("extras");
    expect(flow.stepOf("create")).toBe("name");
  });

  it("takes answers from a file and shows what it leaves open", () => {
    const { flow } = make();
    flow.setSecrets({ password: "typed before" });
    flow.load({ name: "From the file" }, ["name", "extras"]);
    expect(flow.secrets.password).toBe("");
    expect(flow.firstOpen()).toBe("account");
    flow.open(flow.firstOpen());
    flow.next("account");
    expect(flow.get().view).toBe(SUMMARY);
  });
});

describe("a long stage", () => {
  it("reports how far it is, until it ends", async () => {
    let report: (p: { text: string; value?: number; max?: number }) => void = () => {};
    let end: () => void = () => {};
    const { flow } = make({
      stages: [
        {
          id: "create",
          run: (r) => {
            report = r;
            return new Promise<void>((done) => void (end = done));
          },
        },
      ],
    });
    const running = flow.run();
    report({ text: "Package 2 of 3", value: 1, max: 3 });
    expect(flow.get().run?.stages.create).toEqual({
      state: "running",
      progress: { text: "Package 2 of 3", value: 1, max: 3 },
    });
    end();
    await running;
    report({ text: "too late" });
    expect(flow.get().run?.stages.create).toEqual({ state: "done" });
  });

  it("does not show stages without an answer from the start, and asks again after a change", async () => {
    const mail = vi.fn(async () => {});
    const { flow } = make({
      stages: [
        { id: "create", steps: ["account"], run: async () => {} },
        { id: "mail", steps: ["name"], chosen: (a) => a.name === "Mail", run: mail },
        { id: "extras", steps: ["extras"], run: () => Promise.reject(new Error("no")) },
      ],
    });
    const running = flow.run();
    expect(flow.get().run?.stages.mail.state).toBe("skipped");
    await running;
    expect(mail).not.toHaveBeenCalled();
    flow.answer((a) => ({ ...a, name: "Mail" }));
    flow.changeStage("extras");
    flow.next("name");
    await vi.waitFor(() => expect(mail).toHaveBeenCalledOnce());
  });
});

describe("a reload", () => {
  it("keeps the answers, but nothing secret", () => {
    const { flow, options, storage } = make({
      keep: (a) => ({ name: a.name }),
    });
    flow.answer((a) => ({ ...a, name: "Kitchen", token: "token-1" }));
    flow.setSecrets({ password: "correct horse" });
    flow.next("name");
    expect(storage.kept.get("setup")).not.toMatch(/token-1|correct horse/u);
    const again = new SetupFlow(options);
    expect(again.get()).toMatchObject({ answers: { name: "Kitchen" }, view: "account" });
    again.clear();
    expect(storage.kept.size).toBe(0);
    expect(again.get().view).toBe("name");
  });

  it("starts anew when the kept answers cannot be read", () => {
    const storage = memory();
    storage.setItem("setup", "{ broken");
    expect(make({ storage }).flow.get().answers).toEqual({ name: "" });
    storage.setItem("setup", JSON.stringify({ answers: { old: true } }));
    expect(make({ storage, revive: () => null }).flow.get().answers).toEqual({ name: "" });
  });

  it("marks the stage it cut off, and lets it be tried again", async () => {
    const { flow, options, storage } = make({}, { create: () => new Promise(() => {}) });
    void flow.run();
    expect(flow.get().run?.stages.create.state).toBe("running");
    const create = vi.fn(async () => {});
    const again = new SetupFlow({
      ...options,
      storage,
      stages: [{ id: "create", run: create }, ...options.stages.slice(1)],
    });
    expect(again.get().run).toMatchObject({
      running: false,
      stages: { create: { state: "failed", message: "cut off" }, mail: { state: "waiting" } },
    });
    await again.run();
    expect(create).toHaveBeenCalledOnce();
    expect(again.get().run?.finished).toBe(true);
  });

  it("works without storage", () => {
    const { flow } = make({
      storage: {
        getItem: () => {
          throw new Error("no storage");
        },
        setItem: () => {
          throw new Error("no storage");
        },
        removeItem: () => {
          throw new Error("no storage");
        },
      },
    });
    flow.next("name");
    expect(flow.get().view).toBe("account");
    flow.clear();
    expect(flow.get().view).toBe("name");
  });
});

describe("setting up", () => {
  it("runs the stages in order, once, and says what came of them", async () => {
    const afterRun = vi.fn(async () => {
      throw new Error("not important");
    });
    const create = vi.fn(async () => {});
    const { flow } = make({ afterRun }, { create });
    await Promise.all([flow.run(), flow.run()]);
    expect(create).toHaveBeenCalledOnce();
    expect(flow.get().run).toEqual({
      running: false,
      finished: true,
      stages: {
        create: { state: "done" },
        mail: { state: "skipped" },
        extras: { state: "done", message: "one hint" },
      },
    });
    expect(afterRun).toHaveBeenCalledOnce();
    await flow.run();
    expect(create).toHaveBeenCalledOnce();
  });

  it("stops at an error; before anything exists a change goes back to collecting", async () => {
    const extras = vi.fn(async () => {});
    const { flow } = make({}, { create: () => Promise.reject(new Error("Taken")), extras });
    await flow.run();
    expect(flow.get().run?.stages.create).toEqual({ state: "failed", message: "Taken" });
    expect(extras).not.toHaveBeenCalled();
    flow.changeStage("create");
    expect(flow.get()).toMatchObject({ run: null, view: "account", changing: null });
  });

  it("leads a change through the step it reopened before the run goes on", async () => {
    let works = false;
    const mail = vi.fn(async () => {
      if (!works) throw new Error("No answer");
    });
    const { flow } = make({}, { mail });
    for (const s of ["name", "account", "extras"] as const) flow.next(s);
    await flow.run();
    flow.changeStage("mail");
    flow.reopen("account");
    flow.next("extras");
    expect(flow.get()).toMatchObject({ changing: "account", view: "account" });
    expect(flow.get().run?.stages.mail.state).toBe("failed"); // nothing goes on yet
    flow.back("account"); // to the answer that reopened it, then to the run
    expect(flow.get()).toMatchObject({ changing: "extras", view: "extras" });
    flow.back("extras");
    expect(flow.get().changing).toBeNull();
    flow.changeStage("mail");
    flow.next("extras");
    works = true;
    flow.next("account");
    await vi.waitFor(() => expect(flow.get().run?.finished).toBe(true));
    expect(flow.get()).toMatchObject({ changing: null, changed: [], reopened: [] });
    expect(mail).toHaveBeenCalledTimes(2);
  });

  it("afterwards changes one answer and goes on where it stopped", async () => {
    const create = vi.fn(async () => {});
    let works = false;
    const mail = vi.fn(async () => {
      if (!works) throw new Error("No answer");
    });
    const { flow } = make({}, { create, mail });
    await flow.run();
    flow.changeStage("extras"); // no step belongs to it
    expect(flow.get().changing).toBeNull();
    flow.changeStage("mail");
    expect(flow.get().changing).toBe("extras");
    expect(flow.back("extras")).toBe(true); // back to the list, nothing changed
    expect(flow.get().run?.stages.mail.state).toBe("failed");
    flow.changeStage("mail");
    works = true;
    flow.next("extras");
    await vi.waitFor(() => expect(flow.get().run?.finished).toBe(true));
    expect(create).toHaveBeenCalledOnce();
    expect(mail).toHaveBeenCalledTimes(2);
  });

  it("does only what is left when the answers are gone", async () => {
    const create = vi.fn(async () => {});
    const extras = vi.fn(async () => {});
    const { flow } = make({}, { create, extras });
    await flow.resume(["extras"]);
    expect(create).not.toHaveBeenCalled();
    expect(extras).toHaveBeenCalledOnce();
  });

  it("words an error as the app wants it", async () => {
    const { flow } = make(
      { errorText: () => "In plain words" },
      { create: () => Promise.reject(new Error("E42")) },
    );
    await flow.run();
    expect(flow.get().run?.stages.create.message).toBe("In plain words");
  });
});

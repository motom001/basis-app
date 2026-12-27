/**
 * The course of an app's setup (#524, from Ablago, motom001/dms, web/src/assistent): collect the answers first, show
 * them in a summary, and only "Set up now" makes anything, stage by stage. Without React; `useSetup` reads it.
 *
 * - The answers live in memory and, through `keep`, in `storage` (sessionStorage), so a reload loses nothing. Secrets
 *   belong into `secrets`, which never leaves memory.
 * - "Next" goes to the next step; after "Change" in the summary or a loaded file to the next step that does not fit or
 *   was not looked at yet, else back to the summary.
 * - When a stage fails, everything done stays. "Try again" goes on there; "Change" opens the step it depends on. Every
 *   stage checks for itself whether its work is already there, so nothing is made twice.
 */

export const SUMMARY = "summary";

export type StageState = "waiting" | "running" | "done" | "skipped" | "failed";

/** How far a running stage is; only what really happened, never an estimate. */
export interface StageProgress {
  /** "Package 5 of 27: Basis is being installed". */
  text: string;
  /** Done so far, of `max`; without them the bar only shows that something happens. */
  value?: number;
  max?: number;
}

export interface StageStatus {
  state: StageState;
  /** While it runs, when the stage reports it. */
  progress?: StageProgress;
  /** Why it failed, or what the person should know although it worked. */
  message?: string;
}

export interface RunStatus<Stage extends string> {
  stages: Record<Stage, StageStatus>;
  running: boolean;
  /** Everything is through: the page at the end shows. */
  finished: boolean;
}

export interface SetupState<Answers, Step extends string, Stage extends string> {
  answers: Answers;
  view: Step | typeof SUMMARY;
  /** Steps left with "Next" at least once. */
  visited: Step[];
  /** "Next" looks for what is still open instead of just going on. */
  toSummary: boolean;
  /** What does not fit, by step. */
  problems: Partial<Record<Step, string[]>>;
  /** Since "Set up now". */
  run: RunStatus<Stage> | null;
  /** A step that is changed while the run waits after an error. */
  changing: Step | null;
  /** Steps this change already went through, when it leads through more than one. */
  changed: Step[];
  /** Steps another answer changed, until somebody looks at them again. */
  reopened: Step[];
}

export interface SetupStage<Step extends string, Stage extends string, Answers = unknown> {
  id: Stage;
  /** The steps it depends on; "Change" after an error opens the first one that shows. */
  steps?: readonly Step[];
  /**
   * False when the answers leave nothing to do here: the stage then does not show, not even before the run gets there.
   * Without it only `run` knows.
   */
  chosen?(answers: Answers): boolean;
  /**
   * Does the work; `"skipped"` when nothing was chosen, a text for a hint. Throws when it does not work. A long one
   * calls `report` whenever it is further.
   */
  run(report: (progress: StageProgress) => void): Promise<string | void>;
}

/** What a stage returns when nothing was chosen for it. */
export const SKIPPED = "skipped";

export interface SetupFlowOptions<Answers, Step extends string, Stage extends string, Secrets> {
  empty(): Answers;
  noSecrets(): Secrets;
  /** The steps of this setup in their order; may depend on where the app runs. */
  steps(): readonly Step[];
  stages: ReadonlyArray<SetupStage<Step, Stage, Answers>>;
  /**
   * The first stage that makes something. Until it is done nothing exists yet, so "Change" goes back to collecting.
   * Without it the first of `stages`.
   */
  commits?: Stage;
  /** Words for an error of a stage; without it its message. */
  errorText?(error: unknown): string;
  /** The message of a stage a reload cut off. */
  interruptedText(): string;
  /** After the last stage, before the page at the end shows; an error in it holds nothing up. */
  afterRun?(run: RunStatus<Stage>): Promise<void>;
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
  /** Name in `storage`. */
  storageKey: string;
  /** The answers as they may be kept in the browser, without anything secret. */
  keep?(answers: Answers): Answers;
  /** Kept answers in today's form; null forgets them. */
  revive?(kept: unknown): Answers | null;
}

export class SetupFlow<Answers, Step extends string, Stage extends string, Secrets = object> {
  private hidden: Secrets;
  private state: SetupState<Answers, Step, Stage>;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly options: SetupFlowOptions<Answers, Step, Stage, Secrets>) {
    this.hidden = options.noSecrets();
    this.state = this.restore() ?? this.start();
  }

  private start(answers = this.options.empty()): SetupState<Answers, Step, Stage> {
    return {
      answers,
      view: this.options.steps()[0] ?? SUMMARY,
      visited: [],
      toSummary: false,
      problems: {},
      run: null,
      changing: null,
      changed: [],
      reopened: [],
    };
  }

  private restore(): SetupState<Answers, Step, Stage> | null {
    try {
      const text = this.options.storage?.getItem(this.options.storageKey);
      if (!text) return null;
      const kept = JSON.parse(text) as Partial<SetupState<Answers, Step, Stage>>;
      const answers = this.options.revive
        ? this.options.revive(kept.answers)
        : (kept.answers ?? null);
      if (answers === null) return null;
      const state = { ...this.start(answers), ...kept, answers };
      return { ...state, run: state.run && this.interrupted(state.run, answers) };
    } catch {
      return null; // a private window, or something else under this name
    }
  }

  /** After a reload: the running stage was cut off, and stages a newer version brought wait. */
  private interrupted(run: RunStatus<Stage>, answers: Answers): RunStatus<Stage> {
    const stages = this.waiting(answers);
    for (const { id } of this.options.stages) {
      const kept = run.stages[id];
      if (kept?.state === "running")
        stages[id] = { state: "failed", message: this.options.interruptedText() };
      else if (kept) stages[id] = kept;
    }
    return { stages, running: false, finished: run.finished };
  }

  private waiting(answers: Answers): Record<Stage, StageStatus> {
    return Object.fromEntries(
      this.options.stages.map((s) => [s.id, this.before(s, answers)]),
    ) as Record<Stage, StageStatus>;
  }

  /** A stage the run did not get to yet. */
  private before(stage: SetupStage<Step, Stage, Answers>, answers: Answers): StageStatus {
    return { state: stage.chosen?.(answers) === false ? "skipped" : "waiting" };
  }

  /** Passwords and the like: only in memory, never kept, never part of the state. */
  get secrets(): Readonly<Secrets> {
    return this.hidden;
  }

  setSecrets(change: Partial<Secrets>): void {
    this.hidden = { ...this.hidden, ...change };
  }

  readonly get = (): SetupState<Answers, Step, Stage> => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  private set(change: Partial<SetupState<Answers, Step, Stage>>): void {
    this.state = { ...this.state, ...change };
    const { storage, storageKey, keep } = this.options;
    try {
      const answers = keep ? keep(this.state.answers) : this.state.answers;
      storage?.setItem(storageKey, JSON.stringify({ ...this.state, answers }));
    } catch {
      // a full or private storage: then only in memory
    }
    for (const listener of this.listeners) listener();
  }

  /** Takes over what stands in a step, also while typing. */
  answer(change: (answers: Answers) => Answers): void {
    const answers = change(this.state.answers);
    if (answers !== this.state.answers) this.set({ answers });
  }

  setProblems(problems: Partial<Record<Step, string[]>>): void {
    this.set({ problems });
  }

  /** Opens a step, from the step bar. */
  open(view: Step | typeof SUMMARY): void {
    this.set({ view });
  }

  /** "Change" in the summary: afterwards back to it. */
  change(step: Step): void {
    this.set({ view: step, toSummary: true });
  }

  /** Another answer changed what this step offers: it counts as not looked at again, and the summary waits for it. */
  reopen(step: Step): void {
    if (!this.state.visited.includes(step)) return;
    this.set({
      visited: this.state.visited.filter((s) => s !== step),
      reopened: [...this.state.reopened, step],
    });
  }

  /** The first step that does not fit, else the first one not looked at yet, else the summary. */
  firstOpen(): Step | typeof SUMMARY {
    const { problems, visited } = this.state;
    const steps = this.options.steps();
    return (
      steps.find((s) => problems[s]?.length) ?? steps.find((s) => !visited.includes(s)) ?? SUMMARY
    );
  }

  /** Steps nobody looked at yet; "Set up now" waits for them. */
  notVisited(): Step[] {
    return this.options.steps().filter((s) => !this.state.visited.includes(s));
  }

  /**
   * "Next" in a step. During a run after an error: first through the steps this answer reopened, then on with the run,
   * with the changed answers.
   */
  next(from: Step): void {
    const { state } = this;
    const steps = this.options.steps();
    const visited = [...new Set([...state.visited, from])];
    const reopened = state.reopened.filter((s) => s !== from);
    const problems = { ...state.problems };
    delete problems[from];
    if (state.changing) {
      const changed = [...state.changed.filter((s) => s !== from), from];
      const open = steps.find((s) => reopened.includes(s));
      if (open) {
        this.set({ visited, reopened, problems, changing: open, changed, view: open });
        return;
      }
      this.set({
        visited,
        reopened,
        problems,
        changing: null,
        changed: [],
        run: state.run && changed.reduce((run, s) => this.again(run, s), state.run),
      });
      void this.run();
      return;
    }
    const view = state.toSummary
      ? steps.find((s) => s !== from && (problems[s]?.length || !visited.includes(s)))
      : steps[steps.indexOf(from) + 1];
    this.set({ visited, reopened, problems, view: view ?? SUMMARY });
  }

  /**
   * "Back". False in the first step: what comes before collecting is the app's. During a change after an error to the
   * step before in this change, from the first one to the run.
   */
  back(from: Step | typeof SUMMARY): boolean {
    if (this.state.changing) {
      const before = this.state.changed.at(-1);
      this.set({
        changing: before ?? null,
        changed: this.state.changed.slice(0, -1),
        ...(before ? { view: before } : {}),
      });
      return true;
    }
    const steps = this.options.steps();
    const at = from === SUMMARY ? steps.length : steps.indexOf(from);
    const before = steps[at - 1];
    if (!before) return false;
    this.set({ view: before });
    return true;
  }

  /** The stages that depend on a changed step wait again. */
  private again(run: RunStatus<Stage>, step: Step): RunStatus<Stage> {
    const stages = { ...run.stages };
    for (const s of this.options.stages)
      if (s.steps?.includes(step) && stages[s.id].state !== "done")
        stages[s.id] = this.before(s, this.state.answers);
    return { ...run, stages };
  }

  /** The step to change after a stage failed; null when no answer can help. */
  stepOf(stage: Stage): Step | null {
    const shown = this.options.steps();
    const of = this.options.stages.find((s) => s.id === stage)?.steps ?? [];
    return of.find((s) => shown.includes(s)) ?? null;
  }

  /** "Change" at a failed stage. */
  changeStage(stage: Stage): void {
    const step = this.stepOf(stage);
    const { run } = this.state;
    if (!step || !run || run.running) return;
    const commits = this.options.commits ?? this.options.stages[0]?.id;
    const made = commits !== undefined && run.stages[commits].state === "done";
    this.set(
      made
        ? { changing: step, changed: [], view: step }
        : { run: null, view: step, toSummary: true },
    );
  }

  private stage(id: Stage, status: StageStatus): void {
    const { run } = this.state;
    if (run) this.set({ run: { ...run, stages: { ...run.stages, [id]: status } } });
  }

  private errorText(error: unknown): string {
    if (this.options.errorText) return this.options.errorText(error);
    return error instanceof Error ? error.message : String(error);
  }

  /** "Set up now" and "Try again": the stages one after the other, up to the first that fails. */
  async run(): Promise<void> {
    if (this.state.run?.running || this.state.run?.finished) return;
    const stages = this.state.run?.stages ?? this.waiting(this.state.answers);
    this.set({ run: { stages, running: true, finished: false } });
    for (const { id, run } of this.options.stages) {
      const now = this.state.run?.stages[id].state;
      if (now === "done" || now === "skipped") continue;
      this.stage(id, { state: "running" });
      try {
        const message = await run((progress) => {
          // a late report must not bring a finished stage back
          if (this.state.run?.stages[id].state === "running")
            this.stage(id, { state: "running", progress });
        });
        this.stage(
          id,
          message === SKIPPED
            ? { state: "skipped" }
            : { state: "done", ...(message ? { message } : {}) },
        );
      } catch (error) {
        this.stage(id, { state: "failed", message: this.errorText(error) });
        this.endRun(false);
        return;
      }
      if (!this.state.run) return; // forgotten meanwhile
    }
    try {
      if (this.state.run) await this.options.afterRun?.(this.state.run);
    } catch {
      // only an extra; everything the person chose is set up
    }
    this.endRun(true);
  }

  private endRun(finished: boolean): void {
    if (this.state.run) this.set({ run: { ...this.state.run, running: false, finished } });
  }

  /**
   * Another browser, or the answers are gone, after the app was already created: only these stages are left, the others
   * count as skipped.
   */
  async resume(only: readonly Stage[]): Promise<void> {
    const stages = this.waiting(this.state.answers);
    for (const { id } of this.options.stages)
      if (!only.includes(id)) stages[id] = { state: "skipped" };
    this.set({ run: { stages, running: false, finished: false } });
    await this.run();
  }

  /** Answers from a file: `visited` are the steps it answers. Secrets are forgotten; the person types them. */
  load(answers: Answers, visited: readonly Step[]): void {
    this.hidden = this.options.noSecrets();
    this.set({ ...this.start(answers), visited: [...visited], toSummary: true });
  }

  /** Forgets everything, after the setup or when someone starts anew. */
  clear(): void {
    this.hidden = this.options.noSecrets();
    this.state = this.start();
    try {
      this.options.storage?.removeItem(this.options.storageKey);
    } catch {
      // nothing was kept
    }
    for (const listener of this.listeners) listener();
  }
}

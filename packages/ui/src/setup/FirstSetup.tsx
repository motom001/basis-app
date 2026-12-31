import { useEffect, useState, type ReactNode } from "react";
import type { StepBarStep } from "../parts/StepBar.js";
import { SetupFlow, SUMMARY } from "./flow.js";
import { SetupForm, SetupFrame, SetupRun, SetupSummaryPart, useSetup } from "./Setup.js";
import { AccountStep, LanguageStep, type AccountAnswers } from "./steps.js";
import { SETUP_TEXTS_DE, SETUP_TEXTS_EN, type SetupTexts } from "./texts.js";

/**
 * The first start every app of the family has (#665): language, your account, summary, and the person is signed in.
 * It talks to `firstSetupRoutes` of `@basis-app/server`, which leads every page here as long as nobody has set up the
 * app. An app with more to ask puts its own assistant together from the same parts and keeps the server's routes.
 */
export interface FirstSetupProps {
  /** The app's mark or name above everything. */
  readonly brand: ReactNode;
  /** Name of the answers in the browser, such as `pantry:setup`; the password is never kept. */
  readonly storageKey: string;
  /** The language at the beginning, `de` or `en`; default the browser's. */
  readonly language?: string | undefined;
  /** The setup is done and the person signed in, before they go on: save the chosen language here. */
  readonly onDone?: ((language: string) => Promise<unknown>) | undefined;
  /** Where to go afterwards; default `/`. */
  readonly home?: string | undefined;
  /** Default `/signin`. */
  readonly signIn?: string | undefined;
  /** The routes of `firstSetupRoutes`; default `/api/setup`. */
  readonly api?: string | undefined;
  /** Goes to another page; default loads it anew. */
  readonly go?: ((href: string) => void) | undefined;
  /** Other words of the app, per language. */
  readonly texts?: { readonly de?: SetupTexts; readonly en?: SetupTexts } | undefined;
}

type Step = "language" | "account";
interface Answers {
  language: string;
  account: AccountAnswers;
}
const STEPS: readonly Step[] = ["language", "account"];
const LANGUAGES = [
  { code: "en", name: "English" },
  { code: "de", name: "Deutsch" },
];
/** Of the server's password rule, until it has said its own. */
const MIN_LENGTH = 10;

const short = (language: string) => (language.toLowerCase().startsWith("de") ? "de" : "en");

export function FirstSetup({
  brand,
  storageKey,
  language: preset,
  onDone,
  home = "/",
  signIn = "/signin",
  api = "/api/setup",
  go = (href) => window.location.assign(href),
  texts,
}: FirstSetupProps) {
  const [closed, setClosed] = useState(false);
  /** The server refused an answer: only another one helps, not trying again. */
  const [refused, setRefused] = useState(false);
  const [minLength, setMinLength] = useState(MIN_LENGTH);
  const wordsOf = (language: string) =>
    short(language) === "de" ? (texts?.de ?? SETUP_TEXTS_DE) : (texts?.en ?? SETUP_TEXTS_EN);

  const [flow] = useState(() => {
    const made: SetupFlow<Answers, Step, "create", { password: string }> = new SetupFlow({
      empty: () => ({
        language: short(preset ?? navigator.language),
        account: { name: "", email: "" },
      }),
      noSecrets: () => ({ password: "" }),
      steps: () => STEPS,
      stages: [
        {
          id: "create",
          steps: ["account"],
          run: async () => {
            setRefused(false);
            const { language, account } = made.get().answers;
            const words = wordsOf(language);
            const { password } = made.secrets;
            if (!password) throw new Error(words.firstPasswordAgain);
            const answer = await fetch(api, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ ...account, password, locale: language }),
            }).catch(() => null);
            if (answer?.ok) return;
            const { error = "other" } = ((await answer?.json().catch(() => null)) ?? {}) as {
              error?: string;
            };
            if (error === "done") {
              setClosed(true);
              throw new Error(words.firstClosed);
            }
            setRefused(answer?.status === 422);
            const known: Readonly<Record<string, string>> = words.firstProblem;
            throw new Error(known[error] ?? words.firstProblem.other);
          },
        },
      ],
      interruptedText: () => wordsOf(made.get().answers.language).firstInterrupted,
      // An error in it holds nothing up: the language can be chosen again in "My account".
      afterRun: async () => void (await onDone?.(made.get().answers.language)),
      storage: window.sessionStorage,
      storageKey,
    });
    return made;
  });
  const { answers, view, visited, problems, run } = useSetup(flow);
  const words = wordsOf(answers.language);

  // Somebody may have set up the app since this page was opened; the server also knows its password rule.
  useEffect(() => {
    void fetch(api)
      .then((r) => r.json() as Promise<{ open: boolean; minLength: number }>)
      .then((s) => {
        if (s.minLength) setMinLength(s.minLength);
        if (s.open === false && !flow.get().run) setClosed(true);
      })
      .catch(() => {});
  }, [api, flow]);
  useEffect(() => {
    document.documentElement.lang = short(answers.language);
  }, [answers.language]);

  const labels = { language: words.language, account: words.account, [SUMMARY]: words.summary };
  const steps: StepBarStep[] = [...STEPS, SUMMARY as typeof SUMMARY].map((id) => {
    const before = STEPS.slice(0, id === SUMMARY ? STEPS.length : STEPS.indexOf(id));
    const reachable = !run && before.every((s) => visited.includes(s));
    return {
      id,
      label: labels[id],
      done: id !== SUMMARY && visited.includes(id),
      onOpen: reachable ? () => flow.open(id) : undefined,
      locked: words.firstLocked,
    };
  });
  const frame = { brand, steps, current: run ? SUMMARY : view, texts: words };
  const leave = (href: string) => {
    flow.clear();
    go(href);
  };

  if (closed)
    return (
      <SetupFrame {...frame} title={words.firstClosed} lead={words.firstClosedLead}>
        <SetupForm texts={words} nextLabel={words.firstSignIn} onNext={() => leave(signIn)} />
      </SetupFrame>
    );
  if (run?.finished)
    return (
      <SetupFrame {...frame} title={words.firstDone} lead={words.firstDoneLead}>
        <SetupForm texts={words} nextLabel={words.firstOpen} onNext={() => leave(home)} />
      </SetupFrame>
    );
  if (run) {
    const failed = run.stages.create.state === "failed";
    return (
      <SetupFrame
        {...frame}
        title={failed ? words.failed : words.running}
        lead={failed ? words.failedLead : words.runningLead}
      >
        <SetupRun
          texts={words}
          run={run}
          label={() => words.firstStage}
          onRetry={() => void flow.run()}
          onChange={(stage) => () => flow.changeStage(stage)}
          onlyChange={() => (refused ? words.change : undefined)}
        />
      </SetupFrame>
    );
  }
  if (view === "language")
    return (
      <SetupFrame
        {...frame}
        title={words.language}
        lead={words.firstLead}
        notice={<p className="ba-setup__problems">{words.first}</p>}
      >
        <LanguageStep
          texts={words}
          languages={LANGUAGES}
          value={answers.language}
          onNext={(language) => {
            flow.answer((a) => ({ ...a, language }));
            flow.next("language");
          }}
        />
      </SetupFrame>
    );
  if (view === "account")
    return (
      <SetupFrame {...frame} title={words.account} lead={words.accountLead}>
        <AccountStep
          texts={words}
          value={answers.account}
          password={flow.secrets.password}
          minLength={minLength}
          onType={(account) => flow.answer((a) => ({ ...a, account }))}
          onBack={() => void flow.back("account")}
          onNext={(password) => {
            flow.setSecrets({ password });
            flow.next("account");
          }}
        />
      </SetupFrame>
    );
  const open = flow.notVisited();
  const part = (step: Step) => ({
    texts: words,
    title: labels[step],
    problems: problems[step],
    onChange: () => flow.change(step),
  });
  return (
    <SetupFrame {...frame} title={words.summary} lead={words.summaryLead}>
      <SetupForm
        texts={words}
        onBack={() => void flow.back(SUMMARY)}
        nextLabel={words.setUp}
        disabled={open.length > 0}
        onNext={() => void flow.run()}
      >
        {open.length > 0 && <p>{words.notLooked(open.map((s) => labels[s]).join(", "))}</p>}
        <SetupSummaryPart {...part("language")}>
          <p>{LANGUAGES.find((l) => l.code === answers.language)?.name}</p>
        </SetupSummaryPart>
        <SetupSummaryPart {...part("account")}>
          <p>{[answers.account.name, answers.account.email].filter(Boolean).join(" · ")}</p>
        </SetupSummaryPart>
      </SetupForm>
    </SetupFrame>
  );
}

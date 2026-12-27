/**
 * The setup of an app (#524), to click through: the general steps of `@basis-app/ui` and one of the app's own ("How do you
 * use it?"). Nothing is set up; the code is on the page, and the mail server fails once to show what happens then.
 */
import { useState } from "react";
import {
  AccountStep,
  LanguageStep,
  SETUP_SUMMARY,
  SETUP_TEXTS_DE,
  SETUP_TEXTS_EN,
  SetupChoice,
  SetupCodeStep,
  SetupField,
  SetupFileButton,
  SetupFileErrors,
  SetupFlow,
  SetupForm,
  SetupFrame,
  SetupProblems,
  SetupRun,
  SetupSummaryPart,
  StartStep,
  useSetup,
  type StepBarStep,
} from "@basis-app/ui";
import type { Texts } from "@basis-app/workbench";

type Step = "home" | "account" | "use" | "mail";
type Stage = "create" | "use" | "mail";
interface Answers {
  home: string;
  account: { name: string; email: string };
  use: "alone" | "family" | null;
  mail: string;
}

const STEPS: readonly Step[] = ["home", "account", "use", "mail"];
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** Steps the stage "use" reports. */
const USE_PARTS = 5;
const DEMO_CODE = "K7QM-3XRA-PZ9F";

/** What the app does behind the page; here only a short wait. */
function demoFlow(t: Texts["t"]) {
  let mailTried = false;
  const flow: SetupFlow<Answers, Step, Stage, { password: string }> = new SetupFlow({
    empty: () => ({ home: "", account: { name: "", email: "" }, use: null, mail: "" }),
    noSecrets: () => ({ password: "" }),
    steps: () => STEPS,
    stages: [
      {
        id: "create",
        steps: ["account", "home"],
        run: async () => {
          await wait(700);
          if (!flow.secrets.password) throw new Error(t("showcase.setup.password-again"));
        },
      },
      {
        id: "use",
        steps: ["use"],
        run: async (report) => {
          for (let done = 0; done < USE_PARTS; done++) {
            const text = t("showcase.setup.use.progress", { nr: done + 1, of: USE_PARTS });
            report({ text, value: done, max: USE_PARTS });
            await wait(300);
          }
        },
      },
      {
        id: "mail",
        steps: ["mail"],
        chosen: (answers) => !!answers.mail,
        run: async () => {
          await wait(700);
          if (!mailTried) {
            mailTried = true;
            throw new Error(t("showcase.setup.mail.fails"));
          }
        },
      },
    ],
    interruptedText: () => t("showcase.setup.interrupted"),
    storage: window.sessionStorage,
    storageKey: "basis-app-showcase:setup",
  });
  return flow;
}

export function SetupDemo({
  texts,
  onLeave,
}: {
  readonly texts: Texts;
  readonly onLeave: () => void;
}) {
  const t = texts.t;
  const words = texts.language.startsWith("de") ? SETUP_TEXTS_DE : SETUP_TEXTS_EN;
  const [flow] = useState(() => demoFlow(t));
  const { answers, view, visited, problems, run, changing } = useSetup(flow);
  const [before, setBefore] = useState<"language" | "code" | "start" | null>(
    run || visited.length ? null : "language",
  );
  const [language, setLanguage] = useState(texts.language);
  const [fileErrors, setFileErrors] = useState<
    { line: number | null; field: string; text: string }[]
  >([]);

  const at = changing ?? view;
  const current = before ?? (run && !changing ? SETUP_SUMMARY : at);
  const back = (from: typeof view) => () => {
    if (!flow.back(from)) setBefore("start");
  };
  const lockedRun = run ? t("showcase.setup.locked.run") : undefined;
  const steps: StepBarStep[] = [
    {
      id: "language",
      label: words.language,
      done: before !== "language",
      onOpen: run ? undefined : () => setBefore("language"),
      locked: lockedRun,
    },
    {
      id: "code",
      label: t("showcase.setup.step.code"),
      done: before === "start" || !before,
      locked: t(
        before === "language" ? "showcase.setup.locked.language" : "showcase.setup.locked.code",
      ),
    },
    {
      id: "start",
      label: t("showcase.setup.step.start"),
      done: !before,
      onOpen: run || before ? undefined : () => setBefore("start"),
      locked: lockedRun ?? t("showcase.setup.locked.code-first"),
    },
    ...[...STEPS, SETUP_SUMMARY as typeof SETUP_SUMMARY].map((s) => ({
      id: s,
      label: s === SETUP_SUMMARY ? words.summary : t(`showcase.setup.step.${s}`),
      done: s !== SETUP_SUMMARY && visited.includes(s),
      onOpen: run || before ? undefined : () => flow.open(s),
      locked: lockedRun ?? t("showcase.setup.locked.start-first"),
    })),
  ];
  const frame = { brand: t("showcase.setup.brand"), steps, current, texts: words };

  if (before === "language")
    return (
      <SetupFrame {...frame} title={words.language} lead={words.languageLead}>
        <LanguageStep
          texts={words}
          languages={[
            { code: "en", name: "English" },
            { code: "de", name: "Deutsch" },
          ]}
          value={language}
          hint={t("showcase.setup.language.hint")}
          onNext={(l) => {
            setLanguage(l);
            setBefore("code");
          }}
        />
      </SetupFrame>
    );
  if (before === "code")
    return (
      <SetupFrame {...frame} title={words.code} lead={words.codeLead}>
        <SetupCodeStep
          texts={words}
          where={
            <p>
              {t("showcase.setup.code.where")} <code>{DEMO_CODE}</code>
            </p>
          }
          onBack={() => setBefore("language")}
          check={async (code) => {
            await wait(300);
            if (code.toUpperCase() !== DEMO_CODE) throw new Error(t("showcase.setup.code.wrong"));
            setBefore("start");
          }}
        />
      </SetupFrame>
    );
  if (before === "start")
    return (
      <SetupFrame
        {...frame}
        title={words.start}
        lead={words.startLead}
        aside={
          <SetupFileButton
            texts={words}
            onLoad={() =>
              setFileErrors([
                { line: 4, field: "account.email", text: t("showcase.setup.file.email") },
                { line: 9, field: "mail.server", text: t("showcase.setup.file.empty") },
              ])
            }
          />
        }
        notice={
          <SetupFileErrors texts={words} errors={fileErrors} onClose={() => setFileErrors([])} />
        }
      >
        <StartStep texts={words} onNew={() => setBefore(null)} onBackup={() => setBefore(null)} />
      </SetupFrame>
    );

  if (run?.finished)
    return (
      <SetupFrame
        {...frame}
        title={t("showcase.setup.done")}
        lead={t("showcase.setup.done.lead", { home: answers.home })}
      >
        <SetupForm
          texts={words}
          nextLabel={t("showcase.setup.leave")}
          onNext={() => {
            flow.clear();
            onLeave();
          }}
        />
      </SetupFrame>
    );
  if (run && !changing) {
    const failed = Object.values(run.stages).some((s) => s.state === "failed");
    return (
      <SetupFrame
        {...frame}
        title={failed ? words.failed : words.running}
        lead={failed ? words.failedLead : words.runningLead}
      >
        <SetupRun
          texts={words}
          run={run}
          label={(s) => t(`showcase.setup.stage.${s}`)}
          onRetry={() => void flow.run()}
          onChange={(s) => (flow.stepOf(s) ? () => flow.changeStage(s) : null)}
        />
      </SetupFrame>
    );
  }

  const form = { texts: words, changing: !!changing };
  switch (at) {
    case "home":
      return (
        <SetupFrame {...frame} title={t("showcase.setup.home")}>
          <SetupForm
            {...form}
            onBack={back("home")}
            disabled={!answers.home.trim()}
            onNext={() => flow.next("home")}
          >
            <SetupField label={t("showcase.setup.home.name")} hint={t("showcase.setup.home.hint")}>
              <input
                value={answers.home}
                maxLength={30}
                onChange={(e) => flow.answer((a) => ({ ...a, home: e.target.value }))}
              />
            </SetupField>
          </SetupForm>
        </SetupFrame>
      );
    case "account":
      return (
        <SetupFrame {...frame} title={words.account} lead={words.accountLead}>
          <AccountStep
            {...form}
            value={answers.account}
            password={flow.secrets.password}
            onType={(account) => flow.answer((a) => ({ ...a, account }))}
            onBack={back("account")}
            onNext={(password) => {
              flow.setSecrets({ password });
              flow.next("account");
            }}
          />
        </SetupFrame>
      );
    case "use":
      return (
        <SetupFrame {...frame} title={t("showcase.setup.use")}>
          <SetupForm
            {...form}
            onBack={back("use")}
            disabled={!answers.use}
            onNext={() => flow.next("use")}
          >
            <SetupChoice
              legend={t("showcase.setup.use")}
              hideLegend
              hint={t("showcase.setup.use.hint")}
              value={answers.use}
              onChange={(use) => flow.answer((a) => ({ ...a, use }))}
              options={(["alone", "family"] as const).map((value) => ({
                value,
                label: t(`showcase.setup.use.${value}`),
                text: t(`showcase.setup.use.${value}.text`),
              }))}
            />
          </SetupForm>
        </SetupFrame>
      );
    case "mail":
      return (
        <SetupFrame
          {...frame}
          title={t("showcase.setup.mail")}
          lead={t("showcase.setup.mail.lead")}
        >
          <SetupForm
            {...form}
            onBack={back("mail")}
            onNext={() => {
              if (/\s/u.test(answers.mail)) {
                flow.setProblems({ mail: [t("showcase.setup.mail.space")] });
                return;
              }
              flow.next("mail");
            }}
          >
            <SetupProblems texts={words} list={problems.mail} />
            <SetupField label={t("showcase.setup.mail.server")} hint="smtp.example.org">
              <input
                value={answers.mail}
                onChange={(e) => flow.answer((a) => ({ ...a, mail: e.target.value }))}
              />
            </SetupField>
          </SetupForm>
        </SetupFrame>
      );
    default: {
      const open = flow.notVisited();
      const part = (step: Step, title: string) => ({
        texts: words,
        title,
        problems: problems[step],
        onChange: () => flow.change(step),
      });
      return (
        <SetupFrame {...frame} title={words.summary} lead={words.summaryLead}>
          <SetupForm
            {...form}
            onBack={back(SETUP_SUMMARY)}
            nextLabel={words.setUp}
            disabled={open.length > 0}
            onNext={() => void flow.run()}
          >
            {open.length > 0 && (
              <p>{words.notLooked(open.map((s) => t(`showcase.setup.step.${s}`)).join(", "))}</p>
            )}
            <SetupSummaryPart {...part("home", t("showcase.setup.home"))}>
              <p>{answers.home}</p>
            </SetupSummaryPart>
            <SetupSummaryPart {...part("account", words.account)}>
              <p>{[answers.account.name, answers.account.email].filter(Boolean).join(" · ")}</p>
            </SetupSummaryPart>
            <SetupSummaryPart {...part("use", t("showcase.setup.use"))}>
              <p>{answers.use && t(`showcase.setup.use.${answers.use}`)}</p>
            </SetupSummaryPart>
            <SetupSummaryPart {...part("mail", t("showcase.setup.mail"))}>
              <p>{answers.mail || t("showcase.setup.mail.none")}</p>
            </SetupSummaryPart>
          </SetupForm>
        </SetupFrame>
      );
    }
  }
}

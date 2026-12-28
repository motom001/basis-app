# The first start of an app

**English** · [Deutsch](setup.de.md)

Whoever starts an app for the first time answers a few questions, sees everything once more in a summary, and only then presses "Set up now". Until then nothing exists, so nobody has to undo a mistake. `@basis-app/ui` brings the course, the page and the steps every app needs; you add your own.

![The summary in the showcase](images/setup-summary.png)

Click through it: [showcase](../../examples/showcase/README.md), Building blocks, "Open the setup". The code is in `examples/showcase/src/app/Setup.tsx`.

## The steps

| Step         | Block           | Notes                                                                                                                        |
| ------------ | --------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Language     | `LanguageStep`  | each language in its own name; switch the page when `onNext` comes                                                           |
| Setup code   | `SetupCodeStep` | leave it out when the server needs none ([server guide](server.md)); `where` tells people where your app shows the code      |
| Start        | `StartStep`     | set up new, or restore a backup on an empty app; leave it out when your app has no backup                                    |
| Your account | `AccountStep`   | checks length and repetition while typing and marks only the field that does not fit; `children` for more of your own fields |
| Your own     | `SetupForm`     | with `SetupField` for text and `SetupChoice` for one of a few                                                                |
| Summary      | `SetupForm`     | one `SetupSummaryPart` per step; its "Change" opens the step, and "Continue" comes straight back                             |

## How it behaves

- **Nothing is made before "Set up now".** Steps only collect. What a person did not look at yet (after loading a file, for example) is named in the summary (`flow.notVisited()`).
- **An answer that changes another step.** When a choice no longer fits after a change, drop it and call `flow.reopen(step)`: the step counts as not looked at, and the summary waits for it. During a change after an error, "Next" leads through that step first and only then goes on with the run.
- **Only another answer helps.** When trying again cannot work, such as a missing consent, give `SetupRun` an `onlyChange` that returns the words of the button for that stage: "Look at it and confirm" then stands alone, without "Try again".
- **Stages.** "Set up now" runs `stages` one after the other. When one fails, everything done stays: "Try again" goes on there, "Change" opens the step it depends on. A stage checks for itself whether its work is already there, so nothing is made twice.
- **Progress.** A long stage gets `report` and calls it whenever it is further: `report({ text: "Package 5 of 27: Basis is being installed", value: 4, max: 27 })`. `SetupRun` shows the text and a bar under the stage. Report what really happened, never an estimate; without `value` the bar only shows that something happens.
- **`chosen(answers)`** of a stage returns false when there is nothing to do for it. It then does not show at all, instead of disappearing when the run gets there.
- **`commits`** names the first stage that makes something. When a stage up to there fails, "Change" goes back to collecting; after it, the step opens on its own and then the run goes on.
- **A reload loses nothing** but secrets: answers go into `sessionStorage`, passwords (`flow.setSecrets`) never do. A stage that needs a password after a reload says so in its error, and "Change" leads to the account.
- **`keep`** takes out of the answers what must not be stored in the browser; **`revive`** brings answers of an older version into today's form, or drops them.
- **Locked steps say why.** Give `locked` in the step bar a sentence; a click on the step shows it. Without it the step is just pale.
- **Nothing jumps.** The card hangs at the top of the page and the room for the scrollbar is always kept, so an answer that opens more questions only adds something below. Every step begins at the top.
- **The buttons stay where they are.** "Back" and "Continue" are in the foot of the card, which stays at the bottom of the window while a step is longer. Your own steps without `SetupForm` use `StepActions` (back first, the way on last); it fills the same foot. A submit button there needs `form={id}` of its form.
- The focus goes to the title of each new step, results are announced, and on a phone only the current step shows its name.

## In code

```tsx
import {
  AccountStep,
  SETUP_SUMMARY,
  SetupFlow,
  SetupForm,
  SetupFrame,
  SetupRun,
  SetupSummaryPart,
  useSetup,
} from "@basis-app/ui";
import "@basis-app/ui/setup.css";

type Step = "account" | "mail";
type Stage = "create" | "mail";

const flow = new SetupFlow<Answers, Step, Stage, { password: string }>({
  empty: () => ({ account: { name: "", email: "" }, mail: "" }),
  noSecrets: () => ({ password: "" }),
  steps: () => ["account", "mail"],
  stages: [
    { id: "create", steps: ["account"], run: createAccount },
    {
      id: "mail",
      steps: ["mail"],
      chosen: (answers) => answers.mail !== "",
      run: saveMail,
    },
  ],
  interruptedText: () => "Cut off because the page was reloaded. Please try again.",
  storage: window.sessionStorage,
  storageKey: "my-app:setup",
});

function Setup() {
  const { answers, view, visited, run, changing } = useSetup(flow);
  const at = changing ?? view;
  if (run && !changing)
    return (
      <SetupFrame {...frame} title="Setting up …">
        <SetupRun
          run={run}
          label={(stage) => STAGE_NAMES[stage]}
          onRetry={() => void flow.run()}
          onChange={(stage) => (flow.stepOf(stage) ? () => flow.changeStage(stage) : null)}
        />
      </SetupFrame>
    );
  if (at === "account")
    return (
      <SetupFrame {...frame} title="Your account">
        <AccountStep
          value={answers.account}
          password={flow.secrets.password}
          onType={(account) => flow.answer((a) => ({ ...a, account }))}
          onNext={(password) => {
            flow.setSecrets({ password });
            flow.next("account");
          }}
        />
      </SetupFrame>
    );
  // … your own steps, and the summary at SETUP_SUMMARY
}
```

Texts of the blocks come as `SETUP_TEXTS_EN` and `SETUP_TEXTS_DE`; without `texts` they are English. Spread one and change single sentences to name your app or your folder.

![A stage that did not work](images/setup-failed.png)

![The account step in dark mode](images/setup-dark.png)

![The choice on a phone](images/setup-phone.png)

## A setup file

`SetupFileButton` hands your app the chosen file; send it to the server, which reads it, then `flow.load(answers, visited)` fills the steps (`visited` are those the file answers). Errors from the server go into `SetupFileErrors` with line and field. Passwords do not belong into the file.

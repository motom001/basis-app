# @basis-app/rules

Rights from rules (ADR 0003), after Ablago's folder-type rights: a **standard**, then **rules from top to bottom**. Each rule that holds sets its rights (`grant` or `deny`; a right it leaves out stays as it is), and a rule with `stop` ends the check. `evaluate` returns the result **and every step**, so a server decides with the same function a page shows as a test run.

```ts
import { evaluate, inPath, type RuleSet, type Tests } from "@basis-app/rules";

const tests: Tests<{ app: string; tool: string }> = {
  app: (value, c) => c.app === value,
  tool: (value, c) => inPath(value, c.tool),
};
const docker: RuleSet<"R"> = {
  standard: { R: false },
  rules: [
    {
      id: "r1",
      name: "Claude reads",
      when: [{ kind: "app", value: "claude" }],
      does: { R: "grant" },
    },
  ],
};
evaluate(docker, { app: "claude", tool: "docker.containers.list" }, tests).result.R; // true
```

- The app names its rights (CustosHome: `R`; Ablago: C, R, U, D, P) and its kinds of condition.
- A condition of a kind the app does not know makes a rule apply only what it takes away: it never grants more.
- `parseRuleSet(value, rights)` checks a rule set from a browser or a store and returns null if it does not fit.

## Automations as cards

For automations built from cards that read like sentences (`CardFlow` of `@basis-app/ui`), the part without a screen:

```ts
import { moveCard, sentenceParts } from "@basis-app/rules";

sentenceParts("Give {who} the task {text}.");
// [{ text: "Give " }, { value: "who" }, { text: " the task " }, { value: "text" }, { text: "." }]

moveCard({ do: ["a", "b"], else: [] }, { lane: "do", index: 0 }, { lane: "else", index: 0 });
// { do: ["b"], else: ["a"] }
```

- `sentenceParts` keeps the sentence whole in the language files, so each language orders its values as it needs them.
- `insertCard`, `removeCard`, `moveCard` and `duplicateCard` work on cards of any shape, never change what they were given, and leave everything as it is for a place that does not exist. The target position counts without the moved card.

No dependencies; runs in the browser and on the server.

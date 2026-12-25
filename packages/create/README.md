# @basis-app/create

Helps to start a new app of the family.

- **A placeholder logo** from the app's name and one colour ([guide](../../docs/guides/logo.md)):

  ```sh
  npx --package @basis-app/create basis-logo --name "Demo pantry" --colour "#2f6f4f" --out public
  ```

  In code: `logoFiles({ name, colour })`, `logoSvg(…)`, `logoPng(…, size)`, `socialPreview(…)` from `@basis-app/create/logo`.

No dependencies; Node 22.13 or later. Not on npm yet: the package is released together with the starter for a whole app (#355).

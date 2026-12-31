# Icons

The family uses the shapes of [Lucide](https://lucide.dev), and only those that are needed. An icon is as tall as the text beside it and takes its colour.

```tsx
import { Icon } from "@basis-app/ui";

<Icon name="archive" />;
```

## All of them

<!-- drawn: all-icons -->

- **An icon never stands alone.** Screen readers do not see it, so the word stands beside it, or the button gets an `aria-label`.
- **One meaning per icon,** the same in every app.
- **One is missing?** Add its name to `scripts/icons.mjs`, run the script and open a pull request ([how to contribute](../../../docs/guides/contribute.md)).

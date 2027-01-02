import { confirmingFetch } from "@basis-app/ui";

/**
 * The browser's fetch as the default of every `fetcher` option. One function for the whole module, never a new
 * arrow per render: hooks keep their request functions in `useCallback` with the fetcher as a dependency, and an
 * effect that loads on a changed request function would otherwise load again after every render, without end.
 *
 * Where the server wants the person to confirm or to sign in again, it asks in the window of the Workbench
 * (`ConfirmIdentity`) and sends the request once more.
 */
export const browserFetch: typeof fetch = confirmingFetch((input, init) => fetch(input, init));

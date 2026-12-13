/**
 * The browser's fetch as the default of every `fetcher` option. One function for the whole module, never a new
 * arrow per render: hooks keep their request functions in `useCallback` with the fetcher as a dependency, and an
 * effect that loads on a changed request function would otherwise load again after every render, without end.
 */
export const browserFetch: typeof fetch = (input, init) => fetch(input, init);

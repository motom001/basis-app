/**
 * The work area: where people work every day, next to the Workbench where the app is run. Call it what
 * fits your app ("app.work" in `texts.ts`); the Workbench keeps its name in every app.
 */
export const WORK = "/notes";

const PAGE = /^\/notes(?:\/[^/]+)?$/u;
export const isWorkPage = (pathname: string) => PAGE.test(pathname);

export const workHref = (id?: string) => (id === undefined ? WORK : `${WORK}/${id}`);

/** What is open on the right, from the address. */
export const workEntry = (pathname: string): string | undefined =>
  isWorkPage(pathname) ? pathname.split("/")[2] : undefined;

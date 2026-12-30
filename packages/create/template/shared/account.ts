/** Addresses of "My account" in the browser: `/account`, a group, or a group and its item. */
const PAGE = /^\/account(?:\/(?:account|security|interfaces|display|about)(?:\/[^/]+)?)?$/u;

/** The server's own pages below `/account` (notices after sign-in, second factor) are not among them. */
export const isAccountPage = (pathname: string) => PAGE.test(pathname);

export const accountHref = (group: string, item?: string) =>
  `/account/${group}${item ? `/${item}` : ""}`;

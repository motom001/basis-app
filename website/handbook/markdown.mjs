/**
 * Markdown of this repository as HTML for the handbook: the shared part of `@basis-app/tooling/website` with the
 * addresses of this repository.
 */
import { codeBlock, escape, plain, render as shared } from "@basis-app/tooling/website";

export { codeBlock, escape, plain };

const GITHUB = "https://github.com/motom001/basis-app";
const SHOWCASE = /^https:\/\/basis-app\.de\/showcase\//u;

/**
 * `file` is the place of the source in the repository, `pageAt(path, hash)` the address of a page of the
 * handbook made from that file, `image(path)` the address of a picture. Returns title, HTML and the headings.
 */
export const render = (source, { repository, root, ...options }) =>
  shared(source, {
    ...options,
    root: repository,
    github: GITHUB,
    link: (href) => (SHOWCASE.test(href) ? href.replace(SHOWCASE, `${root}showcase/`) : undefined),
  });

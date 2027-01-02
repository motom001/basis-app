export type Language = "de" | "en";
/** One value for each language. */
export type Both<T = string> = Readonly<Record<Language, T>>;

export declare const LANGUAGES: readonly ["de", "en"];
/** Legal notice and privacy policy for every website of the family. */
export declare const LEGAL: Readonly<Record<"notice" | "privacy", Both>>;

/** The way from one page to another; both are paths below the root of the website, a folder ends in "/". */
export declare function way(from: string, to: string): string;

export interface Link {
  /** A path below the root of the website, or a whole address. */
  readonly href: string;
  readonly text: string;
}

export interface WebsiteOptions {
  /** `id` names the picture for shared links on basis-app.de. */
  readonly app: { readonly id: string; readonly name: string };
  /** Where the website lives, with "/" at the end. */
  readonly address: string;
  /** The repository on GitHub, without "/" at the end. */
  readonly repository: string;
  /** The start page and the first page of the manual, as paths below the root. */
  readonly home: Both;
  readonly manual: Both;
  /** Default "logo.svg". */
  readonly logo?: string;
  /** Style sheets of every page, in order: tokens.css, web.css, manual.css, then the app's own. */
  readonly styles?: readonly string[];
  /** More pages in the header, between manual and source code, such as packages or a demo. */
  readonly navigation?: (lang: Language) => readonly (Link & { readonly id: string })[];
  /** More links in the footer, below the name of the app. */
  readonly links?: (lang: Language) => readonly Link[];
  /** Default "Apache-2.0". */
  readonly licence?: string;
  /** Only for a website that needs legal pages of its own. */
  readonly legal?: Readonly<Record<"notice" | "privacy", Both>>;
}

interface Where {
  readonly lang: Language;
  /** The page as a path below the root. */
  readonly path?: string;
  /** Put before every path instead of a relative way: for 404.html, and for the frame of the package catalogue. */
  readonly base?: string;
}
export interface HeaderOptions extends Where {
  /** This page in each language. */
  readonly languages: Both;
  /** The marked page of the header: "start", "manual" or an `id` of `navigation`. */
  readonly current?: string;
  /** A chip behind the name, for a part such as "Manual". */
  readonly part?: string;
  /** Parts of a long page, as a second row below the header. */
  readonly sections?: readonly { readonly id: string; readonly text: string }[];
}
export interface FooterOptions extends Where {
  /** HTML of the page's own, such as the licence of its icons. */
  readonly extra?: string;
}
export interface PageOptions extends HeaderOptions, FooterOptions {
  readonly path: string;
  readonly title: string;
  readonly description: string;
  /** The content, as HTML. */
  readonly main: string;
  readonly styles?: readonly string[];
  readonly scripts?: readonly string[];
  /** More for the head, as HTML. */
  readonly head?: string;
}

/** Head, header and footer of the family for one website. */
export declare function website(options: WebsiteOptions): {
  page(options: PageOptions): string;
  header(options: HeaderOptions): string;
  footer(options: FooterOptions): string;
};

export interface Heading {
  readonly id: string;
  readonly text: string;
  readonly depth: number;
}

export interface ManualPage {
  readonly id: string;
  /** The Markdown file in the repository without its ending: `docs/setup` stands for setup.md and setup.de.md. */
  readonly source: string;
  /** Where the page goes, such as `{ de: "de/manual/setup/", en: "en/manual/setup/" }`. */
  readonly path: Both;
  /** A shorter name for the navigation. Default: the title. */
  readonly name?: Both;
}

export interface ManualOptions {
  /** The folder of the repository. */
  readonly root: string;
  /** Its address on GitHub. */
  readonly repository: string;
  /** In the order people read them. */
  readonly pages: readonly ManualPage[];
  /** Where the pictures go, default "images/". */
  readonly images?: string;
  /** Takes over a piece of HTML in the Markdown; undefined leaves it to the default, which shows it as text. */
  readonly html?: (text: string) => string | undefined;
  /** Takes over the target of a link. */
  readonly link?: (href: string) => string | undefined;
}

export interface BuiltPage {
  readonly id: string;
  readonly lang: Language;
  readonly file: string;
  readonly path: string;
  readonly languages: Both;
  readonly title: string;
  readonly name: string;
  readonly description: string;
  readonly headings: readonly Heading[];
  /** The text alone. */
  readonly html: string;
  /** The text with navigation and the ways on, for `main` of `page`. */
  readonly main: string;
}

/** Throws when a page, link, heading or picture does not exist. Writes nothing. */
export declare function buildManual(options: ManualOptions): {
  readonly pages: readonly BuiltPage[];
  readonly pictures: readonly { readonly from: string; readonly to: string }[];
};

/** Width and height of a PNG, WebP or SVG; empty when the file does not say. */
export declare function sizeOf(file: string): { width?: number; height?: number };

export interface RenderOptions {
  readonly root: string;
  /** The source, as a path in the repository. */
  readonly file: string;
  readonly github: string;
  readonly lang: Language;
  /** The address of the page made from a file, or undefined when there is none. */
  readonly pageAt: (path: string, hash?: string) => string | undefined;
  readonly image: (path: string) => { src: string; width?: number; height?: number };
  /** What a screen reader says about code, tables and drawings. */
  readonly words?: { readonly code: string; readonly table: string; readonly drawing: string };
  readonly html?: (text: string) => string | undefined;
  readonly link?: (href: string) => string | undefined;
}
/** One file as HTML, for a website that puts its pages together itself. The first title is not part of the HTML. */
export declare function render(
  source: string,
  options: RenderOptions,
): { title: string; html: string; headings: Heading[] };

export declare function escape(text: unknown): string;
/** The words of a piece of HTML. */
export declare function plain(html: string): string;
/** The anchor GitHub gives a heading. */
export declare function anchorOf(text: string): string;
export declare function codeBlock(
  code: string,
  language: string | undefined,
  label: string,
): string;

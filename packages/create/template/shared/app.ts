/** What the app says about itself, in one place for the browser and the server. */
export const APP = {
  name: "{{name}}",
  /** Every setting from the environment starts with it: `{{prefix}}_PORT`, `{{prefix}}_DATA_DIR` … */
  prefix: "{{prefix}}",
  /** The app's one colour; the logo in `public/logo.svg` was made from it. */
  colour: "{{colour}}",
  /** Worked out from it by the starter: text on the colour, and both for dark mode. */
  colourInk: "{{colourInk}}",
  colourDark: "{{colourDark}}",
  colourDarkInk: "{{colourDarkInk}}",
  /** Where "Support the project" leads, at the bottom left of both places and in "About"; empty shows no link. */
  sponsor: "{{sponsor}}",
} as const;

/** What the page keeps in the browser (column widths, font size) starts with this. */
export const STORAGE_PREFIX = `${APP.prefix.toLowerCase()}:`;

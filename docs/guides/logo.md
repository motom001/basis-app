# A placeholder logo

**English** · [Deutsch](logo.de.md)

A new app has a face from day one: `basis-logo` makes a mark from the initials of its name and one colour. Later the real logo takes its place, and that is one file.

```sh
npx --package @basis-app/create basis-logo --name "Demo pantry" --colour "#2f6f4f" --out public
```

![Placeholder logos of four made-up apps, as mark, app icon and social preview](images/placeholder-logo.png)

| File in `public/`            | For                                                                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------------------ |
| **`logo.svg`**               | **The mark itself:** sign-in and account pages, the Workbench, the browser tab; follows light and dark |
| `favicon.ico`                | Browsers and tools that ask for `/favicon.ico` (16, 32 and 48 px)                                      |
| `icons/icon-192.png`, `-512` | The web app manifest: the icon on the home screen                                                      |
| `icons/maskable-512.png`     | The same for Android, which cuts out its own shape                                                     |
| `icons/apple-touch-icon.png` | The home screen of iPhone and iPad                                                                     |
| `social-preview.png`         | GitHub → Settings → General → Social preview, and links to the app (1280 × 640)                        |

Existing files stay unless `--force` is given. The letters are drawn as lines, so no font is needed. A name without a Latin letter or digit gets a ring.

## Put it into the app

The server reads `logo.svg` once and gives it to both places:

```ts
const logo = readFileSync("public/logo.svg", "utf8");

pageRoutes({ …, brand: { accent: "#2f6f4f", accentDark: "#5f917a", accentDarkInk: "#111111", logo } });
createWorkbenchServer({ …, brand: { primary: "#2f6f4f", logo } });
```

- `pageRoutes` shows the mark beside the app's name on every page of the server ([guide](server.md#8b-account-pages-without-the-workbench)). `accentDark` is the colour in dark mode; `onDark()` and `inkOn()` of `@basis-app/create/logo` work both out from the one colour.
- `createWorkbenchServer` fills the four built-in designs with the app's colour and mark, as long as nobody changed them. A logo that somebody uploads for a design wins.

## Replace it with the real logo

**Replace `public/logo.svg`** with your own: one square SVG, at most 64 KB, without scripts and outside references. A `<style>` with `@media (prefers-color-scheme: dark)` inside it is welcome. Sign-in pages, Workbench and browser tab show it after the next start.

Phones and GitHub take no SVG. When the real logo is there, export it over the pictures in the table above as well; until then they show the placeholder. `social-preview.png` is the exception: an app of the family takes [the shared picture](website-and-readme.md#picture-for-shared-links).

# Website and README

**English** · [Deutsch](website-and-readme.de.md)

Every app has both, and they have two jobs. This page says what belongs into which, and what makes a website and a README recognisable as part of the family. Use it when you start an app, and when you are not sure where a text belongs.

## Who reads what

|             | Website                                                             | README                                                                              |
| ----------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **For**     | people who want to get to know the app, install it and use it       | people who open the repository: developers, admins who look closer, programs        |
| **Answers** | What is it good for? How does it look? How do I get it? How do I …? | What is this repository? How does it run? Where is what? How do I change something? |
| **Tone**    | may be playful: pictures, colours, a story                          | sober and short, the same order everywhere                                          |
| **Holds**   | presentation, manual, demo, package catalogue                       | quick start, settings, structure, development, licence                              |
| **Changes** | when people meet something new                                      | with every change to what it describes, in the same pull request                    |

**Nothing stands in both at length.** The README links the manual instead of repeating it, and the website links the repository for everything technical. A sentence that explains a feature to its users belongs on the website.

## The README

`README.md` is English and `README.de.md` German (an app that began in German may keep `README.md` German and `README.en.md` English). Both have the same content and begin the same way:

1. **Name**, and the line to switch the language: `**English** · [Deutsch](README.de.md)`.
2. **The badges**, see below.
3. **One sentence that says what the app is and for whom.** It has to work on its own: GitHub, search engines, package indexes and AI assistants often show nothing else.
4. **The way to the website:** "Pictures, manual and how to install it: **website**. This page is the technical part." The website is linked before anything technical begins.
5. **Then the technical part:** state, quick start, settings, where is what, development, licence.

### Badges

The same three everywhere, in this order:

| Badge       | Answers                              | Leads to           |
| ----------- | ------------------------------------ | ------------------ |
| **Release** | How far is it, and is it alive?      | the latest release |
| **Licence** | May I use it, and under which terms? | the file `LICENSE` |
| **Support** | How can I give something back?       | GitHub Sponsors    |

```md
[![Release](https://img.shields.io/github/v/release/OWNER/REPO?label=Release)](https://github.com/OWNER/REPO/releases/latest)
[![Licence](https://img.shields.io/badge/Licence-Apache--2.0-blue)](LICENSE)
[![Support the project](https://img.shields.io/badge/Support-GitHub_Sponsors-ea4aaa?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/motom001)
```

- **OpenSSF Scorecard** follows as a fourth one, where the repository has it set up.
- A repository without releases of its own, or with several packages that count separately, leaves out **Release**.
- **No badge for the checks.** They look at `main`, where work goes on, and not at the release: a check that fails today would make a release look broken that passed all of them.
- **None for the manual or security either.** The manual is linked in the text, and GitHub shows the security policy beside the README.

## The website

The styles are `web.css` of `@basis-app/ui` ([classes](../../packages/ui/README.md#web-pages)); the model is [basis-app.de](https://basis-app.de/).

**Header, footer and manual are ready to use:** `@basis-app/tooling/website` builds them from the Markdown files of the app, and stops when a link leads nowhere ([how](../../packages/tooling/README.md#website-with-manual)). Only the start page is the app's own.

### Header

- **On the left the logo with the app's name**, a link to the start page. Where the page shows only a part of it, a chip behind the name says which, so that people know where they are: "Manual", "Packages", "Licences" (`ba-site-brand`, `ba-site-brand__part`).
- **On the right the navigation**, the same on every page, with the current page marked, and in every app in this order: **Website**, **Manual**, **Videos**, **Packages**, **Demo**, **Source code**. Website, manual and source code always stand in it, the others when the app has them; a demo is wished for, not required.
- **A sub-navigation**, where a page is long or has parts, looks like the one below "Website" on basis-app.de.
- **At the end, beside the navigation, `DE | EN`** (`ba-site-language`): the current language stands out, the other one leads to the same page, not to the start page.

#### Pages beside the apps

**A page that belongs to no app,** such as apt.basis-app.de, counts as a part of basis-app.de: logo, "Website", "Manual" and "Showcase" lead there, "Source code" to its own repository. The chip names the part, and its own pages and sections stand in the sub-navigation. The footer says "This page belongs to the basis-app family". Only basis-app.de itself lists the apps of the family in its footer. `website()` builds both with `part`.

### Manual

Whoever knows the manual of one app finds their way in the next. `buildManual` makes all of this; the app only says which page belongs to which area.

![A page of the manual](../screenshots/website/manual.png)

![The start page of a manual](../screenshots/website/manual-start.png)

- **It is called Manual,** in German "Handbuch", in every place. Not "Help", and not one word in the navigation and another on the page.
- **The areas have the same names everywhere,** in this order: **Getting to know**, **Install**, **Use**, **Manage**, **When something goes wrong**, **Contribute**. An app leaves out what it has no page for and adds none of its own. A manual for developers may have other areas, as that of basis-app.de has.
- **The start page** has a large search and a tile for each area with its most important pages. On a phone a tile shows only the area.
- **A bar stays at the top of every other page:** the areas and the search. On the left stand the pages of the open area, in a manual of up to 20 pages those of all areas, and on the right "On this page" with the headings. On a phone "Contents" and the search take the place of the bar.
- **Each topic has its own page,** not one long page for everything. The text uses the width of the screen, and a picture stands beside it.
- **The search** finds pages, headings and text, groups what it found by area, and leads to the exact place. The key <kbd>/</kbd> goes to it. Nothing that is typed leaves the browser.

#### Screenshots

A manual shows the app. Every page that explains something on a screen has at least one screenshot of it; a page about commands or ideas needs none.

- **Made with the demo data,** never with data of real people, and with the version the page describes. When the screen changes, the picture changes in the same pull request.
- **In the language of the page:** the German page shows the German interface.
- **With a description** (`![…](…)`) that says what is to be seen. A click opens the picture large.

#### Videos

An app may have short videos. They are a help on top: no app needs them, and nothing stands only in a video.

- **In the manual** a video stands where it helps: a picture that leads to the file, `[![What it shows](preview.webp)](https://…/film.mp4)`. On GitHub it stays a picture with a link. Only the preview is loaded with the page, the video when somebody starts it.
- **The overview of all videos** is [cdn.basis-app.de](https://cdn.basis-app.de/en/). An app with videos there puts **Videos** into its navigation, with a link to `https://cdn.basis-app.de/en/?app=<id>`.
- **They lie on webspace of ours,** not in the repository and not on a platform that watches visitors. Like screenshots they show demo data and are made anew when the app changes.
- **The app brings the script, basis-app records and uploads them** with every release, in German and English ([videos](videos.md)). Ablago has a web space and a recording of its own.

### Footer

The deep band (`ba-site-footer`) on every page: the app's name, the sentence about the family, manual, source code, licence, "Support the project", and always **legal notice** and **privacy policy**, in the language of the page. Both links lead to the pages of basis-app.de, which hold for all websites of the family; when a website needs a page of its own stands in [legal notice and privacy policy](legal-pages.md).

**The sentence about the family** is the same everywhere: "‹App› belongs to the [basis-app family](https://basis-app.de/en/)." The link leads to basis-app.de in the language of the page. It names no other app: which ones belong to the family stands on basis-app.de, and a list in every footer would get old.

### Picture for shared links

Whoever shares a link to an app, in a chat or on a social network, sends a picture along. It looks the same for the whole family: the logo on its own colour, the name, one sentence, the address of the app and "Part of the family basis-app.de".

![The picture of Ablago](../../website/social/pictures/ablago-en.png)

- **All pictures are made in basis-app** and published at one place, in English and German: `https://basis-app.de/social/<id>-en.png` and `…-de.png`. A new app gets its entry in [`website/social/pictures.mjs`](../../website/social/pictures.mjs) and its logo beside it; `node website/social/draw.mjs` draws the rest.
- **The website names its picture** in the head of each page, in the language of the page. It keeps no copy, so a new look reaches every website by itself:

  ```html
  <meta property="og:type" content="website" />
  <meta property="og:title" content="Title of the page" />
  <meta property="og:description" content="What the page is about" />
  <meta property="og:image" content="https://basis-app.de/social/ID-en.png" />
  <meta property="og:image:width" content="1280" />
  <meta property="og:image:height" content="640" />
  <meta name="twitter:card" content="summary_large_image" />
  ```

- **GitHub needs the English picture uploaded by hand:** Settings → General → Social preview → Edit → Upload an image, once for each repository people are sent to: that of the app, not those around it. When the picture changes, it is uploaded again. GitHub offers no way for programs.
- **A website may keep a picture made for it,** such as the start page of Ablago. The repository on GitHub shows the shared one all the same.

### Package catalogue

An app with packages shows them the same way as the others. `basis-registry website` makes the pages ([registry tools](../../packages/packages/README.md#registry-tools)); the app gives them its own header and footer through `website.frame`.

- **Find:** search, categories, and what is good for the start.
- **Compare:** each version with its date and the app version it needs.
- **Look at:** the page of a package is built alike everywhere: what it does, what it holds, its rights, what it goes with, its changes.
- **Take along:** every version can be downloaded, and several together as one file for an app without internet access.

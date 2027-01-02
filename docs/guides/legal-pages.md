# Legal notice and privacy policy

**English** · [Deutsch](legal-pages.de.md)

Every website of the family needs both. Data and texts are given, so nobody has to ask for them. Use this page when you build the website of an app, or when it starts to do something new, such as loading videos from elsewhere.

## The usual case: two links

The footer of every page links to the pages of basis-app.de. They hold for every website of the family that links there.

|         | Legal notice                                | Privacy policy                          |
| ------- | ------------------------------------------- | --------------------------------------- |
| German  | `https://basis-app.de/impressum.html`       | `https://basis-app.de/datenschutz.html` |
| English | `https://basis-app.de/en/legal-notice.html` | `https://basis-app.de/en/privacy.html`  |

The links are called "Legal notice" and "Privacy policy" (German "Impressum" and "Datenschutz"), lead to the language of the page and can be reached from everywhere without a detour.

**The privacy policy must be true for your website.** Look before you link:

- It is hosted by GitHub Pages.
- It sets no cookies and has no analytics.
- It loads nothing from elsewhere: no fonts, scripts, pictures or numbers from an interface, not even from GitHub. Only a video may come from `cdn.basis-app.de` or `cdn.ablago.app`, and only once somebody starts it.
- What people enter, in a demo for example, stays in their browser.

If one of these is not so, change the website first; most of it can be had from your own pages. Only if it has to stay, the website needs a privacy policy of its own.

## A page of its own

It makes sense when the website does more than stands above, or has a domain and mail addresses of its own. The page then takes its data and texts from [`legal.json`](../../website/legal.json), also published at `https://basis-app.de/legal.json`:

| Field                      | Holds                                                                                                   |
| -------------------------- | ------------------------------------------------------------------------------------------------------- |
| `operator`                 | name and address of the operator                                                                        |
| `mail`                     | addresses for contact, privacy and security; with a domain of its own the website names its own instead |
| `pages`, `sites`           | the two pages above, and websites they name                                                             |
| `notice`, `privacy`        | the standard texts as sections, each with `id`, `heading` and `html` in German and English              |
| `{address}`, `{contact}` … | in the texts: put in the data of the same name                                                          |
| `changed`                  | month of the last change                                                                                |

- **Take the sections as they are** and leave out what does not apply (`sites`, or `demo` without a demo).
- **Add a section for what the website does besides:** which provider gets which data, when, what for and where it sits. Correct `summary`, so that it does not promise too much.
- **Read the file when building,** so that a new address arrives by itself.

## The app itself

The two pages are for websites. An app runs at the home or office of whoever installed it, and that person is its operator. So no app shows Thomas's legal notice, and "About ‹app›" links to the website only. What an app does with its data stands in its manual on the page ["Run it safely"](../../AGENTS.md#operations-and-security).

## Changing something

Data and texts are changed in `website/legal.json` only, always in both languages and with a new `changed`. The German text is the binding one. Something missing for your website? Open an issue in basis-app. The texts follow the law as we understand it; no lawyer has checked them.

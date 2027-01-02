# Personas

**English** · [Deutsch](personas.de.md)

Every issue and every feature of {{name}} starts from one of these personas: who needs it, in which situation. They are made up; any likeness to real people is chance. Each persona has a label `persona:<key>` (`.github/labels.yml`) and an entry in the issue forms (`.github/ISSUE_TEMPLATE/`).

**This is a skeleton.** Replace every "…" with what is true for your app, and rename, add or drop personas until they fit. Three or four are enough. Change the labels, the forms and the German page along with them.

## Usual use

How much {{name}} holds and who uses it, so that everybody builds and checks for the same size. With the large case the app still answers within about a second.

|                                     | Ordinary | Large |
| ----------------------------------- | -------- | ----- |
| Entries of the main kind (_which?_) | …        | …     |
| People with an account              | …        | …     |
| Open at the same time               | …        | …     |

## Alex, uses the app · `persona:alex`

Alex uses {{name}} every day, on the phone and on a laptop. _Who is Alex, and in which situation does Alex open the app?_ …

- **Wants** …
- **Needs** clear pages in German and English, and …
- **Worries about** …
- **In Alex's words:** "…"

## Sam, the admin · `persona:sam`

Sam runs {{name}} at home or in a small office, on a small server behind a reverse proxy, and is careful, but no security expert.

- **Wants** to create and lock accounts, see what happens, and take access away at once. …
- **Needs** updates that do not break anything, a log, and a way back in when nobody can sign in. …
- **Worries about** opening the app to the internet, and …
- **In Sam's words:** "…"

## Dana, the developer · `persona:dana`

Dana builds and maintains {{name}} on the packages of [basis-app](https://github.com/motom001/basis-app).

- **Wants** to work on what is special about {{name}}, not on sign-in and settings pages.
- **Needs** fast checks, small pull requests and made-up data to test with. …
- **Worries about** …
- **In Dana's words:** "…"

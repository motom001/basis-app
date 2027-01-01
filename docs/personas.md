# Personas

**English** · [Deutsch](personas.de.md)

Every issue and every feature of basis-app starts from one of these personas: who needs it, in which situation. They are made up; any likeness to real people is chance. Each persona has a label `persona:<key>` (`.github/labels.yml`).

basis-app has two kinds of users. **Developers** build an app of the family (Ablago, CustosHome, DomusArca, DomusPagina, DomusVigil, DomusVox, laserlog) on top of the packages. **The people of an app** never see basis-app by name, but every sign-in page, consent screen and building block they meet comes from here. Personas of the apps themselves stay in the apps' docs; here they appear only as the people an app serves.

## Dana, the app developer · `persona:dana`

Dana builds or maintains one app of the family, in TypeScript on Node.js. Her server is already there: plain `node:http` in one app, Fastify in another, Preact or React in the browser.

- **Wants** accounts, sign-in, OAuth for AI connectors, rights and a log without writing them again, and without rebuilding her server around a framework.
- **Needs** a small, documented API, examples with made-up data, types, and updates through a new version instead of copied code.
- **Worries about** a package that pulls in heavy dependencies, forces a database, or breaks her app on a minor update.
- **In her words:** "I want to add sign-in in an afternoon and spend the rest of the week on my app."

## Sam, the admin of an app · `persona:sam`

Sam runs one app at home or in a small office, in a container on a NAS or a small server, behind a reverse proxy. Sam is not a security expert but is careful.

- **Wants** to create, change, lock and delete accounts, see who is signed in and which AI apps are connected, and take access away at once.
- **Needs** sign-in protection that holds off guessing without locking out the household, a log of who did what, and a documented way back in when nobody with admin rights can sign in.
- **Worries about** opening the app to the internet for an AI connector, and about an AI changing something without asking.
- **In Sam's words:** "If I connect Claude, I want to see what it may do, and I want to be asked before it changes anything."

## Lea, a person with an account · `persona:lea`

Lea uses an app every day. She signs in on her phone and her laptop and connects her AI assistant to it.

- **Wants** to sign in quickly and safely, set up a second factor with her authenticator app, see her sessions and connected apps, and end them.
- **Needs** clear pages in German and English that say what an app asks for and where it sends her, and recovery codes she can print.
- **Worries about** losing her phone and with it her access, and about not understanding a consent screen.
- **In her words:** "Tell me in one sentence what Claude will be able to do, then let me say yes or no."

## The AI assistant · `persona:assistant`

An AI assistant such as Claude, connected to an app through MCP. It acts for one person, with that person's rights and never more.

- **Wants** to connect by the app's address alone (OAuth discovery, client registration), to know which tools it may call, and to get clear errors when a right is missing.
- **Needs** a preview before a change and a short-lived confirmation it can hand back once the person agreed.
- **In its terms:** standard OAuth 2.1 with PKCE, metadata at `/.well-known/…`, refresh tokens that rotate, `401` and `403` with `WWW-Authenticate`.

## Mo, the maintainer · `persona:mo`

Mo looks after basis-app itself: packages, CI, releases and the issues of the app coordinators.

- **Wants** small pull requests, green CI, releases through `next`, `beta` and `latest`, and no cost.
- **Needs** decisions written down (ADRs in `docs/adr/`), tests for everything that guards access, and no personal data anywhere.
- **In Mo's words:** "A fix here should reach every app with one version bump."

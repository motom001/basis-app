# Personas

[English](personas.md) · **Deutsch**

Jedes Issue und jede Funktion von basis-app geht von einer dieser Personas aus: Wer braucht es, in welcher Lage? Sie sind ausgedacht; Ähnlichkeiten mit echten Menschen sind Zufall. Jede Persona hat ein Label `persona:<schlüssel>` (`.github/labels.yml`).

basis-app hat zwei Arten von Nutzern. **Entwicklerinnen und Entwickler** bauen eine App der Familie (Ablago, CustosHome, DomusArca, DomusPagina, DomusVigil, DomusVox, laserlog) auf den Paketen auf. **Die Menschen einer App** sehen basis-app nie beim Namen, aber jede Anmeldeseite, jede Zustimmungsseite und jeder Baustein, dem sie begegnen, kommt von hier. Die Personas der Apps selbst bleiben in deren Doku; hier erscheinen sie nur als die Menschen, für die eine App da ist.

## Dana, die App-Entwicklerin · `persona:dana`

Dana baut oder pflegt eine App der Familie, in TypeScript auf Node.js. Ihr Server steht schon: einfaches `node:http` in der einen App, Fastify in der anderen, Preact oder React im Browser.

- **Will** Konten, Anmeldung, OAuth für KI-Konnektoren, Berechtigungen und ein Protokoll, ohne sie neu zu schreiben und ohne ihren Server um ein Framework herum umzubauen.
- **Braucht** eine kleine, dokumentierte Schnittstelle, Beispiele mit ausgedachten Daten, Typen und Updates über eine neue Version statt kopierten Codes.
- **Sorgt sich** um ein Paket, das schwere Abhängigkeiten mitbringt, eine Datenbank erzwingt oder ihre App bei einem kleinen Update bricht.
- **In ihren Worten:** „Ich will die Anmeldung an einem Nachmittag einbauen und den Rest der Woche an meiner App arbeiten.“

## Sam, Admin einer App · `persona:sam`

Sam betreibt eine App zu Hause oder in einem kleinen Büro, im Container auf einem NAS oder kleinen Server, hinter einem Reverse Proxy. Sam ist kein Sicherheitsprofi, aber sorgfältig.

- **Will** Konten anlegen, ändern, sperren und löschen, sehen, wer angemeldet ist und welche KI-Apps verbunden sind, und den Zugang sofort entziehen.
- **Braucht** einen Anmeldeschutz, der Raten abwehrt, ohne den Haushalt auszusperren, ein Protokoll, wer was getan hat, und einen dokumentierten Weg zurück, wenn niemand mit Admin-Berechtigungen mehr hineinkommt.
- **Sorgt sich**, die App für einen KI-Konnektor ins Internet zu öffnen, und dass eine KI etwas ändert, ohne zu fragen.
- **In Sams Worten:** „Wenn ich Claude verbinde, will ich sehen, was es darf, und gefragt werden, bevor es etwas ändert.“

## Lea, Person mit Konto · `persona:lea`

Lea nutzt eine App jeden Tag. Sie meldet sich auf Handy und Laptop an und verbindet ihren KI-Assistenten damit.

- **Will** sich schnell und sicher anmelden, mit ihrer Authenticator-App einen zweiten Faktor einrichten, ihre Sitzungen und verbundenen Apps sehen und beenden.
- **Braucht** klare Seiten auf Deutsch und Englisch, die sagen, was eine App verlangt und wohin sie sie schickt, und Wiederherstellungscodes zum Ausdrucken.
- **Sorgt sich**, mit dem Handy auch den Zugang zu verlieren, und eine Zustimmungsseite nicht zu verstehen.
- **In ihren Worten:** „Sag mir in einem Satz, was Claude dann kann, und lass mich Ja oder Nein sagen.“

## Der KI-Assistent · `persona:assistant`

Ein KI-Assistent wie Claude, über MCP mit einer App verbunden. Er handelt für eine Person, mit deren Berechtigungen und nie mit mehr.

- **Will** sich allein über die Adresse der App verbinden (OAuth-Discovery, Client-Registrierung), wissen, welche Werkzeuge er aufrufen darf, und klare Fehler bekommen, wenn eine Berechtigung fehlt.
- **Braucht** eine Vorschau vor einer Änderung und eine kurzlebige Bestätigung, die er zurückgeben kann, sobald die Person zugestimmt hat.
- **In seinen Begriffen:** OAuth 2.1 nach Standard mit PKCE, Metadaten unter `/.well-known/…`, Refresh-Tokens, die sich erneuern, `401` und `403` mit `WWW-Authenticate`.

## Mo, Betreuer von basis-app · `persona:mo`

Mo kümmert sich um basis-app selbst: Pakete, CI, Releases und die Issues der App-Koordinatoren.

- **Will** kleine Pull Requests, grüne CI, Releases über `next`, `beta` und `latest` und keine Kosten.
- **Braucht** festgehaltene Entscheidungen (ADRs in `docs/adr/`), Tests für alles, was den Zugang schützt, und nirgends personenbezogene Daten.
- **In Mos Worten:** „Ein Fix hier soll mit einem Versionssprung jede App erreichen.“

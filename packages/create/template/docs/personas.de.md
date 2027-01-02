# Personas

[English](personas.md) · **Deutsch**

Jedes Issue und jede Funktion von {{name}} geht von einer dieser Personas aus: Wer braucht es, in welcher Lage? Sie sind ausgedacht; Ähnlichkeiten mit echten Menschen sind Zufall. Jede Persona hat ein Label `persona:<schlüssel>` (`.github/labels.yml`) und einen Eintrag in den Issue-Formularen (`.github/ISSUE_TEMPLATE/`).

**Das ist ein Gerüst.** Ersetze jedes „…“ durch das, was für deine App stimmt, und benenne Personas um, ergänze oder streiche welche, bis sie passen. Drei oder vier genügen. Ändere die Labels, die Formulare und die englische Seite gleich mit.

## Üblicher Gebrauch

Wie viel in {{name}} liegt und wer es nutzt, damit alle für dieselbe Größe bauen und prüfen. Auch im großen Fall antwortet die App in etwa einer Sekunde.

|                                          | Gewöhnlich | Groß |
| ---------------------------------------- | ---------- | ---- |
| Einträge der wichtigsten Art (_welche?_) | …          | …    |
| Personen mit Konto                       | …          | …    |
| Gleichzeitig geöffnet                    | …          | …    |

## Alex, nutzt die App · `persona:alex`

Alex nutzt {{name}} jeden Tag, am Handy und am Laptop. _Wer ist Alex, und in welcher Lage öffnet Alex die App?_ …

- **Will** …
- **Braucht** verständliche Seiten auf Deutsch und Englisch und …
- **Sorgt sich** um …
- **In Alex’ Worten:** „…“

## Sam, Admin · `persona:sam`

Sam betreibt {{name}} zu Hause oder in einem kleinen Büro, auf einem kleinen Server hinter einem Reverse Proxy, und ist sorgfältig, aber kein Sicherheitsprofi.

- **Will** Konten anlegen und sperren, sehen, was passiert, und Zugriff sofort wegnehmen können. …
- **Braucht** Updates, die nichts kaputt machen, ein Protokoll und einen Weg zurück, wenn sich niemand mehr anmelden kann. …
- **Sorgt sich** darum, die App ins Internet zu öffnen, und um …
- **In Sams Worten:** „…“

## Dana, entwickelt die App · `persona:dana`

Dana baut und pflegt {{name}} auf den Paketen von [basis-app](https://github.com/motom001/basis-app).

- **Will** an dem arbeiten, was {{name}} besonders macht, nicht an Anmeldung und Einstellungen.
- **Braucht** schnelle Prüfungen, kleine Pull Requests und ausgedachte Daten zum Testen. …
- **Sorgt sich** um …
- **In Danas Worten:** „…“

# Impressum und Datenschutz

[English](legal-pages.md) · **Deutsch**

Jede Webseite der Familie braucht beides. Angaben und Texte sind vorgegeben, niemand muss danach fragen. Du brauchst diese Seite, wenn du die Webseite einer App baust oder wenn sie etwas Neues tut, zum Beispiel Videos von anderswo lädt.

## Der Normalfall: zwei Links

Die Fußzeile jeder Seite verlinkt die Seiten von basis-app.de. Sie gelten für jede Webseite der Familie, die dorthin verweist.

|          | Impressum                                   | Datenschutz                             |
| -------- | ------------------------------------------- | --------------------------------------- |
| Deutsch  | `https://basis-app.de/impressum.html`       | `https://basis-app.de/datenschutz.html` |
| Englisch | `https://basis-app.de/en/legal-notice.html` | `https://basis-app.de/en/privacy.html`  |

Die Links heißen „Impressum“ und „Datenschutz“ (englisch „Legal notice“ und „Privacy policy“), führen zur Sprache der Seite und sind von überall ohne Umweg erreichbar.

**Die Datenschutzerklärung muss für deine Webseite stimmen.** Sieh nach, bevor du verlinkst:

- Sie liegt bei GitHub Pages.
- Sie setzt keine Cookies und hat keine Statistik.
- Sie lädt nichts von anderswo: keine Schriften, Skripte, Bilder oder Zahlen aus einer Schnittstelle, auch nicht von GitHub. Nur ein Video darf von `cdn.basis-app.de` oder `cdn.ablago.app` kommen, und erst, wenn jemand es startet.
- Was Leute eingeben, etwa in einer Demo, bleibt in ihrem Browser.

Trifft etwas davon nicht zu, ändere zuerst die Webseite; das meiste lässt sich von den eigenen Seiten laden. Nur wenn es bleiben muss, braucht die Webseite eine eigene Datenschutzerklärung.

## Eine eigene Seite

Sie ist sinnvoll, wenn die Webseite mehr tut, als oben steht, oder eine eigene Domain mit eigenen E-Mail-Adressen hat. Die Seite nimmt Angaben und Texte dann aus [`legal.json`](../../website/legal.json), auch veröffentlicht unter `https://basis-app.de/legal.json`:

| Feld                       | Enthält                                                                                                          |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `operator`                 | Name und Anschrift des Betreibers                                                                                |
| `mail`                     | Adressen für Kontakt, Datenschutz und Sicherheit; mit eigener Domain nennt die Webseite stattdessen ihre eigenen |
| `pages`, `sites`           | die beiden Seiten von oben und Webseiten, die sie nennen                                                         |
| `notice`, `privacy`        | die Standardtexte als Abschnitte, jeder mit `id`, `heading` und `html` auf Deutsch und Englisch                  |
| `{address}`, `{contact}` … | in den Texten: hier die gleichnamigen Angaben einsetzen                                                          |
| `changed`                  | Monat der letzten Änderung                                                                                       |

- **Übernimm die Abschnitte, wie sie sind,** und lass weg, was nicht zutrifft (`sites`, oder `demo` ohne Demo).
- **Ergänze einen Abschnitt für das, was die Webseite darüber hinaus tut:** welcher Anbieter wann welche Daten bekommt, wofür und wo er sitzt. Berichtige `summary`, damit es nicht zu viel verspricht.
- **Lies die Datei beim Bauen,** dann kommt eine neue Anschrift von selbst an.

## Die App selbst

Die beiden Seiten sind für Webseiten. Eine App läuft dort, wo sie jemand installiert hat, und wer das getan hat, betreibt sie. Deshalb zeigt keine App das Impressum von Thomas, und „Über ‹App›“ verlinkt nur die Webseite. Was eine App mit ihren Daten tut, steht in ihrem Handbuch auf der Seite [„Sicher betreiben“](../../AGENTS.de.md#betrieb-und-sicherheit).

## Etwas ändern

Angaben und Texte werden nur in `website/legal.json` geändert, immer in beiden Sprachen und mit neuem `changed`. Maßgeblich ist der deutsche Text. Fehlt etwas für deine Webseite? Eröffne ein Issue in basis-app. Die Texte folgen dem Gesetz, wie wir es verstehen; eine Anwältin oder ein Anwalt hat sie nicht geprüft.

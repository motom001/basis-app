# Die Webseite der Familie

Eine Seite, die zeigt, was zur Familie der basis-app gehört und wie alles zusammenhängt: die Apps und die Pakete, auf denen sie stehen, wie sie zusammenarbeiten und wie eine Änderung bei ihnen ankommt. Deutsch unter `/`, Englisch unter `/en/`. Veröffentlicht auf GitHub Pages: <https://basis-app.de/>.

[English](README.md) · **Deutsch**

![Die Webseite: die Apps als Häuser auf den Paketen der basis-app](../docs/screenshots/website/street-de.png)

## Etwas ändern

| Was                                    | Wo                                                                                                                                                             |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Eine App oder welche Pakete sie nutzt  | [`family.mjs`](family.mjs); `checked` auf den Tag setzen, an dem die Apps abgeglichen wurden                                                                   |
| Die Worte drumherum                    | [`texts.mjs`](texts.mjs), immer in beiden Sprachen                                                                                                             |
| Wie die Apps zusammengehören           | `relations` in [`family.mjs`](family.mjs): `now` nur für das, was der Code der Apps wirklich verbindet                                                         |
| Impressum und Datenschutz              | [`legal.json`](legal.json), für [alle Webseiten der Familie](../docs/guides/legal-pages.de.md)                                                                 |
| Das Haus einer App                     | [`houses.mjs`](houses.mjs), seine Farbe in [`style.css`](style.css) (`data-app`)                                                                               |
| Das Bild, das ein geteilter Link zeigt | [`social/pictures.mjs`](social/pictures.mjs), danach `node website/social/draw.mjs` ([Regel](../docs/guides/website-and-readme.de.md#bild-für-geteilte-links)) |
| Version eines Pakets                   | nichts: wird beim Bauen aus `packages/*/package.json` gelesen                                                                                                  |
| Das Handbuch für Entwickler            | [`handbook/`](handbook): Seiten in `contents.mjs`, Texte in `pages/` und `docs/`, Beispiele in `controls/`                                                     |
| Kopf, Knöpfe, Abschnitte und Fuß       | `web.css` aus [`@basis-app/ui`](../packages/ui/README.de.md#webseiten), für alle Webseiten                                                                     |

**Nur öffentliche Repositories.** Die Seite und ihre Quellen sind öffentlich: kein privates Repository nennen und nichts daraus. Die Anschrift im Impressum ist die einzige persönliche Angabe in diesem Repository: Das Gesetz verlangt sie.

## Bauen

```sh
npm ci                        # einmal, für das Handbuch
node website/build.mjs        # nach website/dist, dann index.html öffnen
```

Die Startseite kommt ohne Skripte aus. Das Handbuch hat zwei: seine Suche, die im Browser läuft und keinen Server fragt, und die Beispiele, das sind die echten Komponenten aus `@basis-app/ui`. Ein Link, der ins Leere führt, und ein Repository, das nicht als öffentlich bekannt ist (`PUBLIC` in [`contents.mjs`](handbook/contents.mjs)), halten den Bau an. `npm test` prüft, dass beide Sprachen vollständig sind, jedes Paket vorkommt und kein Link innerhalb der Seite ins Leere führt. [`website.yml`](../.github/workflows/website.yml) veröffentlicht sie von `main`, mit der Vorführung unter `showcase/` ([`pages.mjs`](pages.mjs)). Die Seite funktioniert unter jeder Adresse und nennt Suchmaschinen immer ihre eine auf basis-app.de (`SITE` in [`build.mjs`](build.mjs)), dazu dieselbe Seite in der anderen Sprache; nach einem Wechsel der Domain diesen Workflow einmal starten, damit die Vorführung für die neue gebaut wird.

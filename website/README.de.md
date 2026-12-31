# Die Webseite der Familie

Eine Seite, die zeigt, was zur Familie der basis-app gehört und wie alles zusammenhängt: die Apps und die Pakete, auf denen sie stehen, wie sie zusammenarbeiten und wie eine Änderung bei ihnen ankommt. Deutsch unter `/`, Englisch unter `/en/`. Vorerst ein Entwurf, veröffentlicht auf GitHub Pages: <https://motom001.github.io/basis-app/>. Der Umzug auf die eigene Domain ist [#599](https://github.com/motom001/basis-app/issues/599).

[English](README.md) · **Deutsch**

![Die Webseite: die Apps als Häuser auf den Paketen der basis-app](../docs/screenshots/website/street-de.png)

## Etwas ändern

| Was                                   | Wo                                                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Eine App oder welche Pakete sie nutzt | [`family.mjs`](family.mjs); `checked` auf den Tag setzen, an dem die Apps abgeglichen wurden           |
| Die Worte drumherum                   | [`texts.mjs`](texts.mjs), immer in beiden Sprachen                                                     |
| Wie die Apps zusammengehören          | `relations` in [`family.mjs`](family.mjs): `now` nur für das, was der Code der Apps wirklich verbindet |
| Impressum und Datenschutz             | [`legal.mjs`](legal.mjs), mit den E-Mail-Adressen                                                      |
| Das Haus einer App                    | [`houses.mjs`](houses.mjs), seine Farbe in [`style.css`](style.css) (`data-app`)                       |
| Version eines Pakets                  | nichts: wird beim Bauen aus `packages/*/package.json` gelesen                                          |
| Kopf, Knöpfe, Abschnitte und Fuß      | `web.css` aus [`@basis-app/ui`](../packages/ui/README.md#web-pages), für alle Webseiten                |

**Nur öffentliche Repositories.** Die Seite und ihre Quellen sind öffentlich: kein privates Repository nennen und nichts daraus. Die Anschrift im Impressum ist die einzige persönliche Angabe in diesem Repository: Das Gesetz verlangt sie.

## Bauen

```sh
node website/build.mjs        # nach website/dist, dann index.html öffnen
```

Es ist nichts zu installieren, und auf der Seite laufen keine Skripte. `npm test` prüft, dass beide Sprachen vollständig sind, jedes Paket vorkommt und kein Link innerhalb der Seite ins Leere führt. [`showcase.yml`](../.github/workflows/showcase.yml) veröffentlicht sie von `main`, mit der Vorführung unter `showcase/` ([`pages.mjs`](pages.mjs)). Die Seite funktioniert unter jeder Adresse; nach einem Wechsel der Domain diesen Workflow einmal starten, damit die Vorführung für die neue gebaut wird.

# Ein Platzhalter-Logo

[English](logo.md) · **Deutsch**

Eine neue App hat vom ersten Tag an ein Gesicht: `basis-logo` macht aus den Anfangsbuchstaben ihres Namens und einer Farbe ein Zeichen. Später kommt das echte Logo an seine Stelle, und das ist eine Datei.

```sh
npx --package @basis-app/create basis-logo --name "Demo-Vorrat" --colour "#2f6f4f" --out public
```

![Platzhalter-Logos von vier ausgedachten Apps, als Zeichen, App-Symbol und Vorschaubild](images/placeholder-logo.png)

| Datei in `public/`           | Wofür                                                                                                  |
| ---------------------------- | ------------------------------------------------------------------------------------------------------ |
| **`logo.svg`**               | **Das Zeichen selbst:** Anmelde- und Kontoseiten, die Werkbank, der Browser-Tab; folgt hell und dunkel |
| `favicon.ico`                | Browser und Werkzeuge, die nach `/favicon.ico` fragen (16, 32 und 48 px)                               |
| `icons/icon-192.png`, `-512` | Das Web-App-Manifest: das Symbol auf dem Startbildschirm                                               |
| `icons/maskable-512.png`     | Dasselbe für Android, das seine eigene Form ausschneidet                                               |
| `icons/apple-touch-icon.png` | Der Startbildschirm von iPhone und iPad                                                                |
| `social-preview.png`         | GitHub → Settings → General → Social preview und Links auf die App (1280 × 640)                        |

Vorhandene Dateien bleiben, außer mit `--force`. Die Buchstaben sind als Linien gezeichnet, darum braucht es keine Schrift. Ein Name ohne lateinischen Buchstaben und ohne Ziffer bekommt einen Ring.

## In die App einbauen

Der Server liest `logo.svg` einmal und gibt es an beide Stellen:

```ts
const logo = readFileSync("public/logo.svg", "utf8");

pageRoutes({ …, brand: { accent: "#2f6f4f", accentDark: "#5f917a", accentDarkInk: "#111111", logo } });
createWorkbenchServer({ …, brand: { primary: "#2f6f4f", logo } });
```

- `pageRoutes` zeigt das Zeichen auf jeder Seite des Servers neben dem Namen der App ([Anleitung](server.de.md#8b-kontoseiten-ohne-workbench)). `accentDark` ist die Farbe im dunklen Modus; `onDark()` und `inkOn()` aus `@basis-app/create/logo` rechnen beide aus der einen Farbe aus.
- `createWorkbenchServer` gibt den vier eingebauten Designs Farbe und Zeichen der App, solange niemand sie geändert hat. Ein Logo, das jemand für ein Design hochlädt, geht vor.

## Durch das echte Logo ersetzen

**Ersetze `public/logo.svg`** durch dein eigenes: ein quadratisches SVG, höchstens 64 KB, ohne Skripte und ohne Verweise nach draußen. Ein `<style>` mit `@media (prefers-color-scheme: dark)` darin ist willkommen. Anmeldeseiten, Werkbank und Browser-Tab zeigen es nach dem nächsten Start.

Handys und GitHub nehmen kein SVG. Wenn das echte Logo da ist, exportiere es auch über die Bilder aus der Tabelle oben; bis dahin zeigen sie den Platzhalter. Nur `social-preview.png` nicht: Eine App der Familie nimmt [das gemeinsame Bild](website-and-readme.de.md#bild-für-geteilte-links).

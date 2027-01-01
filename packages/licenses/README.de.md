# @basis-app/licenses

[English](README.md) · **Deutsch**

Welche Lizenzen eine App aufnehmen darf und welche Hinweise sie mitgeben muss.

## Was steckt drin?

- **Die Regel:** welche Lizenz in unserem Code stehen darf, welche nur daneben und welche gar nicht.
- **Die Begründungen** für die GPL- und LGPL-Teile der gemeinsamen Grundlage (Node.js auf Alpine), einmal für alle Apps.
- **Ein Plugin für Vite,** das die Hinweise zu allem, was in der Webseite steckt, in eine Datei daneben schreibt.
- **Befehle** für die Hinweise der installierten npm-Pakete und für die Prüfung eines fertigen Images.

## Wofür ist es?

Fast jede freie Lizenz verlangt, dass ihr Text und die Namen der Urheber mitgehen, wenn man die Software weitergibt. In einer fertigen Webseite oder einem Image gehen sie leicht verloren. Das Paket sammelt sie aus den Teilen selbst ein und sagt, wenn etwas dazukommt, das nicht zu einer App unter Apache-2.0 passt.

## Wann brauchst du es?

- **Wenn du eine App veröffentlichst:** als Image, als Paket oder als Webseite.
- **Wenn du wissen willst,** ob eine Lizenz passt oder warum BusyBox im Image ist.
- **Nicht** für die Prüfung der `package-lock.json`: Das macht der gemeinsame Workflow von selbst.

## Einbauen

```sh
npm install --save-dev @basis-app/licenses
```

```ts
// vite.config.ts
import { licenceNotices } from "@basis-app/licenses/vite";

export default defineConfig({
  plugins: [licenceNotices({ app: "Pantry" })],
});
```

Die Seite bringt dann `third-party-notices.txt` mit. `file` gibt ihr einen anderen Namen, `more` ergänzt, was der Bundler nicht sieht, etwa Schriften. Bringt ein Paket keine Lizenz oder keinen Text mit, warnt der Build.

Für die npm-Pakete auf dem Server, im Dockerfile nach `npm prune --omit=dev`, damit nur dasteht, was mitgeht:

```sh
npx basis-notices --app-name Pantry --out THIRD-PARTY-NOTICES.txt
```

Dafür muss das Paket unter `dependencies` stehen, sonst entfernt `npm prune` den Befehl vorher.

## Ein Image prüfen

`image.yml` der basis-app macht das für jede App ([Anleitung](../../docs/guides/licenses.de.md)). Von Hand:

```sh
docker create --name look my-image && docker export look | tar -x -C files; docker rm look
npx basis-image-licences files .github/image-licenses.json
```

Im Code nimmt `checkParts` die Komponenten einer App, etwa die aus `@basis-app/workbench/server`, und nennt, was nicht passt; `groupOf("MIT OR GPL-3.0-only")` antwortet für eine einzelne Lizenz, und `kindOf` nennt ihre Art, etwa `weak` (sanftes) oder `strong` (hartes Copyleft).

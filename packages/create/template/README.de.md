# {{name}}

[English](README.md) · **Deutsch**

[![Release](https://img.shields.io/github/v/release/{{repository}}?label=Release)](https://github.com/{{repository}}/releases/latest)
[![Lizenz](https://img.shields.io/badge/Lizenz-Apache--2.0-blue)](LICENSE){{badgeDe}}

_Ein Satz, der für sich allein steht: Was ist {{name}}, und für wen?_

_Sobald es eine Webseite gibt: „Bilder, Handbuch und Installation: [Webseite](https://example.org/). Hier ist der technische Teil.“ ([was wohin gehört](https://github.com/motom001/basis-app/blob/main/docs/guides/website-and-readme.de.md))_

**Stand:** gerade begonnen.

## Ausprobieren

```sh
npm install
npm run dev
```

Im Terminal steht die Adresse. Öffne sie: Der Einrichtungsassistent fragt nach deiner Sprache und deinem Konto, danach bist du angemeldet. Die Notizen sind ausgedacht. Um neu anzufangen, lösche den Ordner `.data`.

## Für den Betrieb

```sh
npm run build
npm start
```

Jede Einstellung ist freiwillig und kommt aus der Umgebung, mit `{{prefix}}_` davor (`{{prefix}}_PORT=8080 npm start`):

| Einstellung   | Vorgabe                 | Was es ist                                                                   |
| ------------- | ----------------------- | ---------------------------------------------------------------------------- |
| `PORT`        | `3000`                  | Der Port                                                                     |
| `DATA_DIR`    | `.data`                 | Datenbank und Server-Schlüssel; beide zusammen sichern                       |
| `PUBLIC_URL`  | `http://localhost:PORT` | Die Adresse für die Menschen, etwa die deines Reverse Proxy                  |
| `LOG_LEVEL`   | `info`                  | Wie viel das Protokoll erzählt, bis ein Admin es unter Protokollierung wählt |
| `TRUST_PROXY` | `auto`                  | Wessen `X-Forwarded-For` zählt                                               |
| `DEMO`        | aus                     | `1` beginnt mit ausgedachten Notizen                                         |

## Auf deinem Server

`docker-compose.yml` startet {{name}} aus dem Image: Kopiere die Datei dort in einen eigenen Ordner, dann

```sh
docker compose up -d
```

Öffne dann **gleich** `http://<dein Server>:3000`: Wer die App zuerst öffnet, richtet sie ein und wird ihr Admin. Ein Passwort oder einen Code musst du nirgends suchen. Nach der Einrichtung ist diese Seite für immer geschlossen.

Alles, was die App speichert, liegt im Ordner `data` neben der Datei. `docker compose pull && docker compose up -d` aktualisiert sie. Bevor du sie für andere öffnest: [Sicher betreiben](docs/run-safely.de.md).

## Was ist wo

| Ordner    | Inhalt                                                                     |
| --------- | -------------------------------------------------------------------------- |
| `shared/` | Name, Bereiche, Texte auf Deutsch und Englisch, was eine Notiz ist         |
| `server/` | Konten, Werkbank und die Notizen, zusammengesetzt in `app.ts`              |
| `src/`    | Die Seite im Browser                                                       |
| `public/` | Das Logo; ersetze `logo.svg` durch dein eigenes, später auch die Bilder    |
| `docs/`   | [Personas](docs/personas.de.md), [Sicher betreiben](docs/run-safely.de.md) |

Die Notizen sind ein Beispiel für den **Arbeitsbereich**, den Ort neben der Werkbank, an dem man jeden Tag arbeitet. Nenne ihn, wie es passt (`shared/work.ts`, `"app.work"` in `shared/texts.ts`), und ersetze `shared/notes.ts`, `server/notes.ts` und `src/Notes.tsx` durch das, worum es in deiner App geht; die [Anleitung von basis-app](https://github.com/motom001/basis-app/blob/main/docs/guides/build-an-app.de.md) führt von dort weiter.

## Erste Schritte auf GitHub

1. Lege das Repository `{{repository}}` an und lade den ersten Commit hoch.
2. Geh die [Checkliste für ein neues Repository](https://github.com/motom001/basis-app/blob/main/docs/new-repository.de.md) durch: Einstellungen, Schutz von `main`, Sicherheit.
3. Lege die Labels an: Actions → Labels → Run workflow.
4. Lege den ersten Meilenstein an:

   ```sh
   gh api repos/{{repository}}/milestones -f title="First version" -f description="The smallest version somebody can use every day."
   ```

5. Lass die Versionen von selbst zählen (`.github/workflows/release.yml`, [Regeln](https://github.com/motom001/basis-app/blob/main/AGENTS.de.md#releases)). GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token: nur dieses Repository, Berechtigungen Contents und Pull requests **Read and write**. Speichere es unter Settings → Secrets and variables → Actions als `RELEASE_TOKEN` und schalte Settings → General → „Allow auto-merge“ ein. Ab dann erhöht jeden Montag ein Pull Request die Version aus den Commits seit dem letzten Release; Actions → Release → Run workflow macht es sofort.
6. Sieh dir das Image an: Jede Änderung auf `main` baut es als `ghcr.io/{{owner}}/{{image}}:next` (`.github/workflows/image.yml`). Prüfe nach dem ersten Lauf auf GitHub unter Packages, dass es öffentlich ist, sonst kann es niemand ohne Anmeldung laden. Seine [Etiketten](https://github.com/motom001/basis-app/blob/main/docs/guides/container-labels.de.md) stehen im `Dockerfile`; willst du eine andere Kennung als `{{id}}`, wähle sie jetzt, denn nach dem ersten Release ändert sie sich nie mehr.
7. Fülle die [Personas](docs/personas.de.md) und [Sicher betreiben](docs/run-safely.de.md) aus und schreibe das erste Issue.

## Lizenz

[Apache-2.0](LICENSE){{supportDe}}

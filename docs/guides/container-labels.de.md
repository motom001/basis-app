# Etiketten am Container

[English](container-labels.md) · **Deutsch**

Jede App der Familie sagt in ihrem Image, wer sie ist. DomusVigil zum Beispiel zeigt eine neue App dann mit ihrem richtigen Namen und bei den eigenen Apps, ohne dass sie erst jemand in eine Liste einträgt (#652). Docker nennt diese Etiketten „Labels“.

## Das Schema

| Etikett                           | Beispiel                                | Bedeutung                                                                           |
| --------------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------- |
| `de.basis-app.schema`             | `1`                                     | Version dieses Schemas. Ist es da, heißt das: Diese App gehört zur Familie.         |
| `de.basis-app.id`                 | `domusarca`                             | Feste Kennung der App.                                                              |
| `org.opencontainers.image.title`  | `DomusArca`                             | Name für Menschen. Standard-Etikett.                                                |
| `org.opencontainers.image.source` | `https://github.com/motom001/domusarca` | Adresse des Repositorys, für den Weg zu den Releases. Standard-Etikett, freiwillig. |

Eine Kennung beginnt mit einem Kleinbuchstaben, danach folgen Kleinbuchstaben, Ziffern und `_`, zusammen 2 bis 40 Zeichen (`^[a-z][a-z0-9_]{1,39}$`). Hat die App ein Paket in CustosHome, nimmt sie dessen Kennung; so finden Container und Verbindung zueinander.

## In deiner App

Die Etiketten stehen im `Dockerfile`, in der letzten Stufe:

```dockerfile
LABEL de.basis-app.schema="1" \
      de.basis-app.id="demo_pantry" \
      org.opencontainers.image.title="Demo pantry" \
      org.opencontainers.image.source="https://github.com/example/demo-pantry"
```

Der Starter (`npm create @basis-app`) schreibt sie. In einer App, die es schon gibt, kommen die ersten beiden Zeilen neben Titel und Quelle dazu.

- **Eine Kennung ändert sich nie,** sobald sie veröffentlicht ist, und keine zwei Apps teilen sich eine. Vergeben: `ablago`, `custoshome`, `domusarca`, `domuspagina`, `domusvigil`, `domusvox`, `netcup_ccp`. Eine neue App trägt ihre hier ein.
- **Alle Images einer App** tragen dieselbe Kennung und denselben Titel.
- **Keine Geheimnisse und nichts Persönliches** in Etiketten: Wer das Image laden kann, kann sie lesen.
- Helfer einer App, etwa ihre Datenbank, brauchen kein Etikett.
- Die Annotationen, die `image.yml` an den Index des Images schreibt, sind kein Ersatz: Ein laufender Container zeigt sie nicht.

Ein gebautes Image prüfen:

```sh
docker image inspect --format '{{ json .Config.Labels }}' demo-pantry
```

Wer zwei Installationen betreibt und einer davon einen eigenen Namen geben will, setzt den Titel in der Compose-Datei; er gewinnt gegen den des Images:

```yaml
services:
  demo-pantry:
    labels:
      org.opencontainers.image.title: Demo pantry (Test)
```

## Für alle, die sie lesen

- **Nur zum Anzeigen und Sortieren.** Jeder kann jedes Etikett in ein Image schreiben. Kein Recht und kein Vertrauen stützt sich je darauf.
- **Nichts hängt davon ab.** Ein Container ohne die Etiketten, mit unbekanntem Schema oder mit einer Kennung, die nicht zum Muster passt, wird behandelt wie jeder andere.
- **Titel und Quelle zählen nur zusammen mit `de.basis-app.schema`.** Images erben Etiketten von dem Image, auf dem sie aufbauen; der Titel eines fremden Images kann also der seiner Grundlage sein.
- **Ein Etikett ist Text von Fremden.** Maskiere ihn, kürze ihn und mach aus `source` nur dann einen Link, wenn die Adresse mit `https://github.com/` beginnt.
- **Eine Kennung kann nicht den Platz der App eines anderen Herstellers einnehmen.** Übergehe eine, die du schon für etwas anderes verwendest, etwa `home_assistant`.
- **Zwei Container mit derselben Kennung** sind ein Dienst, wenn sie auf demselben Host zum selben Compose-Projekt gehören, sonst zwei Installationen.
- **Gib nur diese vier Etiketten weiter,** nie alle eines Containers: Etiketten können Geheimnisse enthalten.

## Wenn das Schema wächst

Neue Etiketten dürfen innerhalb von Schema 1 dazukommen; wer liest, übergeht, was er nicht kennt. Ändert sich die Bedeutung eines Etiketts, wird es Schema 2.

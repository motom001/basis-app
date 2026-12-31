# Labels on the container

**English** · [Deutsch](container-labels.de.md)

Every app of the family says in its image who it is. DomusVigil, for example, then shows a new app with its proper name and among the own apps, without anybody adding it to a list first (#652).

## The scheme

| Label                             | Example                                 | Meaning                                                                           |
| --------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------- |
| `de.basis-app.schema`             | `1`                                     | Version of this scheme. Its presence says: this app belongs to the family.        |
| `de.basis-app.id`                 | `domusarca`                             | Fixed short name of the app.                                                      |
| `org.opencontainers.image.title`  | `DomusArca`                             | Name for people. Standard label.                                                  |
| `org.opencontainers.image.source` | `https://github.com/motom001/domusarca` | Address of the repository, for the way to its releases. Standard label, optional. |

An id starts with a lower case letter, followed by lower case letters, digits and `_`, 2 to 40 characters in all (`^[a-z][a-z0-9_]{1,39}$`). An app that has a package in CustosHome uses the id of that package, so container and connection find each other.

## In your app

The labels stand in the `Dockerfile`, in the last stage:

```dockerfile
LABEL de.basis-app.schema="1" \
      de.basis-app.id="demo_pantry" \
      org.opencontainers.image.title="Demo pantry" \
      org.opencontainers.image.source="https://github.com/example/demo-pantry"
```

The starter (`npm create @basis-app`) writes them. In an app that exists already, add the first two lines beside title and source.

- **An id never changes** once it is released, and no two apps share one. Taken: `ablago`, `custoshome`, `domusarca`, `domuspagina`, `domusvigil`, `domusvox`, `netcup_ccp`. A new app adds its id here.
- **All images of one app** carry the same id and the same title.
- **No secrets and nothing personal** in labels: everybody who can load the image can read them.
- Helpers of an app, such as its database, need no label.
- The annotations that `image.yml` writes on the image index are no replacement: a running container does not show them.

Check a built image:

```sh
docker image inspect --format '{{ json .Config.Labels }}' demo-pantry
```

Whoever runs two installations and wants a name of their own for one of them sets the title in the compose file; it wins over the image:

```yaml
services:
  demo-pantry:
    labels:
      org.opencontainers.image.title: Demo pantry (test)
```

## For whoever reads them

- **Only for showing and sorting.** Anybody can write any label into an image. No right and no trust ever rests on it.
- **Nothing depends on them.** A container without the labels, with a schema you do not know or with an id that does not fit the pattern is treated like any other container.
- **Title and source count only together with `de.basis-app.schema`.** Images inherit labels from the image they are built on, so the title of a foreign image can be that of its base.
- **A label is text from a stranger.** Escape it, cut it short, and make a link of `source` only when it starts with `https://github.com/`.
- **An id cannot take the place of another maker's app.** Ignore one that you already use for something else, such as `home_assistant`.
- **Two containers with the same id** are one service when they belong to the same compose project on the same host, otherwise two installations.
- **Pass on only these four labels,** never all of a container: labels can hold secrets.

## When the scheme grows

New labels may be added within schema 1; readers skip what they do not know. When the meaning of a label changes, it becomes schema 2.

# When the app cannot start

**English** · [Deutsch](start-problems.de.md)

You open the app's address and see a page that says what keeps the app from starting, instead of the app. This page answers even when the app cannot run yet: the container does not just stop, and you do not have to read its log first. It says what happened, what you can do, and checks again by itself every few seconds.

Each section below belongs to one message of that page.

<a id="data-not-writable"></a>

## The app cannot save anything

The app may not write its **data folder**: the folder on your computer or NAS that you mounted into the container (in the compose file under `volumes`, for example `./app-data:/data`). Without it, everything you enter would be lost.

The page names the folder, the user the app runs as (for example `1000:1000`) and who owns the folder now.

1. On the computer that runs the container, give the folder to that user:
   `sudo chown -R 1000:1000 ./app-data` (take the ids and the folder from the page).
2. Or use a **named Docker volume** instead of a folder (`app-data:/data` and `volumes: { app-data: {} }`): Docker then sets the rights itself.

You do not need `chmod 777`, and you do not need to set PUID or PGID. Once the folder can be written, the page goes away by itself and the app starts; no restart of the container is needed.

<a id="cannot-leave-root"></a>

## The app does not run as root

The container starts as root only for a moment: it looks at who owns the data folder, takes it over, and then switches to a normal user for good. The app itself never runs as root. This switch needs three rights, and the container did not get them, so the app stays off. Only this page answers.

1. Add in the compose file, next to `cap_drop: [ALL]`:

   ```yaml
   cap_add:
     - SETUID
     - SETGID
     - CHOWN
   ```

2. Or start the container as a normal user right away: `user: "1000:1000"` (the folder must then belong to that user).
3. Start the container again: `docker compose up -d`.

<a id="disk-full"></a>

## The disk is full

The app could not write because the disk of its data folder has no space left. Free some space there (old backups, logs, images: `docker system prune` removes what Docker no longer uses), or give the data folder a bigger disk. The page checks again by itself.

<a id="database-unreachable"></a>

## The app cannot reach its database

The database did not answer. Usually it is still starting, or its container is stopped.

1. Look whether all containers run: `docker compose ps`. Start a stopped one with `docker compose up -d`.
2. Check the address of the database in the app's settings (in the compose file or `.env`).

The page checks again by itself.

<a id="other"></a>

## Something else

The page names the step in which the start stopped, for example "Update the database". The exact error message may contain your data, so it is only in the log of the container: `docker compose logs <app>`. The container tries again after a while. If it keeps failing, open an issue at the app's repository with the step and the error from the log (leave out names, addresses and passwords).

## For the app

`startContainer` of `@basis-app/server` takes over the data folder (`startAsDataOwner`) and, when that fails, shows this page at the app's port until the folder can be written. During the app's own start, `startup.fail(error)` explains the known problems the same way (`StartProblem`, `startProblemOf`); see [server guide](../guides/server.md), "Container start".

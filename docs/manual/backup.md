# Backup and restore

**English** · [Deutsch](backup.de.md)

From Ablago's manual (`sicherung.md`, `wiederherstellen.md`), cut down to what `@basis-app/server` does. The app decides where the backup appears (Workbench → Backup) and which sources go into it.

The app backs up by itself: its database and all its files at the **same point in time**, encrypted, without anyone having to stop working.

## What a backup contains

Every backup consists of two files in the backup folder, for example:

| File                               | Content                                                                                                                                                                                                                                                                                                              |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `2026-10-29_0200-automatic.backup` | all sources of the app (for example the SQLite database and the data folder), packed and **encrypted**                                                                                                                                                                                                               |
| `2026-10-29_0200-automatic.json`   | metadata, readable: versions (app, Node.js, platform, architecture, each source's own, e.g. the SQLite version), kind, "What for?", start and duration, whether a person or the schedule started it, counts per source, sizes, encryption with the key's fingerprint and the **SHA-256 checksum** of the backup file |

- Encryption uses AES-256-GCM. The key for it is derived (HKDF-SHA256) from the app's key. **Without this key, a backup can't be read.** It is never in the backup, only in the key file and on the emergency sheet.
- The database is copied as one consistent snapshot while the app keeps writing; the files are listed at the same moment.
- At the front of the backup file are, unencrypted, the method and the fingerprint of the key; encrypted follow the table of contents (time, kind, versions, counts, "What for?"), then every item of every source. The `.json` summarises this readably and adds the checksum; it is **not needed** for restoring.

Without a key, no backup can be created.

## Back up now

**Back up now** starts a backup in the background, with progress. If less space is free than the minimum storage space, no backup begins. The app also estimates the size of the next backup (the last complete one, otherwise the data today): if less than the minimum storage space would remain free afterwards, the backup is skipped and reported – a full disk would bring the app down too.

**What for?** (optional, at most 80 characters) gives a backup made by hand a short name, e.g. "Before removing invoices". It is in the metadata and encrypted in the backup itself, and can be changed later. Automatic backups are called "automatic"; if the schedule caught up on a missed one, "automatic · caught up".

The list shows all backups in the folder. Each one can be **downloaded** (the encrypted file, unchanged, as a stream; an interrupted download resumes), **checked** and **deleted**. **Check** recalculates the checksum and compares it with the metadata, then decrypts the whole file once with the current key – "unchanged" means the file is as it was written and readable. Several backups can be selected and deleted with one confirmation; exactly the selected ones are deleted, and what could not be deleted is listed with the reason.

Downloading needs a **fresh sign-in**, as in Ablago: a backup holds all data, so whoever downloads it confirms first that it is them; the page then leads to the sign-in and back.

Every download, check, deletion and change is recorded in the app's log (who, when, which backup – never contents).

### Uploading a downloaded backup

**Upload a backup …** next to "Back up now" takes a `.backup` file you downloaded earlier back into the list, for example on a new machine or after a broken disk. It shows as "only the file" until the key fits; then restore it like any other backup. If it was made with another key, the restore asks for the key from the emergency sheet of that time.

### Checking a downloaded copy

| System               | Command                                                             |
| -------------------- | ------------------------------------------------------------------- |
| Windows (PowerShell) | `Get-FileHash .\2026-10-29_0200-automatic.backup -Algorithm SHA256` |
| macOS                | `shasum -a 256 2026-10-29_0200-automatic.backup`                    |
| Linux                | `sha256sum 2026-10-29_0200-automatic.backup`                        |

## Schedule and retention

- **Automatic backup** daily or weekly at a time (e.g. daily 02:00). On a **new installation** it is on from the start, retention 7 daily / 4 weekly / 3 monthly, and the first backup is made and test-restored right away. Existing installations without a saved schedule stay off (retention 7 / 4 / 12).
- It can only be switched on once the **emergency sheet** has been downloaded – a backup can only be opened with the key on it.
- If the app was off at the set time, it backs up as soon as it runs again – but only on the same day. There is never more than one automatic backup per day. If there was already a backup in the last 60 minutes, catching up is skipped.
- **Retention:** of the automatic backups, the newest per day, per ISO week and per month remains, as many as set; older ones are removed after every automatic backup. Backups made by hand stay until someone deletes them.
- **Keep only the newest locally:** only possible with an off-site copy whose last copy succeeded ([Off-site backup](backup-offsite.md)); otherwise the normal retention applies.
- **Minimum storage space** (default 1 GB): if less is free in the backup folder, no backup begins.
- In active **maintenance mode** the schedule and the test restore pause.

## Storage space and location

The app shows how large the data is today, a **projection** for the chosen retention (every backup is complete), how much the backups take up and how much is free; it warns when less is free than the minimum or than two more backups.

If the backup folder is on the **same disk** as the data, a broken disk takes both. The app warns when it sees this. Stick to the **3-2-1 rule**: 3 copies of your data, on 2 different media, 1 copy off site. As the backups are encrypted, they may go into a cloud; the emergency sheet does not.

## Notices on problems

Admins get one notice per incident (e.g. an e-mail, if the app sends them) when a backup **failed**, when the last successful one is **older than 2 days** while the schedule is on, and when a **test restore failed**.

## Test restore

A backup is only good if it can be restored. So the app restores the newest backup as a trial **on Sundays at 04:00** (adjustable) into a temporary folder – the running app stays untouched – checks it (checksum, decryption, counts, each source's own check such as the SQLite integrity check) and cleans up. **Test restore now** starts it immediately.

The result is shown per backup and as a traffic light: **green** = last test successful and at most 8 days old, **yellow** = older or never, **red** = failed. The test needs the current key.

## Restoring

### How it proceeds

- Every source is first restored into a **separate staging folder**. Only when everything has worked are the sources put in place, one after the other; if one fails, those before are undone. If something aborts – error, wrong key, too little space – the previous state stays **unchanged**.
- Checked are: the checksum, the decryption (the check value at the end of the file notices any change), the number of items per source and each source's own check.
- Details of the backups themselves (last automatic backup, checks, test results) stay as they are now; schedule and retention come from the backup. Right after a restore nothing is caught up.

### On the running system

1. Choose the backup and look at the comparison (versions then and now). If this installation's key doesn't match the backup, enter the one from the matching emergency sheet.
2. Confirm that the current state will be replaced.
3. The app switches **maintenance mode** on, backs up the **current state** first (kind "before a restore") and then restores. You can deselect the backup beforehand; if it fails, nothing is replaced and you are asked whether to restore without it. Without a backup beforehand, each source keeps its previous state next to it (`….before-restore-…`).
4. Afterwards maintenance mode is off again, and the app may restart.

### With another key than the one in place

A backup records the fingerprint of the key it was made with, and the **check word** sealed with it. When that fingerprint differs from this installation's key – after a key change, on another machine, or on a new machine without a key file – the restore asks for the key from the **emergency sheet** of that backup.

1. Enter the key as printed on the sheet (43 characters in groups of four; spaces don't count). **Check key** compares it with the backup's fingerprint and reads the check word with it – before anything is touched. A key of the wrong form, with another fingerprint, or one that can't read the check word is refused, and nothing changes.
2. Choose what happens with the key afterwards:
   - **Re-encrypt to the current key** (default when a key is in place and its emergency sheet was downloaded): the key file stays as it is; after the data is in place, every encrypted value (mail password, second factors, package secrets …) is sealed anew with the current key, the same way as a key change. The emergency sheet in your drawer stays valid, and newer backups made with the current key stay readable. If it is interrupted, the next start finishes it.
   - **Use the key from the emergency sheet** (default on a new machine without a key file, or when no emergency sheet was downloaded for the current key): that key becomes this installation's key. A key file in place is moved aside as `server.key.before-restore-<time>`, never deleted.
3. The restore runs as above. Its last step, **Key and encrypted values**, shows which key is in place now and whether every encrypted value can be read; if not, it names the kinds that can't, and the Workbench page "Encryption" lists them with where to enter them again.

Afterwards download a new emergency sheet: the restore brought back the record of the sheet from the time of the backup, so the overview asks for one, and the new sheet carries a new emergency code.

### On a new machine, without internet

Restoring needs **no internet access**. Keep in a safe place: the backup file (`.backup`), the key (key file or emergency sheet), the app's image or installation in the same or a newer version, and your configuration.

1. Install the app anew and bring the backup file into the backup folder: **Upload a backup …** on the Workbench page "Backup", or copy it there by hand (the `.json` next to it, if you have it; it is not needed). An upload never overwrites a backup of the same name, must be a backup file of this format and keeps the minimum storage space free; an aborted upload leaves nothing behind.
2. In the app's setup choose restoring from a backup and enter the key from the emergency sheet (spaces don't count); it is checked as described above and put in place as this installation's key. Without a `.json`, the app reads versions and counts from the backup itself once the key fits.
3. Restore. Then sign in with the credentials from the time of the backup.

## Not provided for

Getting single files back from a backup directly isn't possible; restore it on a second, temporary installation instead. Copying backups off site over WebDAV: see [Off-site backup](backup-offsite.md).

## For app developers

`@basis-app/server/backup` holds the backup alone (`Backups`, `backupRoutes`, `folderSource`, `sqliteSource`, `fromNode`, `toNode` …) and needs nothing but Node.js, so an app can ship it without accounts and passkeys. The page for it is `BackupPage` in `@basis-app/workbench`.

A restore exchanges the database file while the app runs. `reopenableStore` of `@basis-app/server` makes that possible: every part of the app keeps the same store, and its calls reach the new file afterwards.

```ts
const path = "/data/app.db";
const { store, close, reopen } = reopenableStore(() => sqliteStore({ path }));
// … build accounts, sessions and settings on `store` as usual
const source = sqliteSource({ path, countTables: ["accounts"], close, reopen });
```

While the file is exchanged, a call fails with `StoreClosed`; answer it with 503, "please wait". When the restored database does not open, for example because it comes from a newer version, the one before is put back. What the app keeps in memory still knows the old data, so start the app anew in `afterRestore`.

An app can put its own parts into the page: `routes` (its own calls when its routes have other names), `fileEnding`, `state` (when the app holds it), `head`, `section` (draws each section, e.g. folding ones) with `top` for a jump bar, `notices`, `stateBefore` and `stateAfter`, `storageFacts`, `locationFacts`, `restore`, `offsite`, `saving` and `onOff` (its own save bar and switch for the schedules), and `list` with the columns "Content" and "Off site", more rows, room around the list and its own words after a download.

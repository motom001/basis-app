# Off-site backup

**English** · [Deutsch](backup-offsite.de.md)

From Ablago's manual (`sicherung-ausser-haus.md`), cut down to what `@basis-app/server` does. The app decides where the settings appear (Workbench → Backup → Off site).

A backup in the app's own backup folder protects against accidental deletion and a broken update. Only a copy in another place helps against **fire, theft or a disk failure**. Stick to the **3-2-1 rule**:

- **3** copies of your data (the data itself and two backups),
- on **2** different media (for example the device and a NAS),
- **1** of them off site (a cloud folder, a NAS at a friend's or at the office).

The app brings every backup off site **itself** if you wish, over **WebDAV** – Nextcloud, many NAS and many hosting providers offer it.

## How it works

1. **Locally first:** the app backs up into the backup folder as always – fast and independent of the network. A slow or missing network never prevents a backup.
2. **Then in the background:** the **encrypted** backup file goes to the target, next to it a **slim metadata file** (`.json`): file name, size, checksum (SHA-256), time, kind and the key's fingerprint – without names, versions, counts or who started it.
3. **Checking:** the app asks the target for the size of the copy. With **Check: checksum** it reads the whole copy back and compares its SHA-256 – safer, but it doubles the traffic.
4. **Retries:** if a copy fails, the app tries again after 1, 5 and 30 minutes, 2 and 6 hours. The local backup is not affected.

The key is **never** sent to the target. Whoever only has the copy can neither read it nor change it unnoticed (AES-256-GCM).

## State per backup

| State      | Meaning                                                                                                 |
| ---------- | ------------------------------------------------------------------------------------------------------- |
| in transit | The copy is waiting or on its way, or it failed once and the next attempt is planned (with the reason). |
| copied     | Arrived at the target; size confirmed, or checksum confirmed when the copy was read back.               |
| failed     | All attempts failed, or a retry can't help (sign-in refused, checksum wrong). With the reason.          |

**Copy again** starts a failed copy anew.

## Notices

Every admin gets **one e-mail per incident** when

- a copy has **finally failed**, or
- a newer backup has been waiting for its copy for more than **2 days**.

The e-mail names only the target, never user or password. A single failed attempt that the next retry fixes only shows in the Workbench.

## Retention

**Nothing is deleted locally because the copy has arrived.** Local means fast restoring, off site means protection if the device is lost. If space is tight, choose **Keep only the newest locally** in the backup schedule: it is only possible while the last copy succeeded, no copy has failed since and none has been waiting for more than 2 days. A backup whose copy is still on its way stays locally until it has arrived (at most 2 days).

At the target, the app **deletes nothing** by default. **Delete old backups at the target** applies the same rule as locally (by default 7 daily, 4 weekly, 3 monthly) to automatic backups; backups made by hand stay. But the account then needs the right to delete – and someone who takes over the app could delete the copies too (see below).

## Backups at the target and fetching one back

**Backups at the target** lists what the target holds, marked when it is also in the local backup folder. **Fetch back** copies a backup into the backup folder: the app checks **size and checksum** against the metadata at the target and only then puts it there. Afterwards **Check**, **Download** and **Restore** work as for every local backup (see [Backup and restore](backup.md)). Without the `.json` at the target the app refuses: download the file from the target by hand then.

The backup folder needs as much free space as the backup is large.

## Setting up

1. Enter the **address** of the WebDAV folder (for Nextcloud `https://cloud.example.org/remote.php/dav/files/sam/`), a **folder** below it (created if missing, e.g. `backups/app`), **user** and **password**, and save. Changing or removing the target needs a **fresh sign-in**.
2. The address must begin with `https://`. `http://` is only allowed for a device in the home network (private addresses, `.local`, `.lan`, names without a dot). User and password go into their own fields, never into the address. Redirects are not followed.
3. The app stores the password **encrypted** with the app's key and never shows it again. Leave the field empty to keep it.
4. **Test connection** signs in with the stored details, creates the folder if needed and writes and deletes a small test file.
5. **Back up now** and watch the copy arrive.

## Deletion protection against ransomware

If someone takes over the app, they also know the stored credentials of the target. So that they **can't delete or overwrite** the copies, give the app as few rights as possible:

- Use a **separate user** just for the backups, with access only to this folder.
- Switch on **versioning or snapshots** at the target that this user can't delete (NAS snapshots, snapshots at the hosting provider).
- Leave **Delete old backups at the target** off and set up the retention at the target itself (the NAS's clean-up rule), or tidy up by hand now and then.

# Encryption and the emergency sheet

**English** · [Deutsch](encryption.de.md)

Passwords and other secrets the app keeps – the mail server password, the secrets of two-factor sign-in, secret fields of package settings – are encrypted in the database. The key for this lies in a **separate file**, never in the database. A stolen database or backup alone therefore reveals no secrets. It comes from Ablago; `@basis-app/server` holds the logic and the routes, the app shows the page **Workbench → Encryption**.

## The key file

The key lives in its own **secrets folder**, ideally a volume of its own, e.g. in a Compose file:

```yaml
- /volume1/docker/app/secrets:/secrets
```

On the very first start the app creates the key there (`server.key`, readable only by the app). An app can instead leave it to the Workbench: **Workbench → Encryption → Create key** – no restart needed. The page then shows the state **present** and the key's **fingerprint** (e.g. `5E27-9473-05C5-D6A0`). The database holds only this fingerprint, so the app notices when the key is missing or is another one.

The page warns when the secrets folder lies on the same volume as the data: then every copy of the data holds the key too, and in a container it may be lost on the next update.

!!! warning "Back up the key separately"
Keep the emergency sheet (below) or a copy of the key file in a safe place, apart from the backups. Without the key the secrets in a backup cannot be read.

## What is encrypted

The section **What is encrypted** counts every kind of encrypted value – also with 0. The app and its packages register their kinds, for example:

| Kind                                     | Where you enter it again                       |
| ---------------------------------------- | ---------------------------------------------- |
| **Email sending** (mail server password) | Workbench → Email and address                  |
| **Two-factor sign-in**                   | reset under Users; the person sets it up again |
| **Package settings (secrets)**           | in the package's settings                      |

Values that cannot be read with the key in place, and values stored without encryption, are listed below under _Unreadable or unencrypted values_, with where to enter them again. Backups are encrypted with a key derived from this one; a **check word** shows after a restore whether the right key is in place.

## States

| State             | Meaning                                                                          | What to do                                                                                                |
| ----------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| **missing**       | There has never been a key.                                                      | Create a key.                                                                                             |
| **present**       | Everything is fine.                                                              | –                                                                                                         |
| **lost**          | There was a key, but the file is missing.                                        | Put the file from your copy back and restart. If it is lost, create a new key and enter the secrets anew. |
| **doesn't match** | The secrets folder holds another key than the one the values are encrypted with. | Put the right file there and restart – or remove the wrong one, restart and create a new key.             |

## Changing the key

If the key could have become known – for instance because a printed emergency sheet was lost – **Workbench → Encryption → Change key**:

1. the app creates a new key next to the old one,
2. encrypts every registered value anew (values stored without encryption get encrypted on the way),
3. sets the check word anew and
4. replaces the key file. The old key is not kept.

If the change stops halfway (power cut), nothing is lost: every value can be read with the old or the new key, and the next start or another **Change key** finishes it. Values that were unreadable before stay as they are; the app says how many. Afterwards download a **new emergency sheet** and make a new backup – older backups still need the old sheet.

## Restoring a backup made with another key

A backup made with another key – before a key change, or on another machine – is restored with the key from its emergency sheet. The restore checks that key against the backup's fingerprint and check word before it touches anything, and afterwards either **re-encrypts** every value to the key in place (the default when its emergency sheet was downloaded: the key file and your sheet stay valid) or **puts the sheet key in place** (on a new machine, or by choice; the previous key file is kept as `server.key.before-restore-<time>`). The overview then shows whether every value can be read. Details: [Backup and restore](backup.md#with-another-key-than-the-one-in-place).

## Emergency sheet

Creating the key, downloading the sheet, changing the key and allowing the emergency code from the internet each need a fresh sign-in: if yours is older, the app asks you to confirm it first.

**Download emergency sheet** creates a PDF of one A4 page in **your language** with:

1. the **key** in groups of four for typing, with a line naming easily confused characters (`0` and `O`, `l`, `I` and `1`, `-` and `_`),
2. its **fingerprint**,
3. the **address** of the app,
4. **Locked out?** – the **emergency code**: 28 characters in groups of four and the address with `/emergency`.
5. **Whom to ask?** – the [trusted people](#trusted-people), when there are any.

**Every sheet has a new emergency code.** Only a hash of it is stored; the code of an earlier sheet stops working at once. So always keep the sheet downloaded last. The page shows when and by whom it was last downloaded. Until a sheet for the current key has been downloaded – or after its code was used – a notice appears on the overview, and the automatic backup cannot be switched on.

**Keeping it:** printed in a safe place or as a PDF in a password safe – separately from the device and not next to the backups. Whoever has the sheet can read the backups.

## Trusted people

People you trust, such as someone in the family, should know that the app exists and whom to ask when you cannot be reached. Add them as **trusted people** (at most 10): they stand on the emergency sheet under **Whom to ask?** with name, e-mail address and an optional note. They get **no account, no right and no link**.

![Trusted people in the Workbench](../screenshots/workbench/trusted-people-en.png)

![The emergency sheet with “Whom to ask?”](../screenshots/server/emergency-sheet-trusted.png)

- **One short mail, without a link.** When you add someone, they get a plain-text mail: who added them, that the app exists, and to contact you if you cannot be reached. A changed address gets the mail anew; a removed person who had a mail gets a short note. The note never goes into a mail. Without e-mail sending the mail waits and goes out once sending is set up.
- **At most 20 mails a day**, so the list cannot be used to send mail to strangers. Removing always works, over the limit without a mail.
- Names and notes must not look like links (`://`, `www.`, `@` in a name).
- **Changes need a fresh sign-in** and are in the log (`trusted-person.add`, `.change`, `.remove`, `.mail`) with a shortened address only.
- After a change the page says the **sheet is out of date** until you download it again: print the new one and destroy the old.

For apps: `new TrustedPeople({ settings, short: store.short, log, clock, app, mailer: () => mail.mailer() })`, given to `encryptionRoutes({ …, trustedPeople })`, serves `GET`/`POST /api/encryption/trusted-people` and `PUT`/`DELETE …/trusted-people/:id`, and puts them on the sheet. The Workbench shows them with `<TrustedPeople texts={…} />` (`@basis-app/workbench/trusted-people.css`). Call `trustedPeople.deliver()` once mail sending is set up, for the mails that wait.

## Getting back in with the emergency code

1. Open the address from the sheet **in the home network**, e.g. `http://nas.home.arpa:8080/emergency`. From the internet it only works if an admin allowed it (setting under sign-in protection).
2. Type in the **emergency code**. Upper and lower case, spaces and hyphens don't count. **Not the key** – that never belongs in the browser.
3. If you mistype, it says "The emergency code was wrong", and input is **blocked for 30 seconds** – only for your device or connection.
4. If the code is correct, choose the **account** for which you set a new password. Only active admins are offered.
5. Set the **new password**. The app ends all sign-ins of this account and resets its two-factor sign-in.
6. **Sign in** with the new password, then download a **new emergency sheet** – the old code works only once.

The admins are told before anything changes (if the app sends mail), many wrong codes are reported bundled, and the log records everything. Without an emergency sheet the [RESCUE file](../guides/server.md) on the device is the second way in.

!!! warning "Emergency sheet lost or stolen?"
Download a new emergency sheet at once: then the old code no longer works. Also change the key, because it was on the sheet too.

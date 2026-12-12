# Recycle bin

**English** · [Deutsch](recycle-bin.de.md)

What a person deletes goes into the recycle bin – together with what belongs to it. After the set retention, the app deletes it for good. Which items there are (Ablago: folders and documents) is up to the app; the bin works the same for all of them.

- Every person sees in their **recycle bin** only what **they themselves** deleted, and can restore it or delete it for good.
- Under **Workbench → Recycle bin** an administrator sees everything, with "deleted by": at the top **Empty recycle bin** and a line saying how long deleted items stay, below it search, filters and the deleted items.
- **Search, filter, several at once:** the search field finds titles; you can filter by _kind_, _deleted by_ and when deleted. With the ticks in front of the entries, **Restore (n)** and **Delete for good (n)** apply to all selected ones – one after the other; whatever didn't work stays selected and is listed with the reason above.

## Retention

Under **Workbench → Keep data safe → Settings** you set in the section **Recycle bin** how many days deleted items stay (default: 30, at most 3650). The app tidies up hourly. A new value also applies to what is in the bin already.

**0 days switches the recycle bin off:** deleting is then final straight away. What is currently in the bin is deleted for good on saving – the Workbench asks first.

Every person can set under My account that their recycle bin is **emptied on sign-out**.

## What applies in the recycle bin

- Items in the bin appear nowhere else: not in lists, counters, search, pickers or the API.
- They don't block **unique values**: a new item may get the same invoice number.
- **Restore** brings back what belongs to an item. If a unique value has been taken in the meantime, the app decides what happens (Ablago: the item lands under _To do_).
- Items **deleted together** – several chosen at once, or an item with what belongs to it – come back together and are deleted for good together.
- Every step – into the bin, restored, deleted for good (by hand, emptied, on sign-out, switched off or after expiry) – is recorded in the log, without titles and contents.
- If a person's account is removed, what they have in the bin is deleted for good.

## For developers

The app passes its item kinds to `RecycleBin` (`@basis-app/server`): `{ kind, moveToBin(ids), restore(ids), purge(ids), related?(id), describe?(ids) }`. The bin keeps only entries (who deleted what when, and the batch); the kind hides, brings back and deletes its items. The app calls `delete(items, actor)` instead of deleting, `onSignOut(accountId)` on sign-out, `onAccountRemoved(accountId)` before removing an account, and `start()` once for the hourly expiry. The routes (`recycleBinRoutes`) answer under `/api/recycle-bin`.

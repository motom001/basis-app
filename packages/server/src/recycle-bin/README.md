# Recycle bin (#34)

From Ablago's `server/src/loeschen/` (the generic part of `papierkorb.ts`, `loeschen.dienst.ts`,
`mit-verknuepften.ts`). What a person deletes stays here for a number of days, then it is deleted for good.

- `recycle-bin.ts` – `RecycleBin`: delete (into the bin as one batch, or final with 0 days), list, restore, delete
  for good, empty, retention, empty on sign-out, expiry (`purgeExpired`, `start`/`stop`).
- `types.ts` – the ports (`Actor`, `SettingsPort`, `LogPort`, `Clock`) and `ItemKind`, the contract of an app's kind.
- `repo.ts` – `RecycleBinRepo` and the in-memory one; `sqlite.ts` – SQLite and `RECYCLE_BIN_MIGRATION`.
- `routes.ts` – JSON routes, `handle(request)`.
- `texts.ts` – English and German.

**Rules**

- The bin keeps entries, never the items: the app's `ItemKind` hides, restores and purges them. Items in the bin
  appear nowhere else and block no unique values – that is the kind's contract.
- One `delete` call is one batch, with everything `related` says goes along; a batch comes back and goes for good
  as a whole.
- Each person sees and acts on only what they deleted; admins with `all` on everything.
- Every step goes to the log with kinds, ids and counts, never titles or contents.

**Left in Ablago:** folders and documents as kinds, archive mode (retention periods), the deletion log with its
CSV/PDF view (`loeschprotokoll.ts`), the link tree of "delete with linked folders" (`baum.ts`), turned-into posts,
sample folders (`beispiele.ts`), the history of deleted folders.

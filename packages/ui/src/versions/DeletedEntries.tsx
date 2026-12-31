import { useId, useState } from "react";
import { Disclosure } from "../parts/Disclosure.js";

/**
 * DeletedEntries (after Ablago's GeloeschteEintraege, #625): below a list, what was deleted from it,
 * when and by whom. A record, not a recycle bin: nothing comes back from here. Shows nothing while
 * nothing was deleted.
 */
export interface DeletedEntry {
  readonly item: string;
  readonly name: string;
  readonly at: number;
  readonly who: string;
}

export interface DeletedEntriesTexts {
  readonly title: string;
  readonly line: string;
}

export const DELETED_ENTRIES_TEXTS_EN: DeletedEntriesTexts = {
  title: "Deleted entries ({count})",
  line: "deleted on {time} by {who}",
};

export const DELETED_ENTRIES_TEXTS_DE: DeletedEntriesTexts = {
  title: "Gelöschte Einträge ({count})",
  line: "gelöscht am {time} von {who}",
};

export function DeletedEntries({
  entries,
  locale,
  texts = DELETED_ENTRIES_TEXTS_EN,
}: {
  readonly entries: readonly DeletedEntry[];
  readonly locale?: string;
  readonly texts?: DeletedEntriesTexts;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  if (entries.length === 0) return null;
  return (
    <div className="ba-deleted">
      <Disclosure
        shape="row"
        open={open}
        controls={id}
        onToggle={() => {
          setOpen(!open);
        }}
      >
        {texts.title.replace("{count}", String(entries.length))}
      </Disclosure>
      <ul id={id} hidden={!open}>
        {entries.map((entry) => {
          const time = new Date(entry.at).toLocaleString(locale, {
            dateStyle: "medium",
            timeStyle: "short",
          });
          return (
            <li key={`${entry.item} ${String(entry.at)}`}>
              <strong>{entry.name}</strong>{" "}
              <span>
                {texts.line.replace("{time}", () => time).replace("{who}", () => entry.who)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

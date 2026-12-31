import { useState } from "react";
import {
  EntryList,
  LIST_SEARCH_TEXTS_DE,
  LIST_SEARCH_TEXTS_EN,
  ListEntry,
  ListSearch,
  Marked,
  NoHits,
  useListSearch,
} from "@basis-app/ui";
import type { Say } from "../example.js";

export default function RoomSearch({ say }: { readonly say: Say }) {
  const [rooms] = useState(() => [
    say("Küche", "Kitchen"),
    say("Wohnzimmer", "Living room"),
    say("Schlafzimmer", "Bedroom"),
    say("Bad", "Bathroom"),
    say("Flur", "Hall"),
  ]);
  const [sources] = useState(() => (room: string) => [{ where: "", text: room, title: true }]);
  const { query, setQuery, hits, searching } = useListSearch(rooms, sources);
  const texts = say(LIST_SEARCH_TEXTS_DE, LIST_SEARCH_TEXTS_EN);
  return (
    <>
      <ListSearch
        label={say("Räume durchsuchen", "Search rooms")}
        placeholder={say("Raum suchen …", "Search a room …")}
        value={query}
        onChange={setQuery}
        count={hits.length}
        active={searching}
        total={say("5 Räume", "5 rooms")}
        texts={texts}
      />
      {hits.length === 0 ? (
        <NoHits onReset={() => setQuery("")} texts={texts} />
      ) : (
        <EntryList>
          {hits.map(({ item, title }) => (
            <ListEntry
              key={item}
              title={<Marked parts={title} text={item} />}
              href="#example-search-field"
            />
          ))}
        </EntryList>
      )}
    </>
  );
}

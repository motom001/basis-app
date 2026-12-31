import { useState } from "react";
import {
  EntryList,
  FilterCheck,
  FoundIn,
  LIST_SEARCH_TEXTS_DE,
  LIST_SEARCH_TEXTS_EN,
  ListEntry,
  ListSearch,
  Marked,
  NoHits,
  useListSearch,
  type SearchSource,
} from "@basis-app/ui";
import type { Say } from "../example.js";

interface Device {
  readonly name: string;
  readonly room: string;
  readonly note: string;
  readonly online: boolean;
}

export default function DeviceSearch({ say }: { readonly say: Say }) {
  const [devices] = useState<Device[]>(() => [
    {
      name: say("Heizkörper", "Radiator"),
      room: say("Bad", "Bathroom"),
      note: say("Im Herbst entlüften", "Bleed it in autumn"),
      online: true,
    },
    {
      name: say("Stehlampe", "Floor lamp"),
      room: say("Wohnzimmer", "Living room"),
      note: say("Steht neben der Heizung", "Stands beside the radiator"),
      online: true,
    },
    { name: say("Türkontakt", "Door contact"), room: say("Flur", "Hall"), note: "", online: false },
  ]);
  const [sources] = useState(() => (device: Device): SearchSource[] => [
    { where: "", text: device.name, title: true },
    { where: say("Raum", "Room"), text: device.room },
    { where: say("Notiz", "Note"), text: device.note },
  ]);
  const { query, setQuery, hits, searching } = useListSearch(devices, sources);
  const [offline, setOffline] = useState(false);
  const shown = hits.filter((hit) => !offline || !hit.item.online);
  const texts = say(LIST_SEARCH_TEXTS_DE, LIST_SEARCH_TEXTS_EN);
  return (
    <>
      <ListSearch
        label={say("Geräte durchsuchen", "Search the devices")}
        placeholder={say("Name, Raum, Notiz …", "Name, room, note …")}
        value={query}
        onChange={setQuery}
        count={shown.length}
        active={searching || offline}
        total={say("3 Geräte", "3 devices")}
        filters={
          <FilterCheck checked={offline} onChange={setOffline}>
            {say("Nur nicht erreichbare", "Only what is not reachable")}
          </FilterCheck>
        }
        texts={texts}
      />
      {shown.length === 0 ? (
        <NoHits
          onReset={() => {
            setQuery("");
            setOffline(false);
          }}
          texts={texts}
        />
      ) : (
        <EntryList>
          {shown.map(({ item, title, places }) => (
            <ListEntry
              key={item.name}
              title={<Marked parts={title} text={item.name} />}
              sub={places.length > 0 ? <FoundIn places={places} texts={texts} /> : item.room}
              href="#example-list-search"
            />
          ))}
        </EntryList>
      )}
    </>
  );
}

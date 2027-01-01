import { useState } from "react";
import {
  Icon,
  SEARCH_RESULTS_TEXTS_DE,
  SEARCH_RESULTS_TEXTS_EN,
  SearchField,
  SearchResults,
  searchList,
  useSearchResults,
  type SearchResult,
} from "@basis-app/ui";
import type { Say } from "../example.js";

export default function HouseSearch({ say }: { readonly say: Say }) {
  const [query, setQuery] = useState(say("heizung", "heating"));
  const here = "#example-search-results";
  const settings: SearchResult[] = [
    {
      id: "night",
      path: [say("Heizung", "Heating")],
      label: say("Nachtabsenkung", "Cooler at night"),
      text: say("Ab wann es nachts kühler wird.", "From when it gets cooler at night."),
      value: "22:30",
      href: here,
      icon: <Icon name="settings" />,
    },
  ];
  const devices: SearchResult[] = [say("Bad", "Bathroom"), say("Küche", "Kitchen")].map((room) => ({
    id: room,
    path: [room],
    label: say("Heizkörper", "Radiator"),
    kind: say("Gerät", "Device"),
    text: say("Hängt an der Heizung im Keller.", "Runs on the heating in the basement."),
    href: here,
    icon: <Icon name="plug" />,
  }));
  const manual: SearchResult[] = [
    {
      id: "bleed",
      label: say("Heizung entlüften", "Bleed the heating"),
      kind: say("Handbuch", "Manual"),
      text: say(
        "Einmal im Herbst, mit dem kleinen Schlüssel.",
        "Once in autumn, with the small key.",
      ),
      href: "https://basis-app.de",
      external: true,
      icon: <Icon name="book-open" />,
    },
  ];
  const fitting = (items: SearchResult[]) =>
    searchList(
      items,
      (item) =>
        [item.label, item.path?.join(" "), item.text, item.value].map((text) => ({
          where: "",
          text: text ?? "",
        })),
      query,
    ).map((hit) => hit.item);
  const groups = [
    { id: "settings", label: say("Einstellungen", "Settings"), items: fitting(settings) },
    { id: "devices", label: say("Geräte", "Devices"), items: fitting(devices) },
    { id: "manual", label: say("Handbuch", "Manual"), items: fitting(manual) },
  ];
  const count = groups.reduce((sum, group) => sum + group.items.length, 0);
  const data = {
    groups,
    words: query,
    status:
      count > 0
        ? say(`${count} Treffer`, `${count} results`)
        : say("Nichts passt.", "Nothing fits."),
    note: say("sucht in Pfad, Erklärung und Wert", "searches path, explanation and value"),
    texts: say(SEARCH_RESULTS_TEXTS_DE, SEARCH_RESULTS_TEXTS_EN),
  };
  const control = useSearchResults(data);
  const label = say("Haus durchsuchen", "Search the house");
  return (
    <div onKeyDown={control.onKeyDown}>
      <SearchField
        label={label}
        value={query}
        onChange={(next) => {
          setQuery(next);
          control.reset();
        }}
      />
      {query.trim() && <SearchResults data={data} control={control} label={label} />}
    </div>
  );
}

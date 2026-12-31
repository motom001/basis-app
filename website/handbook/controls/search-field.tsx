import { useState } from "react";
import { SearchField } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function RoomSearch({ say }: { readonly say: Say }) {
  const [query, setQuery] = useState("");
  return (
    <SearchField
      label={say("Räume durchsuchen", "Search rooms")}
      placeholder={say("Raum suchen …", "Search a room …")}
      value={query}
      onChange={setQuery}
      clearText={say("Suche leeren", "Clear search")}
    />
  );
}

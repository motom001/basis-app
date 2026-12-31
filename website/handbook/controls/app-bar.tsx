import { useState } from "react";
import { APP_BAR_TEXTS_DE, APP_BAR_TEXTS_EN, AppBar } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function Bar({ say }: { readonly say: Say }) {
  const [query, setQuery] = useState("");
  const texts = say(APP_BAR_TEXTS_DE, APP_BAR_TEXTS_EN);
  return (
    <AppBar
      brand={<strong>{say("Demohaus", "Demo house")}</strong>}
      home="#example-app-bar"
      appName={say("Demohaus", "Demo house")}
      areas={[
        { id: "rooms", label: say("Räume", "Rooms"), href: "#example-app-bar" },
        { id: "workbench", label: texts.workbench, href: "#example-app-bar" },
      ]}
      current="rooms"
      search={{
        value: query,
        onChange: setQuery,
        label: say("Räume durchsuchen", "Search your rooms"),
        placeholder: say("Suchen in deinen Räumen …", "Search in your rooms …"),
        shortcut: false,
      }}
      texts={texts}
    />
  );
}

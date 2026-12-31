import { useState } from "react";
import {
  Button,
  EntryList,
  ListEntry,
  ListHead,
  START_PAGE_TEXTS_DE,
  START_PAGE_TEXTS_EN,
  StartPage,
  Tile,
  type PlacedTile,
  type StartTile,
} from "@basis-app/ui";
import type { Say } from "../example.js";

export default function Start({ say }: { readonly say: Say }) {
  const [layout, setLayout] = useState<readonly PlacedTile[] | null>(null);
  const [arranging, setArranging] = useState(false);
  const here = "#example-start-page";
  const number = (key: string, name: string, value: number, sub: string): StartTile => ({
    key,
    name,
    content: <Tile href={here} title={name} value={value} sub={sub} />,
  });
  const last = say("Zuletzt geöffnet", "Opened last");
  const tiles: StartTile[] = [
    number("tasks", say("Aufgaben", "Tasks"), 3, say("bis Sonntag", "until Sunday")),
    number("devices", say("Geräte", "Devices"), 48, say("in 12 Räumen", "in 12 rooms")),
    {
      key: "last",
      name: last,
      size: "medium",
      content: (
        <EntryList label={last}>
          <ListEntry title={say("Bad", "Bathroom")} sub={say("Heizung", "Heating")} href={here} />
          <ListEntry title={say("Flur", "Hall")} sub={say("Licht", "Light")} href={here} />
        </EntryList>
      ),
    },
    { ...number("messages", say("Meldungen", "Messages"), 2, say("neu", "new")), offered: true },
  ];
  return (
    <>
      <ListHead
        title={say("Startseite", "Start page")}
        action={
          !arranging && (
            <Button small onClick={() => setArranging(true)}>
              {say("Anpassen", "Arrange")}
            </Button>
          )
        }
      />
      <StartPage
        tiles={tiles}
        layout={layout}
        onChange={setLayout}
        arranging={arranging}
        onArranging={setArranging}
        texts={say(START_PAGE_TEXTS_DE, START_PAGE_TEXTS_EN)}
      />
    </>
  );
}

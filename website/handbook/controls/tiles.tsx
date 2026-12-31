import { Tag, Tile, Tiles } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function Overview({ say }: { readonly say: Say }) {
  const locale = say("de", "en");
  return (
    <Tiles>
      <Tile
        href="#example-tiles"
        title={say("Geräte", "Devices")}
        value={1248}
        locale={locale}
        sub={say("in 12 Räumen", "in 12 rooms")}
        extra={<Tag tone="warn">{say("2 nicht erreichbar", "2 not reachable")}</Tag>}
      />
      <Tile
        href="#example-tiles"
        title={say("Aufgaben", "Tasks")}
        value={0}
        empty={say("Nichts zu tun", "Nothing to do")}
        emptyIsGood
      />
      <Tile
        href="#example-tiles"
        title={say("Meldungen", "Messages")}
        value={null}
        pendingText={say("Wird gezählt", "Counting")}
      />
    </Tiles>
  );
}

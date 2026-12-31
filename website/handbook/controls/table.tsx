import { Button, TABLE_TEXTS_DE, TABLE_TEXTS_EN, Table, Tag, useSelection } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function Devices({ say }: { readonly say: Say }) {
  const offline = <Tag tone="warn">{say("Nicht erreichbar", "Not reachable")}</Tag>;
  const devices = [
    {
      key: "lamp",
      name: say("Stehlampe", "Floor lamp"),
      room: say("Wohnzimmer", "Living room"),
      watts: 8,
    },
    { key: "heating", name: say("Heizung", "Heating"), room: say("Bad", "Bathroom"), watts: 450 },
    {
      key: "door",
      name: say("Türkontakt", "Door contact"),
      room: say("Flur", "Hall"),
      watts: null,
    },
  ];
  const selection = useSelection(devices.map((device) => device.key));
  return (
    <Table
      label={say("Geräte", "Devices")}
      columns={[
        { key: "name", title: say("Name", "Name") },
        { key: "room", title: say("Raum", "Room") },
        { key: "power", title: say("Leistung", "Power"), end: true },
      ]}
      rows={devices.map(({ key, name, room, watts }) => ({
        key,
        name,
        href: "#example-table",
        cells: { room, power: watts === null ? offline : `${String(watts)} W` },
      }))}
      empty={say("Noch keine Geräte", "No devices yet")}
      selection={selection}
      foot={
        <>
          <Button small disabled={!selection.some} onClick={selection.clear}>
            {say("Auswahl aufheben", "Clear selection")}
          </Button>
          <span role="status">
            {selection.chosen.length} {say("gewählt", "selected")}
          </span>
        </>
      }
      texts={say(TABLE_TEXTS_DE, TABLE_TEXTS_EN)}
    />
  );
}

import { Table } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function Consumption({ say }: { readonly say: Say }) {
  const rows = [
    { key: "fridge", name: say("Kühlschrank", "Fridge"), now: "48 W", today: "0.9", cost: "0.27" },
    { key: "washer", name: say("Waschmaschine", "Washer"), now: "0 W", today: "1.1", cost: "0.33" },
    { key: "server", name: "Server", now: "31 W", today: "0.7", cost: "0.21" },
  ];
  const number = (text: string) => say(text.replace(".", ","), text);
  return (
    <Table
      label={say("Stromverbrauch", "Power used")}
      columns={[
        { key: "name", title: say("Gerät", "Device") },
        { key: "now", title: say("Jetzt", "Now"), end: true },
        { key: "today", title: say("Heute", "Today"), end: true },
        { key: "cost", title: say("Kosten", "Cost"), end: true },
      ]}
      rows={rows.map(({ key, name, now, today, cost }) => ({
        key,
        name,
        cells: { now, today: `${number(today)} kWh`, cost: `${number(cost)} €` },
      }))}
      empty={say("Noch nichts gemessen", "Nothing measured yet")}
    />
  );
}

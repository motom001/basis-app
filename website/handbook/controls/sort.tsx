import { useState } from "react";
import { DragHandle, movedBeside, movedBy, useSort } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function RoomOrder({ say }: { readonly say: Say }) {
  const names: Readonly<Record<string, string>> = {
    kitchen: say("Küche", "Kitchen"),
    hall: say("Flur", "Hallway"),
    study: say("Arbeitszimmer", "Study"),
  };
  const [order, setOrder] = useState(["kitchen", "hall", "study"]);
  const [said, setSaid] = useState("");
  const change = (id: string, next: string[]) => {
    setOrder(next);
    setSaid(`${names[id]}: ${say("Platz", "place")} ${next.indexOf(id) + 1}`);
  };
  const sort = useSort({
    onDrop: (id, beside, side) => change(id, movedBeside(order, id, beside, side)),
  });
  return (
    <>
      <ol className="sorted">
        {order.map((id, index) => (
          <li key={id} {...sort.item(id)}>
            <DragHandle
              label={`${say("Verschieben", "Move")}: ${names[id]}`}
              title={say("Ziehen oder Pfeiltasten drücken", "Drag, or press the arrow keys")}
              start={(event) => sort.start(event, id)}
              onUp={index > 0 ? () => change(id, movedBy(order, id, -1)) : undefined}
              onDown={
                index < order.length - 1 ? () => change(id, movedBy(order, id, 1)) : undefined
              }
            />
            {names[id]}
          </li>
        ))}
      </ol>
      <p role="status">{said}</p>
    </>
  );
}

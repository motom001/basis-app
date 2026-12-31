import { useState } from "react";
import { Card, Disclosure, Facts } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function RoomFacts({ say }: { readonly say: Say }) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <Facts
        rows={[
          { label: say("Raum", "Room"), value: say("Küche", "Kitchen") },
          { label: say("Geräte", "Devices"), value: 12 },
          { label: say("Fläche", "Area"), value: "14 m²" },
        ]}
      />
      <Disclosure open={open} onToggle={() => setOpen(!open)} controls="room-expert">
        {say("Expertenmodus", "Expert mode")}
      </Disclosure>
      {open && (
        <p id="room-expert">
          {say("Hier steht, was man selten braucht.", "What people rarely need stands here.")}
        </p>
      )}
    </Card>
  );
}

import { useState } from "react";
import { Count, Tag } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function Tags({ say }: { readonly say: Say }) {
  const [chosen, setChosen] = useState(true);
  return (
    <p className="row">
      <Tag tone="good" dot>
        {say("verbunden", "connected")}
      </Tag>
      <Tag tone="info">{say("neu", "new")}</Tag>
      <Tag tone="warn">beta</Tag>
      <Tag tone="bad">{say("getrennt", "disconnected")}</Tag>
      <Tag>v1.4.0</Tag>
      {chosen && (
        <Tag
          onRemove={() => setChosen(false)}
          removeLabel={say("Küche entfernen", "Remove kitchen")}
        >
          {say("Küche", "Kitchen")}
        </Tag>
      )}
      <Count value={12} />
      <Count value={3} kind="waiting" />
      <Count value={1} kind="warning" />
    </p>
  );
}

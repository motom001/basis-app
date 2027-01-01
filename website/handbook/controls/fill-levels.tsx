import { Card, FillLevel, Tag } from "@basis-app/ui";
import type { Say } from "../example.js";

export default function Levels({ say }: { readonly say: Say }) {
  const marks = [
    { at: 0.9, tone: "warn", label: say("Warnung ab 90 %", "Warning from 90 %") },
    { at: 0.97, tone: "bad", label: say("Grenze bei 97 %", "Limit at 97 %") },
  ] as const;
  return (
    <Card>
      <FillLevel
        name={say("Sicherungen", "Backups")}
        detail={<code>/backup</code>}
        share={0.93}
        shareText={say("93 % belegt", "93 % used")}
        tone="warn"
        state={
          <Tag tone="warn" small>
            {say("wird knapp", "getting short")}
          </Tag>
        }
        marks={marks}
      >
        {say("930 GB belegt", "930 GB used")} · <strong>{say("70 GB frei", "70 GB free")}</strong>
      </FillLevel>
      <FillLevel
        name={say("Regenwasser", "Rainwater")}
        detail={say("Zisterne im Garten", "Tank in the garden")}
        share={0.62}
        shareText={say("62 % voll", "62 % full")}
      >
        {say("3.100 von 5.000 Litern", "3,100 of 5,000 litres")}
      </FillLevel>
    </Card>
  );
}

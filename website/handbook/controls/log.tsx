import { useState } from "react";
import { LiveSwitch, LogFilter, LogLine, LogLines, LogSelect, Tag } from "@basis-app/ui";
import type { Say } from "../example.js";

const NOW = new Date(2026, 4, 12, 18, 30);

export default function HouseLog({ say }: { readonly say: Say }) {
  const [level, setLevel] = useState("all");
  const [live, setLive] = useState(false);
  const [chosen, setChosen] = useState("");
  const lines = [
    {
      at: "2026-05-12T18:24:07",
      title: say("Backofen antwortet nicht", "Oven does not answer"),
      source: say("Geräte", "Devices"),
      bad: true,
    },
    {
      at: "2026-05-12T18:20:41",
      title: say("Raum „Küche“ geändert", "Room “Kitchen” changed"),
      source: say("Räume", "Rooms"),
      bad: false,
    },
  ];
  return (
    <>
      <LogFilter label={say("Protokoll filtern", "Filter the log")}>
        <LogSelect label={say("Stufe", "Level")} value={level} onChange={setLevel}>
          <option value="all">{say("Alle Stufen", "All levels")}</option>
          <option value="bad">{say("Nur Fehler", "Errors only")}</option>
        </LogSelect>
        <LiveSwitch label={say("Live", "Live")} on={live} onChange={setLive} />
      </LogFilter>
      <LogLines label={say("Protokoll", "Log")}>
        {lines
          .filter((line) => level === "all" || line.bad)
          .map((line) => (
            <LogLine
              key={line.at}
              at={line.at}
              now={NOW}
              language={say("de", "en")}
              tag={
                <Tag tone={line.bad ? "bad" : "info"} small>
                  {line.bad ? say("Fehler", "Error") : say("Info", "Info")}
                </Tag>
              }
              source={line.source}
              title={line.title}
              sub="Lena Muster"
              tone={line.bad ? "bad" : undefined}
              current={line.at === chosen}
              onSelect={() => setChosen(line.at)}
            />
          ))}
      </LogLines>
    </>
  );
}

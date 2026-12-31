import { useState } from "react";
import { duplicateCard, insertCard, moveCard, removeCard } from "@basis-app/rules";
import {
  CARD_FLOW_TEXTS_DE,
  CARD_FLOW_TEXTS_EN,
  CardCatalog,
  CardChoices,
  CardFlow,
  DIALOG_TEXTS_DE,
  DIALOG_TEXTS_EN,
  Icon,
  PICKER_TEXTS_DE,
  PICKER_TEXTS_EN,
} from "@basis-app/ui";
import type { Say } from "../example.js";

export default function EveningLight({ say }: { readonly say: Say }) {
  const rooms = [
    { id: "hall", label: say("im Flur", "in the hallway") },
    { id: "kitchen", label: say("in der Küche", "in the kitchen") },
  ];
  const [adding, setAdding] = useState(false);
  const [next, setNext] = useState(3);
  const [lanes, setLanes] = useState<Record<string, readonly { id: string; room: string }[]>>({
    do: [
      { id: "1", room: "hall" },
      { id: "2", room: "kitchen" },
    ],
  });
  const newId = () => {
    setNext(next + 1);
    return String(next);
  };
  return (
    <>
      <CardFlow
        label={say("Licht am Abend", "Light in the evening")}
        texts={say(CARD_FLOW_TEXTS_DE, CARD_FLOW_TEXTS_EN)}
        headingLevel={3}
        lanes={[
          {
            id: "when",
            title: say("Wenn", "When"),
            icon: <Icon name="activity" />,
            cards: [
              {
                id: "sunset",
                name: say("Sonnenuntergang", "Sunset"),
                icon: <Icon name="activity" />,
                sentence: [say("Die Sonne geht unter", "The sun goes down")],
                own: false,
              },
            ],
          },
          {
            id: "do",
            title: say("Dann", "Then"),
            icon: <Icon name="check" />,
            add: say("Schritt hinzufügen", "Add a step"),
            cards: (lanes.do ?? []).map((card) => ({
              id: card.id,
              name: say("Licht schalten", "Switch a light"),
              icon: <Icon name="lightbulb" />,
              sentence: [
                say("Schalte das Licht ", "Switch on the light "),
                {
                  id: "room",
                  label: say("Wo?", "Where?"),
                  text: rooms.find((room) => room.id === card.room)?.label ?? "",
                  edit: (close) => (
                    <CardChoices
                      options={rooms}
                      value={card.room}
                      onPick={(room) => {
                        setLanes({
                          do: (lanes.do ?? []).map((one) =>
                            one.id === card.id ? { ...one, room } : one,
                          ),
                        });
                        close();
                      }}
                    />
                  ),
                },
                say(" ein", ""),
              ],
            })),
          },
        ]}
        onAdd={() => setAdding(true)}
        onMove={(from, to) => setLanes(moveCard(lanes, from, to))}
        onDuplicate={(place) =>
          setLanes(duplicateCard(lanes, place, (card) => ({ ...card, id: newId() })))
        }
        onRemove={(place) => setLanes(removeCard(lanes, place))}
      />
      {adding && (
        <CardCatalog
          title={say("Schritt hinzufügen", "Add a step")}
          groups={[
            {
              title: say("Geräte", "Devices"),
              items: [
                {
                  id: "light",
                  label: say("Licht schalten", "Switch a light"),
                  icon: <Icon name="lightbulb" />,
                },
              ],
            },
          ]}
          onPick={() => {
            const place = { lane: "do", index: lanes.do?.length ?? 0 };
            setLanes(insertCard(lanes, place, { id: newId(), room: "hall" }));
            setAdding(false);
          }}
          onClose={() => setAdding(false)}
          dialogTexts={say(DIALOG_TEXTS_DE, DIALOG_TEXTS_EN)}
          pickerTexts={say(PICKER_TEXTS_DE, PICKER_TEXTS_EN)}
        />
      )}
    </>
  );
}

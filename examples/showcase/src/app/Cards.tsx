/**
 * An automation as cards that read like sentences: `CardFlow` and `CardCatalog` of
 * `@basis-app/ui` with the card functions of `@basis-app/rules`. Made-up data, nothing is saved.
 */
import {
  duplicateCard,
  insertCard,
  moveCard,
  removeCard,
  sentenceParts,
  type CardLanes,
} from "@basis-app/rules";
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
  type CardPlace,
  type FlowCard,
  type IconName,
} from "@basis-app/ui";
import type { Texts } from "@basis-app/workbench";
import { useState } from "react";

type T = Texts["t"];
const P = "showcase.blocks.cards";

interface DemoCard {
  readonly id: string;
  readonly kind: string;
  /** The chosen option of each value, or the typed text. */
  readonly values: Readonly<Record<string, string>>;
}

/** Each kind of card: its symbol and the options of its values; `null` is a free text. */
const KINDS: Readonly<
  Record<
    string,
    { readonly icon: IconName; readonly values: Readonly<Record<string, readonly string[] | null>> }
  >
> = {
  reading: { icon: "activity", values: { device: ["boiler", "wallbox"], state: ["fault", "off"] } },
  home: { icon: "house", values: { home: ["anyone", "nobody"] } },
  task: { icon: "user", values: { who: ["parents", "admin"], text: null } },
  light: { icon: "lightbulb", values: { room: ["hall", "kitchen"], onoff: ["on", "off"] } },
  note: { icon: "info", values: { who: ["parents", "admin"], text: null } },
};

const start = (t: T): CardLanes<DemoCard> => ({
  when: [{ id: "1", kind: "reading", values: { device: "boiler", state: "fault" } }],
  and: [{ id: "2", kind: "home", values: { home: "anyone" } }],
  do: [
    { id: "3", kind: "task", values: { who: "parents", text: t(`${P}.text1`) } },
    { id: "4", kind: "light", values: { room: "hall", onoff: "on" } },
  ],
  else: [{ id: "5", kind: "note", values: { who: "admin", text: t(`${P}.text2`) } }],
});

export function CardsDemo({ t, de }: { readonly t: T; readonly de: boolean }) {
  const [lanes, setLanes] = useState(() => start(t));
  const [next, setNext] = useState(6);
  const [adding, setAdding] = useState<string | null>(null);
  const [tested, setTested] = useState<CardPlace | null>(null);

  const change = (place: CardPlace, id: string, value: string) =>
    setLanes((now) => ({
      ...now,
      [place.lane]: (now[place.lane] ?? []).map((card, index) =>
        index === place.index ? { ...card, values: { ...card.values, [id]: value } } : card,
      ),
    }));
  const newId = () => {
    setNext(next + 1);
    return String(next);
  };

  const drawn = (card: DemoCard, place: CardPlace): FlowCard => {
    const kind = KINDS[card.kind];
    const runs = tested?.lane === place.lane && place.index >= tested.index;
    return {
      id: card.id,
      name: t(`${P}.${card.kind}`),
      icon: kind && <Icon name={kind.icon} />,
      own: place.lane !== "when",
      sentence: sentenceParts(t(`${P}.${card.kind}.sentence`)).map((part) => {
        if ("text" in part) return part.text;
        const options = kind?.values[part.value];
        const value = card.values[part.value] ?? "";
        const label = t(`${P}.value.${part.value}`);
        if (!options) {
          return {
            id: part.value,
            label,
            text: value ? t(`${P}.quoted`).replace("{text}", value) : t(`${P}.value.missing`),
            empty: !value,
            wide: true,
            edit: () => (
              <textarea
                className="showcase-cards__text"
                aria-label={label}
                rows={3}
                value={value}
                onChange={(event) => change(place, part.value, event.target.value)}
              />
            ),
          };
        }
        return {
          id: part.value,
          label,
          text: t(`${P}.option.${value}`),
          edit: (close: () => void) => (
            <CardChoices
              options={options.map((id) => ({ id, label: t(`${P}.option.${id}`) }))}
              value={value}
              onPick={(id) => {
                change(place, part.value, id);
                close();
              }}
            />
          ),
        };
      }),
      ...(place.lane === "when"
        ? { outputs: ["device", "state", "since"].map((id) => t(`${P}.output.${id}`)) }
        : {}),
      ...(runs ? { result: { tone: "good" as const, text: t(`${P}.result`) } } : {}),
    };
  };
  const lane = (id: string, icon: IconName) => ({
    id,
    title: t(`${P}.lane.${id}`),
    icon: <Icon name={icon} />,
    cards: (lanes[id] ?? []).map((card, index) => drawn(card, { lane: id, index })),
  });
  const steps = { moves: "steps", add: t(`${P}.add`), empty: t(`${P}.empty`) };

  return (
    <>
      <CardFlow
        label={t(P)}
        texts={de ? CARD_FLOW_TEXTS_DE : CARD_FLOW_TEXTS_EN}
        lanes={[
          lane("when", "activity"),
          { ...lane("and", "house"), hint: t(`${P}.and.hint`) },
          { ...lane("do", "wrench"), ...steps },
          { ...lane("else", "info"), ...steps, hint: t(`${P}.else.hint`) },
        ]}
        onAdd={setAdding}
        onMove={(from, to) => setLanes(moveCard(lanes, from, to))}
        onDuplicate={(place) => {
          const id = newId();
          setLanes(duplicateCard(lanes, place, (card) => ({ ...card, id })));
        }}
        onRemove={(place) => setLanes(removeCard(lanes, place))}
        onTestFrom={setTested}
        testable={(_, place) => place.lane === "do" || place.lane === "else"}
      />
      {adding && (
        <CardCatalog
          title={t(`${P}.add`)}
          intro={t(`${P}.catalog`)}
          dialogTexts={de ? DIALOG_TEXTS_DE : DIALOG_TEXTS_EN}
          pickerTexts={{ ...(de ? PICKER_TEXTS_DE : PICKER_TEXTS_EN), label: t(`${P}.add`) }}
          groups={[
            { title: t(`${P}.people`), items: ["task", "note"] },
            { title: t(`${P}.house`), items: ["light"] },
          ].map((group) => ({
            title: group.title,
            items: group.items.map((id) => ({
              id,
              label: t(`${P}.${id}`),
              hint: t(`${P}.${id}.hint`),
              icon: <Icon name={KINDS[id]?.icon ?? "info"} />,
            })),
          }))}
          onClose={() => setAdding(null)}
          onPick={(item) => {
            const values = Object.fromEntries(
              Object.entries(KINDS[item.id]?.values ?? {}).map(([id, all]) => [id, all?.[0] ?? ""]),
            );
            const place = { lane: adding, index: lanes[adding]?.length ?? 0 };
            setLanes(insertCard(lanes, place, { id: newId(), kind: item.id, values }));
            setAdding(null);
          }}
        />
      )}
    </>
  );
}

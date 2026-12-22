import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { CardMenu, Popover, type MenuEntry } from "./Floating.js";
import {
  allLanes,
  isNested,
  mayMove,
  type CardPlace,
  type CardValue,
  type FlowCard,
  type FlowLane,
} from "./model.js";
import { CARD_FLOW_TEXTS_EN, fill, type CardFlowTexts } from "./texts.js";
import { useCardDrag, type CardDrag } from "./useCardDrag.js";

/**
 * CardFlow: an automation as one vertical page of cards that read like sentences (when, and, then,
 * else), without a free canvas.
 *
 * - Each card is a sentence. Its values are highlighted; a click opens a small choice right there.
 * - Cards are dragged by their symbol, also into another lane with the same `moves`.
 * - "…" does the same without a mouse: up, down, into another lane, duplicate, test from here,
 *   delete. After each step the focus follows the card and a screen reader hears what happened.
 * - A card shows which values it passes on to later ones, and what a test run did at it.
 *
 * The app keeps the cards and changes them in the callbacks; `@basis-app/rules` has `moveCard`,
 * `duplicateCard`, `removeCard` and `sentenceParts` for that. New cards come from `CardCatalog`.
 */
export interface CardFlowProps {
  /** Name of the flow for screen readers. */
  readonly label: string;
  readonly lanes: readonly FlowLane[];
  readonly onAdd?: ((lane: string) => void) | undefined;
  /**
   * Moves a card; `to.index` counts without it, as `moveCard` does. Returns the new place only when
   * the id of the lane changed through the move, so that the focus finds the card.
   */
  // oxlint-disable-next-line typescript/no-invalid-void-type -- most apps return nothing here
  readonly onMove?: ((from: CardPlace, to: CardPlace) => CardPlace | void) | undefined;
  readonly onDuplicate?: ((place: CardPlace) => void) | undefined;
  readonly onRemove?: ((place: CardPlace) => void) | undefined;
  /** Offers "Test from here" where `testable` allows it. */
  readonly onTestFrom?: ((place: CardPlace) => void) | undefined;
  readonly testable?: ((card: FlowCard, place: CardPlace) => boolean) | undefined;
  readonly texts?: CardFlowTexts | undefined;
  /** How many of the passed-on values stand there before "3 more". */
  readonly shownOutputs?: number | undefined;
  /** Level of the lane titles, so that they fit below the heading above the flow. */
  readonly headingLevel?: 2 | 3 | undefined;
  readonly className?: string | undefined;
}

interface Open {
  readonly card: string;
  /** Id of a value, or null for the menu. */
  readonly value: string | null;
}

const Dots = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
    <circle cx="5" cy="12" r="1.8" />
    <circle cx="12" cy="12" r="1.8" />
    <circle cx="19" cy="12" r="1.8" />
  </svg>
);

const Grip = () => (
  <svg className="ba-flow__grip" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    {[6, 12, 18].flatMap((y) =>
      [9, 15].map((x) => <circle key={`${String(x)}-${String(y)}`} cx={x} cy={y} r="1.8" />),
    )}
  </svg>
);

/** Which mark a card carries while another one is dragged over the lane. */
function dropMark(
  drag: CardDrag | null,
  lane: FlowLane,
  index: number,
): "before" | "after" | undefined {
  const to = drag?.to;
  if (!drag || !to || to.lane !== lane.id) return undefined;
  const same = drag.from.lane === lane.id;
  if (same && (index === drag.from.index || to.index === drag.from.index)) return undefined;
  const without = same && index > drag.from.index ? index - 1 : index;
  if (without === to.index) return "before";
  const count = lane.cards.length - (same ? 1 : 0);
  return to.index >= count && without === count - 1 ? "after" : undefined;
}

export function CardFlow({
  label,
  lanes,
  onAdd,
  onMove,
  onDuplicate,
  onRemove,
  onTestFrom,
  testable,
  texts = CARD_FLOW_TEXTS_EN,
  shownOutputs = 4,
  headingLevel = 3,
  className,
}: CardFlowProps) {
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [said, setSaid] = useState("");
  const focus = useRef<CardPlace | null>(null);
  const baseId = useId();

  const laneOf = (id: string) => allLanes(lanes).find((lane) => lane.id === id);
  const laneElement = (id: string) =>
    [...(root.current?.querySelectorAll<HTMLElement>("[data-lane]") ?? [])].find(
      (element) => element.dataset.lane === id,
    );
  const cardElement = (place: CardPlace) => {
    const lane = laneElement(place.lane);
    return [...(lane?.querySelectorAll<HTMLElement>("[data-card]") ?? [])].filter(
      (card) => card.closest("[data-lane]") === lane,
    )[place.index];
  };

  // After a step the focus goes to the card, which may be drawn anew somewhere else. A layout effect:
  // a plain one may still be waiting from the drawing before the step, and would look too early.
  useLayoutEffect(() => {
    const place = focus.current;
    if (!place) return;
    focus.current = null;
    const card = cardElement(place);
    const lane = laneElement(place.lane);
    (
      card?.querySelector<HTMLElement>(":scope > .ba-flow__button") ??
      card ??
      lane?.querySelector<HTMLElement>(".ba-flow__add")
    )?.focus();
  });

  const move = (from: CardPlace, to: CardPlace) => {
    const source = laneOf(from.lane);
    const target = laneOf(to.lane);
    const card = source?.cards[from.index];
    if (!onMove || !card || !source || !target) return;
    const count = target.cards.length + (from.lane === to.lane ? 0 : 1);
    const place = { lane: to.lane, index: Math.min(to.index, count - 1) };
    setOpen(null);
    focus.current = onMove(from, place) ?? place;
    setSaid(
      fill(texts.moved, {
        card: card.name,
        lane: target.title,
        position: place.index + 1,
        count,
      }),
    );
  };

  const { drag, start } = useCardDrag({
    may: (from, lane) => {
      const card = laneOf(from.lane)?.cards[from.index];
      return card !== undefined && mayMove(lanes, card, from.lane, lane);
    },
    onDrop: move,
  });

  const menuFor = (card: FlowCard, place: CardPlace, lane: FlowLane): MenuEntry[] => {
    const entries: MenuEntry[] = [];
    const step = (id: string, text: string, to: CardPlace) =>
      entries.push({ id, label: text, run: () => move(place, to) });
    const own = card.own !== false;
    if (own && onMove) {
      if (place.index > 0) step("up", texts.up, { lane: lane.id, index: place.index - 1 });
      if (place.index < lane.cards.length - 1) {
        step("down", texts.down, { lane: lane.id, index: place.index + 1 });
      }
      for (const other of allLanes(lanes)) {
        if (other.id === lane.id || !mayMove(lanes, card, lane.id, other.id)) continue;
        step(`to-${other.id}`, fill(texts.moveTo, { lane: other.title }), {
          lane: other.id,
          index: other.cards.length,
        });
      }
    }
    if (own && onDuplicate && !lane.full) {
      entries.push({
        id: "duplicate",
        label: texts.duplicate,
        run: () => {
          setOpen(null);
          focus.current = { lane: lane.id, index: place.index + 1 };
          onDuplicate(place);
          setSaid(fill(texts.duplicated, { card: card.name }));
        },
      });
    }
    if (onTestFrom && (testable?.(card, place) ?? true)) {
      entries.push({
        id: "test",
        label: texts.testFrom,
        run: () => {
          setOpen(null);
          onTestFrom(place);
        },
      });
    }
    if (own && onRemove) {
      entries.push({
        id: "remove",
        label: texts.remove,
        bad: true,
        run: () => {
          setOpen(null);
          focus.current = { lane: lane.id, index: Math.min(place.index, lane.cards.length - 2) };
          onRemove(place);
          setSaid(fill(texts.removed, { card: card.name }));
        },
      });
    }
    return entries;
  };

  const drawCard = (card: FlowCard, index: number, lane: FlowLane) => {
    const place = { lane: lane.id, index };
    const entries = menuFor(card, place, lane);
    return (
      <Card
        key={card.id}
        card={card}
        texts={texts}
        shownOutputs={shownOutputs}
        open={open?.card === card.id ? open : null}
        onOpen={(value) => setOpen({ card: card.id, value })}
        onClose={() => setOpen(null)}
        entries={entries}
        dragged={drag?.from.lane === lane.id && drag.from.index === index}
        mark={dropMark(drag, lane, index)}
        onGrab={
          onMove && card.own !== false
            ? (event) => {
                setOpen(null);
                start(event, place);
              }
            : undefined
        }
      >
        {card.lane && drawLane(card.lane)}
      </Card>
    );
  };

  const drawLane = (lane: FlowLane): ReactNode => {
    const nested = isNested(lanes, lane.id);
    const Title = `h${String(headingLevel + (nested ? 1 : 0))}` as "h2" | "h3" | "h4";
    const titleId = `${baseId}-${lane.id}`;
    return (
      <div
        key={lane.id}
        role="group"
        className={["ba-flow__lane", nested && "ba-flow__lane--nested"].filter(Boolean).join(" ")}
        data-lane={lane.id}
        aria-labelledby={titleId}
      >
        <div className="ba-flow__head">
          {!nested && (
            <span className="ba-flow__dot" aria-hidden="true">
              {lane.icon}
            </span>
          )}
          <Title id={titleId} className={nested ? "ba-flow__sr" : "ba-flow__title"}>
            {lane.title}
          </Title>
          {lane.hint && <p className="ba-flow__hint">{lane.hint}</p>}
        </div>
        {lane.cards.length === 0 && lane.empty && (
          <p
            className="ba-flow__empty"
            data-drop={drag?.to?.lane === lane.id ? "before" : undefined}
          >
            {lane.empty}
          </p>
        )}
        {lane.cards.length > 0 && (
          <ol className="ba-flow__cards">
            {lane.cards.map((card, index) => drawCard(card, index, lane))}
          </ol>
        )}
        {lane.add && onAdd && !lane.full && (
          <button type="button" className="ba-flow__add" onClick={() => onAdd(lane.id)}>
            {lane.add}
          </button>
        )}
      </div>
    );
  };

  return (
    <div
      ref={root}
      className={["ba-flow", className].filter(Boolean).join(" ")}
      role="group"
      aria-label={label}
    >
      {lanes.map(drawLane)}
      <span className="ba-flow__sr" role="status" aria-live="polite">
        {said}
      </span>
    </div>
  );
}

function Card({
  card,
  texts,
  shownOutputs,
  open,
  onOpen,
  onClose,
  entries,
  dragged,
  mark,
  onGrab,
  children,
}: {
  readonly card: FlowCard;
  readonly texts: CardFlowTexts;
  readonly shownOutputs: number;
  readonly open: Open | null;
  readonly onOpen: (value: string | null) => void;
  readonly onClose: () => void;
  readonly entries: readonly MenuEntry[];
  readonly dragged: boolean;
  readonly mark: "before" | "after" | undefined;
  readonly onGrab: ((event: React.PointerEvent<HTMLElement>) => void) | undefined;
  readonly children?: ReactNode;
}) {
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const menu = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLLIElement>(null);

  const value =
    open && open.value !== null
      ? card.sentence.find(
          (part): part is CardValue => typeof part !== "string" && part.id === open.value,
        )
      : undefined;

  const toggle = (id: string | null) => {
    if (open !== null && open.value === id) onClose();
    else onOpen(id);
  };

  const more = fill(texts.more, { card: card.name });
  return (
    <li
      ref={box}
      className={[
        "ba-flow__card",
        card.problem && "ba-flow__card--bad",
        dragged && "ba-flow__card--dragged",
      ]
        .filter(Boolean)
        .join(" ")}
      data-card={card.id}
      data-drop={mark}
      tabIndex={-1}
    >
      {onGrab ? (
        <span
          className="ba-flow__icon ba-flow__icon--grip"
          aria-hidden="true"
          onPointerDown={onGrab}
        >
          {card.icon}
          <Grip />
        </span>
      ) : (
        <span className="ba-flow__icon" aria-hidden="true">
          {card.icon}
        </span>
      )}
      <div className="ba-flow__body">
        <p className="ba-flow__sentence">
          {card.sentence.map((part, index) => {
            // Words have no id; their position in the sentence is all there is.
            if (typeof part === "string") {
              const bound = typeof card.sentence[index - 1] === "object";
              const words = bound ? part.slice(boundLength(part)) : part;
              return <span key={`w${String(index)}`}>{words}</span>;
            }
            const next = card.sentence[index + 1];
            const mark = typeof next === "string" ? next.slice(0, boundLength(next)) : "";
            const shown = part.edit ? (
              <button
                key={part.id}
                ref={(element) => {
                  if (element) buttons.current.set(part.id, element);
                  else buttons.current.delete(part.id);
                }}
                type="button"
                className={["ba-flow__value", part.empty && "ba-flow__value--empty"]
                  .filter(Boolean)
                  .join(" ")}
                aria-haspopup="dialog"
                aria-expanded={value?.id === part.id}
                title={part.label}
                onClick={() => toggle(part.id)}
              >
                {part.text}
              </button>
            ) : (
              <strong key={part.id} className="ba-flow__fixed">
                {part.text}
              </strong>
            );
            // A comma or full stop stays on the line of the value before it.
            return (
              <span key={part.id} className={mark ? "ba-flow__bound" : undefined}>
                {shown}
                {mark}
              </span>
            );
          })}
        </p>
        {card.outputs && card.outputs.length > 0 && (
          <Outputs names={card.outputs} shown={shownOutputs} texts={texts} />
        )}
        {card.problem && <p className="ba-flow__problem">{card.problem}</p>}
        {card.extra && <div className="ba-flow__extra">{card.extra}</div>}
        {card.result && (
          <div
            className={[
              "ba-flow__result",
              card.result.tone && `ba-flow__result--${card.result.tone}`,
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {card.result.text}
          </div>
        )}
        {children}
      </div>
      {entries.length > 0 && (
        <button
          ref={menu}
          type="button"
          className="ba-flow__button"
          aria-label={more}
          title={more}
          aria-haspopup="menu"
          aria-expanded={open?.value === null}
          onClick={() => toggle(null)}
        >
          <Dots />
        </button>
      )}
      {open?.value === null && entries.length > 0 && (
        <CardMenu
          entries={entries}
          label={more}
          anchor={() => menu.current}
          onClose={(back) => {
            onClose();
            if (back) menu.current?.focus();
          }}
        />
      )}
      {value?.edit && (
        <Popover
          key={value.id}
          title={value.label}
          wide={value.wide}
          anchor={() => buttons.current.get(value.id) ?? null}
          closeLabel={texts.close}
          onClose={(back) => {
            onClose();
            if (back) (buttons.current.get(value.id) ?? box.current)?.focus();
          }}
        >
          {value.edit(() => {
            onClose();
            // The choice may have changed the sentence: look for the value once it is drawn anew.
            setTimeout(() => (buttons.current.get(value.id) ?? box.current)?.focus(), 0);
          })}
        </Popover>
      )}
    </li>
  );
}

/** Punctuation at the start of a text: it belongs to the value before it. */
const boundLength = (text: string) => /^[.,:;!?)“”"]*/u.exec(text)?.[0].length ?? 0;

function Outputs({
  names,
  shown,
  texts,
}: {
  readonly names: readonly string[];
  readonly shown: number;
  readonly texts: CardFlowTexts;
}) {
  const [all, setAll] = useState(false);
  const rest = names.length - shown;
  return (
    <div className="ba-flow__outputs">
      <span>{texts.passesOn}</span>
      {(all ? names : names.slice(0, shown)).map((name) => (
        <span key={name} className="ba-flow__output">
          {name}
        </span>
      ))}
      {rest > 0 && (
        <button
          type="button"
          className="ba-flow__more"
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? texts.fewerValues : fill(texts.moreValues, { count: rest })}
        </button>
      )}
    </div>
  );
}

export interface CardChoice {
  readonly id: string;
  readonly label: string;
  readonly hint?: string | undefined;
}

/** A short list of choices for a value; for a long one use `Picker` with `inline`. */
export function CardChoices({
  options,
  value,
  onPick,
}: {
  readonly options: readonly CardChoice[];
  readonly value?: string | undefined;
  readonly onPick: (id: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- arrows move between the buttons, which work without them too
    <div
      ref={box}
      onKeyDown={(event) => {
        const by = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
        if (by === 0) return;
        event.preventDefault();
        const all = [...(box.current?.querySelectorAll("button") ?? [])];
        const now = all.indexOf(document.activeElement as HTMLButtonElement);
        all[(now + by + all.length) % all.length]?.focus();
      }}
    >
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className="ba-flow__item"
          aria-pressed={option.id === value}
          onClick={() => onPick(option.id)}
        >
          {option.label}
          {option.hint && <span className="ba-flow__itemhint">{option.hint}</span>}
        </button>
      ))}
    </div>
  );
}

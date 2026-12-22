import type { ReactNode } from "react";

/** Where a card stands: its lane and its position there, from 0. */
export interface CardPlace {
  readonly lane: string;
  readonly index: number;
}

/** A value in the sentence: it is highlighted, and a click opens a small choice right there. */
export interface CardValue {
  /** Unique within the card and stable while the value changes, so the choice stays open. */
  readonly id: string;
  /** What the value is, e.g. "Who gets it?": title of the choice and name for screen readers. */
  readonly label: string;
  /** The value as it reads in the sentence. */
  readonly text: string;
  /** Still to be chosen: the text is a prompt such as "whom?". */
  readonly empty?: boolean | undefined;
  /** A wider choice, for texts. */
  readonly wide?: boolean | undefined;
  /** The choice itself; `close` ends it once something is picked. Without it the value is fixed. */
  readonly edit?: ((close: () => void) => ReactNode) | undefined;
}

export interface FlowCard {
  /** Unique within the flow. */
  readonly id: string;
  /** What kind of card it is, e.g. "Give a task": its name in the menu and for screen readers. */
  readonly name: string;
  readonly icon?: ReactNode | undefined;
  /** The sentence: words and values in turn. */
  readonly sentence: readonly (string | CardValue)[];
  /** Values the card passes on to later ones, by name. */
  readonly outputs?: readonly string[] | undefined;
  readonly problem?: ReactNode | undefined;
  /** What a test run did or would do here. */
  readonly result?: { readonly tone?: "good" | "bad"; readonly text: ReactNode } | undefined;
  /** What does not fit into a sentence, such as a key to copy. */
  readonly extra?: ReactNode | undefined;
  /** A group: a lane of its own inside the card, one level deep. */
  readonly lane?: FlowLane | undefined;
  /** `false`: the card cannot be moved, copied or deleted (e.g. the one trigger). */
  readonly own?: boolean | undefined;
}

export interface FlowLane {
  readonly id: string;
  readonly title: string;
  readonly icon?: ReactNode | undefined;
  readonly hint?: ReactNode | undefined;
  /** Shown instead of the cards when there are none. */
  readonly empty?: ReactNode | undefined;
  readonly cards: readonly FlowCard[];
  /** The button below the cards; without it nothing can be added here. */
  readonly add?: string | undefined;
  /** Cards move freely between lanes with the same word here; without it they stay in their lane. */
  readonly moves?: string | undefined;
  /** No more cards fit. */
  readonly full?: boolean | undefined;
}

/** All lanes from top to bottom, those inside a card right after the lane it stands in. */
export function allLanes(lanes: readonly FlowLane[]): FlowLane[] {
  return lanes.flatMap((lane) => [
    lane,
    ...allLanes(lane.cards.flatMap((card) => (card.lane ? [card.lane] : []))),
  ]);
}

export const isNested = (lanes: readonly FlowLane[], id: string): boolean =>
  !lanes.some((lane) => lane.id === id);

/** Whether the card may go from one lane into the other. A group does not go into a group. */
export function mayMove(
  lanes: readonly FlowLane[],
  card: FlowCard,
  from: string,
  to: string,
): boolean {
  if (card.own === false) return false;
  if (from === to) return true;
  const all = allLanes(lanes);
  const source = all.find((lane) => lane.id === from);
  const target = all.find((lane) => lane.id === to);
  if (!source || !target || target.full) return false;
  if (source.moves === undefined || source.moves !== target.moves) return false;
  return !(card.lane && isNested(lanes, to));
}

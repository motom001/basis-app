/**
 * Automations as cards that read like sentences: the part without a screen, so that a server, a
 * test and the building block `CardFlow` of `@basis-app/ui` agree on it. Pure and without
 * dependencies.
 */

/** A piece of a sentence: words, or the place of a value the person can change. */
export type SentencePart = { readonly text: string } | { readonly value: string };

/**
 * Splits a sentence at its placeholders: `"Give {who} the task {text}."` becomes words, the value
 * `who`, words, the value `text` and the full stop. The sentence stays whole in the language files,
 * so each language orders its values as it needs them. An unmatched brace is plain text.
 */
export function sentenceParts(sentence: string): SentencePart[] {
  const parts: SentencePart[] = [];
  let from = 0;
  for (const match of sentence.matchAll(/\{([\w-]+)\}/g)) {
    if (match.index > from) parts.push({ text: sentence.slice(from, match.index) });
    parts.push({ value: match[1] ?? "" });
    from = match.index + match[0].length;
  }
  if (from < sentence.length) parts.push({ text: sentence.slice(from) });
  return parts;
}

/** Where a card stands: its lane (such as "then" or "else") and its position there, from 0. */
export interface CardPlace {
  readonly lane: string;
  readonly index: number;
}

/** The cards of an automation, by lane. */
export type CardLanes<C> = Readonly<Record<string, readonly C[]>>;

const cardAt = <C>(lanes: CardLanes<C>, place: CardPlace): { card: C } | null => {
  const cards = Object.hasOwn(lanes, place.lane) ? lanes[place.lane] : undefined;
  if (!cards || !Number.isInteger(place.index) || place.index < 0 || place.index >= cards.length) {
    return null;
  }
  return { card: cards[place.index] as C };
};

/** Takes a card away. A place without a card changes nothing. */
export function removeCard<C>(lanes: CardLanes<C>, place: CardPlace): CardLanes<C> {
  if (!cardAt(lanes, place)) return lanes;
  return {
    ...lanes,
    [place.lane]: (lanes[place.lane] ?? []).filter((_, index) => index !== place.index),
  };
}

/** Puts a card into a lane; a position past the end means the end. */
export function insertCard<C>(lanes: CardLanes<C>, place: CardPlace, card: C): CardLanes<C> {
  if (!Object.hasOwn(lanes, place.lane)) return lanes;
  const cards = [...(lanes[place.lane] ?? [])];
  cards.splice(Math.max(0, place.index), 0, card);
  return { ...lanes, [place.lane]: cards };
}

/**
 * Moves a card within its lane or into another one. `to.index` counts the target lane **without**
 * the moved card, so it is the position the card has afterwards. An unknown place changes nothing.
 */
export function moveCard<C>(lanes: CardLanes<C>, from: CardPlace, to: CardPlace): CardLanes<C> {
  const found = cardAt(lanes, from);
  if (!found || !Object.hasOwn(lanes, to.lane)) return lanes;
  return insertCard(removeCard(lanes, from), to, found.card);
}

/** Puts a copy right below the card; `copy` gives it an id of its own. */
export function duplicateCard<C>(
  lanes: CardLanes<C>,
  place: CardPlace,
  copy: (card: C) => C,
): CardLanes<C> {
  const found = cardAt(lanes, place);
  if (!found) return lanes;
  return insertCard(lanes, { lane: place.lane, index: place.index + 1 }, copy(found.card));
}

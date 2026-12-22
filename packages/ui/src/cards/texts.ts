export interface CardFlowTexts {
  /** Name of the "…" button; `{card}` stands for the kind of card. */
  readonly more: string;
  readonly up: string;
  readonly down: string;
  /** `{lane}` stands for the title of the other lane. */
  readonly moveTo: string;
  readonly duplicate: string;
  readonly testFrom: string;
  readonly remove: string;
  /** Name of the button that closes a choice. */
  readonly close: string;
  /** Before the values a card passes on. */
  readonly passesOn: string;
  /** Shows the rest of them; `{count}` stands for how many. */
  readonly moreValues: string;
  readonly fewerValues: string;
  /** Said after a move: `{card}`, `{lane}`, `{position}` and `{count}`. */
  readonly moved: string;
  readonly duplicated: string;
  readonly removed: string;
}

export const CARD_FLOW_TEXTS_EN: CardFlowTexts = {
  more: "More for “{card}”",
  up: "Move up",
  down: "Move down",
  moveTo: "Move to “{lane}”",
  duplicate: "Duplicate",
  testFrom: "Test from here",
  remove: "Delete",
  close: "Close",
  passesOn: "Passes on:",
  moreValues: "{count} more",
  fewerValues: "show fewer",
  moved: "{card} moved: {lane}, position {position} of {count}",
  duplicated: "{card} duplicated",
  removed: "{card} deleted",
};

export const CARD_FLOW_TEXTS_DE: CardFlowTexts = {
  more: "Mehr zu „{card}“",
  up: "Nach oben",
  down: "Nach unten",
  moveTo: "In „{lane}“ verschieben",
  duplicate: "Duplizieren",
  testFrom: "Ab hier testen",
  remove: "Löschen",
  close: "Schließen",
  passesOn: "Gibt weiter:",
  moreValues: "{count} weitere",
  fewerValues: "weniger zeigen",
  moved: "{card} verschoben: {lane}, Platz {position} von {count}",
  duplicated: "{card} dupliziert",
  removed: "{card} gelöscht",
};

/** Puts values into a text at `{name}`. */
export const fill = (text: string, values: Readonly<Record<string, string | number>>): string =>
  text.replace(/\{(\w+)\}/g, (all, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : all,
  );

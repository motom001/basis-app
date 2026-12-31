import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { DragHandle, useSort } from "../drag/useSort.js";
import { Button } from "../parts/Button.js";
import { Icon } from "../parts/Icon.js";
import {
  MAX_START_TILES,
  TILE_SIZES,
  movedTile,
  readLayout,
  sameLayout,
  startLayout,
  type OfferedTile,
  type PlacedTile,
  type TileSize,
} from "./layout.js";

/**
 * StartPage (after Ablago's StartRaster and StartAnpassen, #624): tiles everybody arranges for
 * themselves. While arranging, a bar on each tile moves, resizes and removes it, the tile itself is
 * only a preview, and what is missing can be added below. Every change is saved at once.
 */
export interface StartPageTexts {
  readonly explain: string;
  readonly done: string;
  readonly reset: string;
  readonly move: string;
  readonly moveHow: string;
  readonly earlier: string;
  readonly later: string;
  readonly size: string;
  readonly small: string;
  readonly medium: string;
  readonly large: string;
  readonly remove: string;
  readonly add: string;
  readonly nothing: string;
  readonly empty: string;
  readonly full: string;
  readonly saidPlace: string;
  readonly saidRemoved: string;
  readonly saidAdded: string;
  readonly saidReset: string;
}

export const START_PAGE_TEXTS_EN: StartPageTexts = {
  explain: "Move, resize or remove tiles. Every change is saved at once, for you alone.",
  done: "Done",
  reset: "Back to the start state",
  move: "Move {name}",
  moveHow: "Drag, or press the arrow keys",
  earlier: "Move {name} forward",
  later: "Move {name} back",
  size: "Size of {name}",
  small: "Small",
  medium: "Medium",
  large: "Large",
  remove: "Remove {name}",
  add: "Add a tile",
  nothing: "There is nothing to show here right now.",
  empty: "Your start page is empty.",
  full: "Your start page is full. Remove a tile first.",
  saidPlace: "{name}: place {place}",
  saidRemoved: "{name} removed",
  saidAdded: "{name} added",
  saidReset: "The start page is back to its start state",
};

export const START_PAGE_TEXTS_DE: StartPageTexts = {
  explain:
    "Verschiebe Kacheln, ändere ihre Größe oder entferne sie. Jede Änderung ist sofort gespeichert, nur für dich.",
  done: "Fertig",
  reset: "Zurück zum Anfang",
  move: "{name} verschieben",
  moveHow: "Ziehen oder Pfeiltasten drücken",
  earlier: "{name} nach vorn",
  later: "{name} nach hinten",
  size: "Größe von {name}",
  small: "Klein",
  medium: "Mittel",
  large: "Groß",
  remove: "{name} entfernen",
  add: "Kachel hinzufügen",
  nothing: "Hier gibt es gerade nichts zu zeigen.",
  empty: "Deine Startseite ist leer.",
  full: "Deine Startseite ist voll. Entferne erst eine Kachel.",
  saidPlace: "{name}: Platz {place}",
  saidRemoved: "{name} entfernt",
  saidAdded: "{name} hinzugefügt",
  saidReset: "Die Startseite ist wieder wie am Anfang",
};

export interface StartTile extends OfferedTile {
  /** Stays the same for ever: it is what gets saved. */
  readonly key: string;
  readonly name: string;
  /** What it shows, such as a `Tile` or a list. `null`: nothing right now, then it is left out. */
  readonly content: ReactNode;
  /** Size it starts with; default small. */
  readonly size?: TileSize;
  /** Not on the start page from the beginning, only to add. */
  readonly offered?: boolean;
}

export interface StartPageProps {
  /** Every tile this person may have, in the order of the start state. */
  readonly tiles: readonly StartTile[];
  /** What was saved for this person; `null` is the start state. */
  readonly layout: unknown;
  /** Saves it. `null`: like the start state, so a new tile of the app appears here later too. */
  readonly onChange: (layout: readonly PlacedTile[] | null) => void;
  /** Whether it is being arranged; the button for it belongs into the head of the page. */
  readonly arranging: boolean;
  readonly onArranging: (arranging: boolean) => void;
  readonly texts?: StartPageTexts;
}

export function StartPage({
  tiles,
  layout: saved,
  onChange,
  arranging,
  onArranging,
  texts = START_PAGE_TEXTS_EN,
}: StartPageProps) {
  const addTitle = useId();
  const [said, setSaid] = useState("");
  const frame = useRef<HTMLDivElement>(null);
  const focused = useRef<HTMLElement | null>(null);
  const layout = readLayout(saved, tiles);
  const offer = new Map(tiles.map((tile) => [tile.key, tile]));
  const shown = layout.flatMap((placed) => {
    const tile = offer.get(placed.key);
    if (!tile) return [];
    const nothing = tile.content === null || tile.content === undefined || tile.content === false;
    return nothing && !arranging ? [] : [{ ...placed, tile, nothing }];
  });
  const missing = tiles.filter((tile) => !layout.some((placed) => placed.key === tile.key));
  const full = layout.length >= MAX_START_TILES;
  const say = (text: string, name = "", place = 0) => {
    setSaid(text.replace("{name}", () => name).replace("{place}", String(place)));
  };

  const save = (next: readonly PlacedTile[]) => {
    onChange(sameLayout(next, startLayout(tiles)) ? null : next);
  };
  const move = (key: string, beside: string | undefined, side: "before" | "after") => {
    if (beside === undefined) return;
    const next = movedTile(layout, key, beside, side);
    save(next);
    const visible = next.filter((placed) => shown.some((one) => one.key === placed.key));
    say(
      texts.saidPlace,
      offer.get(key)?.name,
      visible.findIndex((placed) => placed.key === key) + 1,
    );
  };
  const sort = useSort({ grid: true, onDrop: move });

  // A tile that changes its place takes the focus along; without its button the frame keeps it.
  useEffect(() => {
    const last = focused.current;
    if (!arranging || !last || document.activeElement !== document.body) return;
    const button = last as HTMLButtonElement;
    (last.isConnected && !button.disabled ? last : frame.current)?.focus();
  });

  return (
    <div
      className="ba-start"
      ref={frame}
      tabIndex={-1}
      data-arranging={arranging ? "" : undefined}
      onFocus={(event) => {
        focused.current = event.target;
      }}
    >
      {arranging && (
        <div className="ba-start__head">
          <p>{texts.explain}</p>
          <Button
            kind="primary"
            onClick={() => {
              setSaid("");
              onArranging(false);
            }}
          >
            {texts.done}
          </Button>
          <Button
            disabled={sameLayout(layout, startLayout(tiles))}
            onClick={() => {
              onChange(null);
              say(texts.saidReset);
            }}
          >
            {texts.reset}
          </Button>
        </div>
      )}
      <p className="ba-sr" role="status">
        {said}
      </p>
      {shown.length === 0 && <p className="ba-start__empty">{texts.empty}</p>}
      <div className="ba-start__grid">
        {shown.map(({ key, size, tile, nothing }, index) => {
          const { name } = tile;
          const label = (text: string) => text.replace("{name}", () => name);
          const before = shown[index - 1]?.key;
          const after = shown[index + 1]?.key;
          const earlier = () => {
            move(key, before, "before");
          };
          const later = () => {
            move(key, after, "after");
          };
          return (
            <div
              key={key}
              className={`ba-start__cell ba-start__cell--${size}`}
              {...(arranging ? sort.item(key) : {})}
            >
              {arranging && (
                <div className="ba-start__bar" role="group" aria-label={name}>
                  <DragHandle
                    grid
                    label={label(texts.move)}
                    title={texts.moveHow}
                    start={(event) => {
                      sort.start(event, key);
                    }}
                    onUp={before === undefined ? undefined : earlier}
                    onDown={after === undefined ? undefined : later}
                  />
                  <span className="ba-start__name">{name}</span>
                  <BarButton
                    icon="chevron-left"
                    label={label(texts.earlier)}
                    disabled={before === undefined}
                    onClick={earlier}
                  />
                  <BarButton
                    icon="chevron-right"
                    label={label(texts.later)}
                    disabled={after === undefined}
                    onClick={later}
                  />
                  <select
                    aria-label={label(texts.size)}
                    value={size}
                    onChange={(event) => {
                      const next = TILE_SIZES.find((one) => one === event.target.value) ?? size;
                      save(layout.map((one) => (one.key === key ? { key, size: next } : one)));
                    }}
                  >
                    {TILE_SIZES.map((one) => (
                      <option key={one} value={one}>
                        {texts[one]}
                      </option>
                    ))}
                  </select>
                  <BarButton
                    icon="x"
                    label={label(texts.remove)}
                    onClick={() => {
                      save(layout.filter((one) => one.key !== key));
                      say(texts.saidRemoved, name);
                    }}
                  />
                </div>
              )}
              {arranging ? (
                <Preview>{nothing ? <p>{texts.nothing}</p> : tile.content}</Preview>
              ) : (
                tile.content
              )}
            </div>
          );
        })}
      </div>
      {arranging && missing.length > 0 && (
        <section className="ba-start__add" aria-labelledby={addTitle}>
          <h2 id={addTitle}>{texts.add}</h2>
          {full && <p>{texts.full}</p>}
          <div className="ba-start__missing">
            {missing.map((tile) => (
              <Button
                key={tile.key}
                disabled={full}
                onClick={() => {
                  save([...layout, { key: tile.key, size: tile.size ?? "small" }]);
                  say(texts.saidAdded, tile.name);
                }}
              >
                + {tile.name}
              </Button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/** Not to be pressed or read while the page is arranged. React 18 does not know `inert`. */
const makeInert = (element: HTMLDivElement | null) => {
  element?.setAttribute("inert", "");
};

const Preview = ({ children }: { readonly children: ReactNode }) => (
  <div className="ba-start__preview" ref={makeInert}>
    {children}
  </div>
);

function BarButton({
  icon,
  label,
  disabled,
  onClick,
}: {
  readonly icon: string;
  readonly label: string;
  readonly disabled?: boolean;
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="ba-start__button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  );
}

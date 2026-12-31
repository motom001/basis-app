import { movedBeside, type SortSide } from "../drag/useSort.js";

/**
 * How somebody arranged their start page (after Ablago's startkacheln.ts, #624): which tiles, in
 * which order, how large. Only keys are kept, never what a tile shows.
 */
export type TileSize = "small" | "medium" | "large";
export const TILE_SIZES: readonly TileSize[] = ["small", "medium", "large"];

export interface PlacedTile {
  readonly key: string;
  readonly size: TileSize;
}

/** What the layout has to know about a tile the app offers. */
export interface OfferedTile {
  readonly key: string;
  readonly size?: TileSize | undefined;
  readonly offered?: boolean | undefined;
}

/** So many tiles at most, so that a start page stays one. */
export const MAX_START_TILES = 24;

const sizeOf = (tile: OfferedTile | undefined): TileSize => tile?.size ?? "small";

/** The start page of somebody who has not changed anything. */
export const startLayout = (tiles: readonly OfferedTile[]): PlacedTile[] =>
  tiles.filter((tile) => !tile.offered).map((tile) => ({ key: tile.key, size: sizeOf(tile) }));

/**
 * Reads what was saved, forgivingly: what is not understood or stands there twice falls away. Tiles
 * the app does not offer right now stay, so they are back in their place when their package is.
 * Nothing saved gives the start state; an empty list stays empty.
 */
export function readLayout(saved: unknown, tiles: readonly OfferedTile[]): PlacedTile[] {
  if (!Array.isArray(saved)) return startLayout(tiles);
  const seen = new Set<string>();
  const layout: PlacedTile[] = [];
  for (const entry of saved as unknown[]) {
    const { key, size } = (entry ?? {}) as { key?: unknown; size?: unknown };
    if (typeof key !== "string" || !key || seen.has(key) || layout.length >= MAX_START_TILES)
      continue;
    seen.add(key);
    const known = TILE_SIZES.find((one) => one === size);
    layout.push({ key, size: known ?? sizeOf(tiles.find((tile) => tile.key === key)) });
  }
  return layout;
}

export const sameLayout = (a: readonly PlacedTile[], b: readonly PlacedTile[]): boolean =>
  a.length === b.length && a.every((one, i) => one.key === b[i]?.key && one.size === b[i].size);

export function movedTile(
  layout: readonly PlacedTile[],
  key: string,
  beside: string,
  side: SortSide,
): PlacedTile[] {
  const order = movedBeside(
    layout.map((tile) => tile.key),
    key,
    beside,
    side,
  );
  return order.flatMap((one) => layout.find((tile) => tile.key === one) ?? []);
}

/** Cutting a profile picture (#578): the sums behind `PicturePart.tsx`, the same for preview and result. */

/** Edge of the picture that is sent, in pixels. */
export const EDGE = 256;
/** Edge of the preview, in CSS pixels; `x` and `y` of a cut count in these. */
export const PREVIEW = 200;
export const ZOOM_MAX = 4;

export interface Cut {
  /** 1 = the shorter side just fills the square. */
  readonly zoom: number;
  /** How far the picture is moved from the middle. */
  readonly x: number;
  readonly y: number;
}

interface Size {
  readonly width: number;
  readonly height: number;
}

/** Where the whole picture lies on a square of this edge. */
export function placed(cut: Cut, image: Size, edge: number): Size & { x: number; y: number } {
  const factor = edge / PREVIEW;
  const scale = (PREVIEW / Math.min(image.width, image.height)) * cut.zoom * factor;
  const width = image.width * scale;
  const height = image.height * scale;
  return {
    x: (edge - width) / 2 + cut.x * factor,
    y: (edge - height) / 2 + cut.y * factor,
    width,
    height,
  };
}

/** Keeps zoom and place so that the picture always covers the whole square. */
export function keepCovered(cut: Cut, image: Size): Cut {
  const zoom = Math.min(ZOOM_MAX, Math.max(1, cut.zoom));
  const { width, height } = placed({ zoom, x: 0, y: 0 }, image, PREVIEW);
  const within = (value: number, spare: number) => Math.min(spare, Math.max(-spare, value));
  return {
    zoom,
    x: within(cut.x, (width - PREVIEW) / 2),
    y: within(cut.y, (height - PREVIEW) / 2),
  };
}

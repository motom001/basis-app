/** The app's own thing: replace it with what your app is about. */
export interface Note {
  readonly id: string;
  readonly title: string;
  readonly text: string;
}

export const TITLE_MAX = 80;
export const TEXT_MAX = 2000;

/** Checks what a person typed; returns the note's content or what is wrong with it. */
export function readNote(input: unknown): Omit<Note, "id"> | "title" | "text" {
  const value = (input ?? {}) as Record<string, unknown>;
  const title = typeof value.title === "string" ? value.title.trim() : "";
  if (!title || title.length > TITLE_MAX) return "title";
  const text = typeof value.text === "string" ? value.text.trim() : "";
  if (text.length > TEXT_MAX) return "text";
  return { title, text };
}

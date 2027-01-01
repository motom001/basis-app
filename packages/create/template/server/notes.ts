/**
 * The app's own part: notes. Web `Request` in, `Response` out, data through the `Store` port, every
 * change in the log. Everyone who is signed in may use them (`app.ts` has checked the sign-in).
 */
import type { Logger, Store } from "@basis-app/workbench/server";
import { readNote, type Note } from "../shared/notes.ts";

const KEY = "notes";

/** Made-up notes for the first look. */
const DEMO_NOTES: Record<"en" | "de", readonly Note[]> = {
  en: [
    { id: "demo-1", title: "Water the herbs", text: "Basil every day, thyme once a week." },
    { id: "demo-2", title: "Ideas for the summer party", text: "Lanterns, lemonade, a quiz." },
    { id: "demo-3", title: "Borrowed books", text: "" },
  ],
  de: [
    { id: "demo-1", title: "Kräuter gießen", text: "Basilikum täglich, Thymian einmal pro Woche." },
    { id: "demo-2", title: "Ideen fürs Sommerfest", text: "Laternen, Limonade, ein Quiz." },
    { id: "demo-3", title: "Geliehene Bücher", text: "" },
  ],
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export function createNotes(options: {
  readonly store: Store;
  readonly logger: Logger;
  /** Show made-up notes until somebody changes something. */
  readonly demo?: boolean;
  /** The person's language, for the made-up notes. */
  readonly language?: (request: Request) => Promise<string>;
}) {
  const { store, logger, demo = false } = options;

  async function list(language = "en"): Promise<readonly Note[]> {
    const kept = await store.get<Note[]>(KEY);
    if (kept) return kept;
    return demo ? DEMO_NOTES[language.startsWith("de") ? "de" : "en"] : [];
  }

  return {
    list,
    async handle(request: Request): Promise<Response | null> {
      const path = new URL(request.url).pathname;
      if (path !== "/api/notes" && !path.startsWith("/api/notes/")) return null;
      const id = path.slice("/api/notes/".length);
      const { method } = request;
      const notes = await list(await options.language?.(request));
      if (!id && method === "GET") return json({ notes });

      if ((!id && method === "POST") || (id && method === "PUT")) {
        const content = readNote(await request.json().catch(() => null));
        if (typeof content === "string") return json({ error: content }, 422);
        if (id && !notes.some((n) => n.id === id)) return json({ error: "not-found" }, 404);
        const note: Note = { id: id || crypto.randomUUID(), ...content };
        await store.set(KEY, id ? notes.map((n) => (n.id === id ? note : n)) : [...notes, note]);
        // English for the container log; the key shows the line in the language of whoever reads it.
        logger.info(
          id ? "Note changed" : "Note added",
          { note: note.id },
          id ? "notes.log.changed" : "notes.log.added",
        );
        return json(note, id ? 200 : 201);
      }
      if (id && method === "DELETE") {
        if (!notes.some((n) => n.id === id)) return json({ error: "not-found" }, 404);
        await store.set(
          KEY,
          notes.filter((n) => n.id !== id),
        );
        logger.info("Note removed", { note: id }, "notes.log.removed");
        return new Response(null, { status: 204 });
      }
      return new Response(null, { status: 405 });
    },
  };
}

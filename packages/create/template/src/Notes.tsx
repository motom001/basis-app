/** The app's own area: the list of notes in the middle, one note as a form on the right. */
import { useCallback, useEffect, useState } from "react";
import {
  Button,
  ColumnHead,
  EntryList,
  ListEntry,
  Notice,
  SAVE_BAR_TEXTS_DE,
  SAVE_BAR_TEXTS_EN,
  SaveBar,
  useDraft,
} from "@basis-app/ui";
import { PageHead, useWorkbench, type Texts } from "@basis-app/workbench";
import { TEXT_MAX, TITLE_MAX, type Note } from "../shared/notes.ts";

/** Told to the list and the page after every change. */
const CHANGED = "app:notes";
const NEW = "new";
const EMPTY = { title: "", text: "" };

async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    ...(body === undefined
      ? {}
      : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
  const answer = (response.status === 204 ? {} : await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(answer.error);
  return answer;
}

function useNotes() {
  const [notes, setNotes] = useState<readonly Note[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      setNotes((await send<{ notes: Note[] }>("GET", "/api/notes")).notes);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    void load();
    window.addEventListener(CHANGED, load);
    return () => window.removeEventListener(CHANGED, load);
  }, [load]);
  return { notes, failed };
}

export function NoteList({
  texts: { t },
  current,
  hrefOf,
}: {
  readonly texts: Texts;
  readonly current?: string;
  readonly hrefOf: (id: string) => string;
}) {
  const { notes, failed } = useNotes();
  return (
    <>
      <ColumnHead title={t("workbench.area.notes.name")} />
      <p>
        <a className="ba-button ba-button--create ba-button--small" href={hrefOf(NEW)}>
          {t("notes.add")}
        </a>
      </p>
      {failed && <Notice tone="bad">{t("notes.failed")}</Notice>}
      {!notes && !failed && <p className="app-quiet">{t("notes.loading")}</p>}
      {notes?.length === 0 && <p className="app-quiet">{t("notes.empty")}</p>}
      {notes && notes.length > 0 && (
        <EntryList label={t("workbench.area.notes.name")}>
          {notes.map((note) => (
            <ListEntry
              key={note.id}
              title={note.title}
              sub={note.text}
              current={note.id === current}
              href={hrefOf(note.id)}
            />
          ))}
        </EntryList>
      )}
    </>
  );
}

interface PageProps {
  readonly texts: Texts;
  readonly narrow: boolean;
  /** Opens a note, or the list with `null`. */
  readonly go: (id: string | null) => void;
}

export function NotePage({ id, ...props }: PageProps & { readonly id?: string }) {
  const { t } = props.texts;
  const { notes } = useNotes();
  if (!id) return <p className="app-quiet">{t("notes.pick")}</p>;
  if (id === NEW) return <NoteForm key={NEW} {...props} />;
  if (!notes) return <p className="app-quiet">{t("notes.loading")}</p>;
  const note = notes.find((n) => n.id === id);
  if (!note) return <Notice tone="warn">{t("notes.gone")}</Notice>;
  return <NoteForm key={id} note={note} {...props} />;
}

function NoteForm({ note, texts, narrow, go }: PageProps & { readonly note?: Note }) {
  const { t } = texts;
  const { reloadCounts } = useWorkbench();
  const [saved, setSaved] = useState({ ...EMPTY, ...note });
  const [form, setForm] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const draft = useDraft(saved, form, {
    isNew: !note,
    reset: () => setForm(saved),
    close: () => go(null),
  });

  /** Runs a change, tells the list and the counts, and says in words what went wrong. */
  const run = async (change: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await change();
      window.dispatchEvent(new Event(CHANGED));
      await reloadCounts();
    } catch (e) {
      const reason = e instanceof Error && ["title", "text"].includes(e.message) ? e.message : "";
      setError(t(`notes.error.${reason || "other"}`));
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    run(async () => {
      const kept = note
        ? await send<Note>("PUT", `/api/notes/${note.id}`, form)
        : await send<Note>("POST", "/api/notes", form);
      setSaved(kept);
      setForm(kept);
      if (!note) go(kept.id);
    });
  const remove = () =>
    run(async () => {
      await send("DELETE", `/api/notes/${note?.id ?? ""}`);
      go(null);
    });

  return (
    <form
      className="app-form"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <PageHead
        title={note ? saved.title : t("notes.new")}
        over={t("workbench.area.notes.name")}
        narrow={narrow}
        texts={texts}
      >
        {t("notes.lead")}
      </PageHead>
      {error && <Notice tone="bad">{error}</Notice>}
      <label className="app-field">
        <span>{t("notes.title")}</span>
        <input
          value={form.title}
          maxLength={TITLE_MAX}
          required
          onChange={(e) => setForm({ ...form, title: e.target.value })}
        />
      </label>
      <label className="app-field">
        <span>{t("notes.text")}</span>
        <textarea
          rows={6}
          value={form.text}
          maxLength={TEXT_MAX}
          onChange={(e) => setForm({ ...form, text: e.target.value })}
        />
      </label>
      <SaveBar
        draft={draft}
        item={note ? saved.title : t("notes.item")}
        texts={texts.language.startsWith("de") ? SAVE_BAR_TEXTS_DE : SAVE_BAR_TEXTS_EN}
        busy={busy}
        invalid={!form.title.trim()}
        remove={
          note && (
            <Button kind="danger" small onClick={() => void remove()}>
              {t("notes.remove")}
            </Button>
          )
        }
      />
    </form>
  );
}

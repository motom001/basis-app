/**
 * The app's own area (#166): rooms of the demo house. A list in the middle, the room on the right,
 * a form that ends with the save bar. Talks to `/api/rooms` like it would to a real server.
 */
import { useCallback, useEffect, useState } from "react";
import {
  Icon,
  ColumnHead,
  EntryList,
  ListEntry,
  Notice,
  SaveBar,
  SAVE_BAR_TEXTS_DE,
  SAVE_BAR_TEXTS_EN,
  Tag,
  useDraft,
} from "@basis-app/ui";
import { PageHead, anchor, useWorkbench, type Texts } from "@basis-app/workbench";
import { FLOORS, type Room } from "../browser/rooms.js";

const CHANGED = "showcase:rooms";
const NEW = "new";

async function call<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: {
      accept: "application/json",
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (response.status === 204) return undefined as T;
  const answer = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(answer.error ?? String(response.status));
  return answer;
}

export function useRooms() {
  const [rooms, setRooms] = useState<readonly Room[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      setRooms((await call<{ rooms: Room[] }>("/api/rooms")).rooms);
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
  return { rooms, failed };
}

export function RoomList({
  texts,
  current,
  hrefOf,
}: {
  readonly texts: Texts;
  readonly current?: string;
  readonly hrefOf: (id: string) => string;
}) {
  const t = texts.t;
  const { rooms, failed } = useRooms();
  return (
    <div className="showcase-list" {...anchor("rooms.list")}>
      <ColumnHead title={t("showcase.rooms.title")} />
      <p className="showcase-actions">
        <a
          className="ba-button ba-button--create ba-button--small"
          href={hrefOf(NEW)}
          {...anchor("rooms.add")}
        >
          {t("showcase.rooms.add")}
        </a>
      </p>
      {failed && <Notice tone="bad">{t("showcase.rooms.failed")}</Notice>}
      {!rooms && !failed && <p className="showcase-quiet">{t("showcase.rooms.loading")}</p>}
      {rooms?.length === 0 && <p className="showcase-quiet">{t("showcase.rooms.empty")}</p>}
      {rooms && rooms.length > 0 && (
        <EntryList label={t("showcase.rooms.title")}>
          {rooms.map((room) => (
            <ListEntry
              key={room.id}
              title={room.name}
              sub={`${t(`showcase.rooms.floor.${room.floor}`)} · ${room.temperature.toLocaleString(texts.language)} °C`}
              tag={
                room.sensor === null ? (
                  <Tag tone="warn" small>
                    {t("showcase.rooms.sensor.none")}
                  </Tag>
                ) : undefined
              }
              current={room.id === current}
              href={hrefOf(room.id)}
            />
          ))}
        </EntryList>
      )}
    </div>
  );
}

interface Form {
  name: string;
  floor: string;
  temperature: string;
  sensor: string;
}

const formOf = (room: Room | undefined): Form => ({
  name: room?.name ?? "",
  floor: room?.floor ?? "ground",
  temperature: String(room?.temperature ?? 20),
  sensor: room?.sensor ?? "",
});

export function RoomPage({
  texts,
  id,
  narrow,
  go,
}: {
  readonly texts: Texts;
  readonly id?: string;
  readonly narrow: boolean;
  readonly go: (id: string | null) => void;
}) {
  const t = texts.t;
  const { rooms } = useRooms();
  if (!id) return <p className="showcase-quiet showcase-pick">{t("showcase.rooms.pick")}</p>;
  if (!rooms) return <p className="showcase-quiet">{t("showcase.rooms.loading")}</p>;
  const room = rooms.find((r) => r.id === id);
  if (id !== NEW && !room) return <Notice tone="warn">{t("showcase.rooms.removed")}</Notice>;
  return <RoomForm key={id} texts={texts} room={room} narrow={narrow} go={go} />;
}

function RoomForm({
  texts,
  room,
  narrow,
  go,
}: {
  readonly texts: Texts;
  readonly room: Room | undefined;
  readonly narrow: boolean;
  readonly go: (id: string | null) => void;
}) {
  const t = texts.t;
  const { reloadCounts } = useWorkbench();
  const [saved, setSaved] = useState(() => formOf(room));
  const [form, setForm] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isNew = room === undefined;
  const barTexts = texts.language.startsWith("de") ? SAVE_BAR_TEXTS_DE : SAVE_BAR_TEXTS_EN;
  const draft = useDraft(saved, form, {
    isNew,
    texts: barTexts,
    reset: () => setForm(saved),
    close: () => go(null),
  });
  const set = (part: Partial<Form>) => setForm((now) => ({ ...now, ...part }));
  const changed = async () => {
    window.dispatchEvent(new Event(CHANGED));
    await reloadCounts();
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const body = { ...form, temperature: Number(form.temperature) };
      const answer = isNew
        ? await call<Room>("/api/rooms", "POST", body)
        : await call<Room>(`/api/rooms/${encodeURIComponent(room.id)}`, "PUT", body);
      setSaved(formOf(answer));
      setForm(formOf(answer));
      await changed();
      if (isNew) go(answer.id);
    } catch (e) {
      setError(t(`showcase.rooms.error.${e instanceof Error ? e.message : "name"}`));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!room) return;
    await call(`/api/rooms/${encodeURIComponent(room.id)}`, "DELETE");
    await changed();
    go(null);
  };
  return (
    <form
      className="showcase-form"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <PageHead
        title={isNew ? t("showcase.rooms.new") : room.name}
        over={t("workbench.area.rooms.name")}
        narrow={narrow}
        texts={texts}
      >
        {t("showcase.rooms.lead")}
      </PageHead>
      {error && <Notice tone="bad">{error}</Notice>}
      <label className="showcase-field">
        <span>{t("showcase.rooms.name")}</span>
        <input
          value={form.name}
          maxLength={60}
          required
          onChange={(e) => set({ name: e.target.value })}
        />
      </label>
      <label className="showcase-field">
        <span>{t("showcase.rooms.floor")}</span>
        <select value={form.floor} onChange={(e) => set({ floor: e.target.value })}>
          {FLOORS.map((floor) => (
            <option key={floor} value={floor}>
              {t(`showcase.rooms.floor.${floor}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="showcase-field">
        <span>{t("showcase.rooms.temperature")}</span>
        <input
          type="number"
          min={5}
          max={30}
          step={0.5}
          value={form.temperature}
          onChange={(e) => set({ temperature: e.target.value })}
        />
      </label>
      <label className="showcase-field">
        <span>{t("showcase.rooms.sensor")}</span>
        <input
          value={form.sensor}
          maxLength={40}
          placeholder={t("showcase.rooms.sensor.none")}
          onChange={(e) => set({ sensor: e.target.value })}
        />
      </label>
      <SaveBar
        draft={draft}
        item={isNew ? t("showcase.rooms.new") : room.name}
        texts={barTexts}
        busy={busy}
        invalid={!form.name.trim()}
        remove={
          isNew
            ? undefined
            : {
                label: t("showcase.rooms.remove"),
                icon: <Icon name="trash-2" />,
                onClick: () => remove(),
              }
        }
      />
    </form>
  );
}

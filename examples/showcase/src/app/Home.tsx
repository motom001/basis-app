/**
 * The showcase's work area (#181): what a person of the app works with every day, next to the
 * Workbench where it is set up. Here the rooms of the demo house as cards; the search in the app
 * bar filters them as you type.
 */
import { Notice, Tag } from "@basis-app/ui";
import { anchor, type Texts } from "@basis-app/workbench";
import type { Room } from "../browser/rooms.js";
import { useRooms } from "./Rooms.js";

/** Lower case without accents, so "kuche" finds "Küche". */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Does a room fit the search? Every word must occur in its name, floor or sensor. */
export function fits(room: Room, floorName: string, query: string): boolean {
  const words = plain(query).split(/\s+/).filter(Boolean);
  const hay = plain([room.name, floorName, room.sensor ?? ""].join(" "));
  return words.every((w) => hay.includes(w));
}

export function Home({
  texts,
  query,
  hrefOf,
}: {
  readonly texts: Texts;
  readonly query: string;
  /** The room in the Workbench, where it is set up. */
  readonly hrefOf: (id: string) => string;
}) {
  const t = texts.t;
  const { rooms, failed } = useRooms();
  const floorName = (floor: string) => t(`showcase.rooms.floor.${floor}`);
  const shown = rooms?.filter((r) => fits(r, floorName(r.floor), query)) ?? [];
  return (
    <div className="showcase-home" {...anchor("home")}>
      <h1>{t("showcase.rooms.title")}</h1>
      <p className="showcase-quiet">{t("showcase.home.lead")}</p>
      {failed && <Notice tone="bad">{t("showcase.rooms.failed")}</Notice>}
      {!rooms && !failed && <p className="showcase-quiet">{t("showcase.rooms.loading")}</p>}
      {rooms?.length === 0 && <p className="showcase-quiet">{t("showcase.rooms.empty")}</p>}
      {rooms && rooms.length > 0 && shown.length === 0 && (
        <p className="showcase-quiet" role="status">
          {t("showcase.home.none", { text: query.trim() })}
        </p>
      )}
      <ul className="showcase-cards" {...anchor("home.rooms")}>
        {shown.map((room) => (
          <li key={room.id} className="showcase-card">
            <a href={hrefOf(room.id)}>
              <strong>{room.name}</strong>
              <span className="showcase-card__temp">
                {room.temperature.toLocaleString(texts.language)} °C
              </span>
              <span className="showcase-quiet">
                {floorName(room.floor)}
                {room.sensor ? ` · ${room.sensor}` : ""}
              </span>
              {room.sensor === null && (
                <Tag tone="warn" small>
                  {t("showcase.home.no-sensor")}
                </Tag>
              )}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

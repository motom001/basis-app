/**
 * The showcase's work area (#181, #575): what a person of the app works with every day, next to the
 * Workbench where it is set up. Three columns: the floors, their rooms, the chosen room. The search in
 * the app bar filters the rooms as you type.
 */
import { EntryList, Facts, ListEntry, ListHead, Notice, SideNav, Tag } from "@basis-app/ui";
import { PageHead, WorkArea, anchor, type Texts } from "@basis-app/workbench";
import { FLOORS, type Room } from "../browser/rooms.js";
import { useRooms } from "./Rooms.js";
import { SUPPORT } from "../support.js";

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
  home,
  entry,
  floor,
  setUpHref,
}: {
  readonly texts: Texts;
  readonly query: string;
  /** Address of the work area; a room stands below it, the floor in `?floor=`. */
  readonly home: string;
  readonly entry: string | undefined;
  readonly floor: string | null;
  /** The room in the Workbench, where it is set up. */
  readonly setUpHref: (id: string) => string;
}) {
  const t = texts.t;
  const { rooms, failed } = useRooms();
  const floorName = (id: string) => t(`showcase.rooms.floor.${id}`);
  const view = floor !== null && (FLOORS as readonly string[]).includes(floor) ? floor : "all";
  const address = (id: string, room?: string) =>
    `${home}${room ? `/${encodeURIComponent(room)}` : ""}${id === "all" ? "" : `?floor=${id}`}`;
  const on = (id: string) => (rooms ?? []).filter((r) => id === "all" || r.floor === id);
  const shown = on(view).filter((r) => fits(r, floorName(r.floor), query));
  const degrees = (room: Room) => `${room.temperature.toLocaleString(texts.language)} °C`;
  const room = rooms?.find((r) => r.id === entry);
  const title = view === "all" ? t("showcase.home.all") : floorName(view);

  const list = (
    <div {...anchor("home.rooms")}>
      <ListHead title={title} />
      {failed && <Notice tone="bad">{t("showcase.rooms.failed")}</Notice>}
      {!rooms && !failed && <p className="showcase-quiet">{t("showcase.rooms.loading")}</p>}
      {rooms && shown.length === 0 && (
        <p className="showcase-quiet" role="status">
          {query.trim()
            ? t("showcase.home.none", { text: query.trim() })
            : t("showcase.rooms.empty")}
        </p>
      )}
      {shown.length > 0 && (
        <EntryList label={title}>
          {shown.map((r) => (
            <ListEntry
              key={r.id}
              title={r.name}
              sub={`${floorName(r.floor)} · ${degrees(r)}`}
              tag={
                r.sensor === null ? (
                  <Tag tone="warn" small>
                    {t("showcase.home.no-sensor")}
                  </Tag>
                ) : undefined
              }
              current={r.id === entry}
              href={address(view, r.id)}
            />
          ))}
        </EntryList>
      )}
    </div>
  );

  return (
    <div className="showcase-home" {...anchor("home")}>
      <WorkArea
        name={t("showcase.rooms.title")}
        texts={texts}
        open={entry}
        home={address(view)}
        person="you"
        storagePrefix="basis-app-showcase:"
        support={SUPPORT}
        views={
          <SideNav
            current={view}
            locale={texts.language}
            texts={{
              label: t("showcase.home.views"),
              search: t("showcase.home.views.search"),
              nothing: t("showcase.home.views.none"),
            }}
            groups={[
              {
                items: ["all", ...FLOORS].map((id) => ({
                  id,
                  label: id === "all" ? t("showcase.home.all") : floorName(id),
                  href: address(id),
                  count: on(id).length,
                })),
              },
            ]}
          />
        }
        list={list}
        page={
          room ? (
            <>
              <PageHead title={room.name} texts={texts} help={false} />
              <Facts
                rows={[
                  { label: t("showcase.rooms.floor"), value: floorName(room.floor) },
                  { label: t("showcase.rooms.temperature"), value: degrees(room) },
                  {
                    label: t("showcase.rooms.sensor"),
                    value: room.sensor ?? t("showcase.rooms.sensor.none"),
                  },
                ]}
              />
              <p>
                <a className="ba-button ba-button--small" href={setUpHref(room.id)}>
                  {t("showcase.home.set-up")}
                </a>
              </p>
            </>
          ) : entry !== undefined && rooms ? (
            <Notice tone="warn">{t("showcase.rooms.removed")}</Notice>
          ) : (
            <p className="showcase-quiet">{t("showcase.home.lead")}</p>
          )
        }
      />
    </div>
  );
}

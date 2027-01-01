/**
 * The app's own part (#166): rooms of a made-up house. It is written like any server part of an
 * app on basis-app: Web `Request` in, `Response` out, data through the `Store` port, every change
 * in the log. The Workbench's guard checks the right to the area "rooms" before it runs.
 */
import type { Logger, Store } from "@basis-app/workbench/server";

export interface Room {
  readonly id: string;
  readonly name: string;
  readonly floor: string;
  readonly temperature: number;
  /** Name of the temperature sensor, or `null` when the room has none. */
  readonly sensor: string | null;
}

const ROOM_NAMES = {
  living: { en: "Living room", de: "Wohnzimmer" },
  kitchen: { en: "Kitchen", de: "Küche" },
  office: { en: "Office", de: "Arbeitszimmer" },
  bedroom: { en: "Bedroom", de: "Schlafzimmer" },
  bathroom: { en: "Bathroom", de: "Bad" },
} as const;

/** The rooms of the demo house on the first visit, named in the browser's language. */
export function demoRooms(language: string): Room[] {
  const lang = language.startsWith("de") ? "de" : "en";
  const room = (
    id: keyof typeof ROOM_NAMES,
    floor: string,
    temperature: number,
    sensor: string | null,
  ) => ({
    id,
    name: ROOM_NAMES[id][lang],
    floor,
    temperature,
    sensor,
  });
  return [
    room("living", "ground", 21, "Sensor 1"),
    room("kitchen", "ground", 20, "Sensor 2"),
    room("office", "upper", 20, "Sensor 3"),
    room("bedroom", "upper", 18, "Sensor 4"),
    room("bathroom", "upper", 23, null),
  ];
}

const KEY = "showcase.rooms";
export const FLOORS = ["basement", "ground", "upper", "attic"] as const;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });

/** Checks what a person typed; returns the room or a reason. */
export function readRoom(input: unknown, id: string): Room | string {
  const value = (input ?? {}) as Record<string, unknown>;
  const name = typeof value.name === "string" ? value.name.trim() : "";
  if (!name || name.length > 60) return "name";
  const floor = typeof value.floor === "string" ? value.floor : "";
  if (!(FLOORS as readonly string[]).includes(floor)) return "floor";
  const temperature = Number(value.temperature);
  if (!Number.isFinite(temperature) || temperature < 5 || temperature > 30) return "temperature";
  const sensor =
    typeof value.sensor === "string" && value.sensor.trim()
      ? value.sensor.trim().slice(0, 40)
      : null;
  return { id, name, floor, temperature: Math.round(temperature * 2) / 2, sensor };
}

export function createRooms(options: {
  readonly store: Store;
  readonly logger: Logger;
  /** Language of the demo rooms on the first visit. */
  readonly language?: string;
}) {
  const { store, logger } = options;
  const list = async () => (await store.get<Room[]>(KEY)) ?? demoRooms(options.language ?? "en");
  const save = (rooms: readonly Room[]) => store.set(KEY, rooms);

  return {
    list,
    async handle(request: Request): Promise<Response | null> {
      const path = new URL(request.url).pathname;
      if (!path.startsWith("/api/rooms")) return null;
      const id = decodeURIComponent(path.slice("/api/rooms/".length));
      const rooms = await list();
      if (path === "/api/rooms" && request.method === "GET") return json({ rooms });
      if (path === "/api/rooms" && request.method === "POST") {
        const room = readRoom(await request.json(), crypto.randomUUID().slice(0, 8));
        if (typeof room === "string") return json({ error: room }, 422);
        await save([...rooms, room]);
        logger.info("Room added", { room: room.id, name: room.name }, "rooms.log.added");
        return json(room, 201);
      }
      const at = rooms.findIndex((r) => r.id === id);
      if (at < 0) return json({ error: "not-found" }, 404);
      if (request.method === "PUT") {
        const room = readRoom(await request.json(), id);
        if (typeof room === "string") return json({ error: room }, 422);
        await save(rooms.map((r) => (r.id === id ? room : r)));
        logger.info("Room changed", { room: id, name: room.name }, "rooms.log.changed");
        return json(room);
      }
      if (request.method === "DELETE") {
        await save(rooms.filter((r) => r.id !== id));
        logger.warn("Room removed", { room: id }, "rooms.log.removed");
        return new Response(null, { status: 204 });
      }
      return new Response(null, { status: 405 });
    },
  };
}

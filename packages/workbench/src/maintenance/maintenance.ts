import type { AreaDefinition } from "../areas.js";

/** The Workbench area of maintenance mode; the app adds it to its areas (#557). */
export const MAINTENANCE_AREA: AreaDefinition = {
  path: "maintenance-mode",
  icon: "lock",
  group: "maintenance",
  help: "maintenance/",
};

/** One signed-in session, as `maintenanceRoutes` of `@basis-app/server` lists it. */
export interface MaintenanceSession {
  readonly id: string;
  readonly name: string;
  readonly admin: boolean;
  readonly current: boolean;
  readonly userAgent: string;
  readonly address: string;
  readonly lastUsed: string;
}

/** What the routes of maintenance mode answer (`MaintenanceAnswer` of `@basis-app/server`). */
export interface MaintenanceAnswer {
  readonly stage: "off" | "announced" | "active";
  readonly text: string;
  readonly start: string | null;
  readonly end: string | null;
  /** E-mail address of the admin; null when the app switched it on itself. */
  readonly by: string | null;
  readonly lockedNow: boolean;
  readonly secondsUntilStart: number | null;
  /** Missing or null: the app gives no list. */
  readonly sessions?: readonly MaintenanceSession[] | null;
}

/** What the plan of start and end is missing, as a key of the texts; null: it fits. */
export function planProblem(start: string, end: string, now: Date): string | null {
  const from = Date.parse(start);
  if (Number.isNaN(from)) return "workbench.maintenance.start.missing";
  if (from <= now.getTime()) return "workbench.maintenance.start.past";
  if (from > now.getTime() + 24 * 3_600_000) return "workbench.maintenance.start.far";
  if (end && Date.parse(end) <= from) return "workbench.maintenance.end.early";
  return null;
}

/** A moment for `<input type="datetime-local">`, in the browser's time zone. */
export function localInput(moment: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${moment.getFullYear()}-${two(moment.getMonth() + 1)}-${two(moment.getDate())}T${two(moment.getHours())}:${two(moment.getMinutes())}`;
}

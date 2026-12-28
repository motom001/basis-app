import type { MaintenanceAnswer, MaintenanceSession } from "./maintenance.js";

const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/140.0 Safari/537.36";
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Version/19.0 Safari/604.1";
const LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0";

/** Made-up sessions of the demo house (#557); the addresses are from the range for examples. */
export function demoMaintenanceSessions(now = Date.now()): MaintenanceSession[] {
  const line = (id: string, name: string, admin: boolean, userAgent: string, minutes: number) => ({
    id,
    name,
    admin,
    current: id === "s1",
    userAgent,
    address: "192.0.2.0/24",
    lastUsed: new Date(now - minutes * 60_000).toISOString(),
  });
  return [
    line("s1", "Lea Demo", true, MAC, 0),
    line("s2", "Jonas Demo", false, PHONE, 4),
    line("s3", "Mia Demo", false, LINUX, 37),
  ];
}

/**
 * Answers `GET /api/status` and the routes of `maintenanceRoutes` in memory, like the server: an announced
 * maintenance begins when its time has come. `null` for other paths.
 */
export function demoMaintenance(clock: () => number = Date.now) {
  const off = {
    stage: "off",
    text: "",
    start: null,
    end: null,
    by: null,
    lockedNow: false,
  } as const;
  let s: Omit<MaintenanceAnswer, "secondsUntilStart" | "sessions"> = off;
  let sessions = demoMaintenanceSessions(clock());
  const activate = (lockedNow = false) => {
    s = { ...s, stage: "active", start: new Date(clock()).toISOString(), lockedNow };
    sessions = sessions.filter((x) => x.current);
  };
  const answer = (): MaintenanceAnswer => {
    if (s.stage === "announced" && s.start && Date.parse(s.start) <= clock()) activate();
    const left = s.stage === "announced" && s.start ? Date.parse(s.start) - clock() : null;
    return { ...s, secondsUntilStart: left === null ? null : Math.round(left / 1000), sessions };
  };
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  return {
    /** The part of `GET /api/status` about maintenance. */
    status() {
      const { stage, start, end, text, secondsUntilStart } = answer();
      return { maintenance: stage, start, end, text, secondsUntilStart };
    },
    async handle(request: Request): Promise<Response | null> {
      const step = /\/api\/maintenance(?:\/(on|now|off))?$/u.exec(new URL(request.url).pathname);
      if (!step) return null;
      const before = answer();
      if (step[1] === "off") s = off;
      else if (step[1] === "now") activate(before.lockedNow);
      else if (step[1] === "on") {
        const body = (await request.json().catch(() => ({}))) as {
          text?: string;
          start?: string;
          end?: string | null;
          lockNow?: boolean;
        };
        const plan = { text: body.text ?? "", end: body.end ?? null };
        if (before.stage === "active") s = { ...s, ...plan };
        else
          s = {
            ...off,
            ...plan,
            stage: "announced",
            by: "lea@demo.invalid",
            start: body.start ?? null,
          };
        if (body.lockNow) activate(true);
      }
      return json(answer());
    },
  };
}

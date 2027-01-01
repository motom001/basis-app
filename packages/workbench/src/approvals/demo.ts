import type { ActiveRelease, ApprovalsAnswer, WaitingApproval } from "./approvals.js";

const HOUSE = { en: "Home Assistant", de: "Home Assistant" };

/** Made-up requests of the demo house (#561). */
export function demoWaitingApprovals(now = Date.now()): WaitingApproval[] {
  const line = (
    id: string,
    tool: string,
    title: WaitingApproval["title"],
    preview: string,
    input: object,
    deletes: boolean,
    minutes: number,
  ): WaitingApproval => ({
    id,
    app: "Claude",
    tool,
    title,
    scopeTitle: HOUSE,
    preview,
    input: JSON.stringify(input, null, 2),
    deletes,
    askedAt: now - minutes * 60_000,
    until: now + (10 - minutes) * 60_000,
  });
  return [
    line(
      "a1",
      "home_assistant.setup.change",
      { en: "Change areas and helpers", de: "Bereiche und Helfer ändern" },
      "Would add the area “Demo greenhouse” on the ground floor.",
      { action: "add", kind: "area", name: "Demo greenhouse", floor: "ground" },
      false,
      1,
    ),
    line(
      "a2",
      "home_assistant.setup.change",
      { en: "Change areas and helpers", de: "Bereiche und Helfer ändern" },
      "Would remove the helper “Demo holiday mode”.",
      { action: "remove", kind: "helper", id: "demo_holiday_mode" },
      true,
      4,
    ),
  ];
}

/** Answers the routes of `approvalRoutes` in memory, like the server. `null` for other paths. */
export function demoApprovals(clock: () => number = Date.now) {
  let waiting = demoWaitingApprovals(clock());
  let releases: ActiveRelease[] = [];
  let devices = [
    {
      id: "d1",
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Version/19.0 Safari/604.1",
      createdAt: clock() - 86_400_000,
      sentAt: clock() - 60_000,
    },
  ];
  let lost = [
    {
      id: "d2",
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/19.0 Safari/605.1",
      createdAt: clock() - 30 * 86_400_000,
      failedAt: clock() - 2 * 86_400_000,
    },
  ];
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  const done = () => new Response(null, { status: 204 });
  return {
    count: () => waiting.length,
    async handle(request: Request): Promise<Response | null> {
      const m = /\/api\/(approvals|push)(?:\/(.+))?$/u.exec(new URL(request.url).pathname);
      if (!m) return null;
      const [, part, rest] = m;
      if (part === "push") {
        if (request.method === "GET") return json({ publicKey: "", devices, lost });
        if (rest === "test") return json({ sent: devices.length, failed: 0 });
        if (request.method === "DELETE") {
          devices = devices.filter((d) => d.id !== rest);
          lost = lost.filter((d) => d.id !== rest);
        }
        return done();
      }
      if (request.method === "GET")
        return json({
          waiting,
          releases,
          releaseMinutes: [15, 60],
        } satisfies ApprovalsAnswer);
      if (request.method === "DELETE") {
        releases = releases.filter((r) => `releases/${r.id}` !== rest);
        return done();
      }
      const found = waiting.find((w) => w.id === rest);
      if (!found) return new Response(JSON.stringify({ error: "Gone." }), { status: 404 });
      const body = (await request.json()) as { allow: boolean; releaseMinutes?: number };
      waiting = waiting.filter((w) => w !== found);
      if (body.allow && body.releaseMinutes) {
        const since = clock();
        releases = [
          {
            id: "r1",
            app: found.app,
            scopeTitle: found.scopeTitle,
            since,
            until: since + body.releaseMinutes * 60_000,
          },
        ];
      }
      return done();
    },
  };
}

/**
 * Made-up users for the showcase and tests (#174): the account routes of `@basis-app/server`
 * answered in memory, so the users page works without a server. Names, addresses (`.invalid`)
 * and IP addresses (192.0.2.0/24, for documentation) are invented.
 */
import {
  NO_ABSENCE,
  type Absence,
  type ServiceAccountRow,
  type SessionLine,
  type UserRow,
} from "./users.js";
import { withoutSlash } from "../trim.js";

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const CHROME_WIN =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const SAFARI_IOS =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const FIREFOX_LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0";

interface Person {
  row: UserRow;
  sessions: SessionLine[];
  passkeys: number;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });

function people(now: number): Person[] {
  const row = (r: Partial<UserRow> & Pick<UserRow, "id" | "name" | "email">): UserRow => ({
    role: "person",
    locked: false,
    locale: null,
    lastSignInAt: now - 2 * DAY,
    createdAt: now - 30 * DAY,
    updatedAt: now - 2 * DAY,
    hasPassword: true,
    secondFactor: false,
    openLink: null,
    lastActiveAt: now - 2 * DAY,
    activeNow: false,
    adminAreas: [],
    absence: NO_ABSENCE,
    ...r,
  });
  const session = (
    id: string,
    ua: string,
    last: number,
    since: number,
    current = false,
  ): SessionLine => ({
    id,
    userAgent: ua,
    lastUsedAt: now - last,
    createdAt: now - since,
    expiresAt: now + 14 * DAY,
    address: `192.0.2.${String(10 + Number(id.slice(-1)) * 7)}`,
    current,
    activeNow: last < 15 * MIN,
  });
  return [
    {
      row: row({
        id: "demo-lea",
        name: "Lea Demo",
        email: "lea@demo.invalid",
        role: "admin",
        adminAreas: null,
        lastSignInAt: now - 3 * 60 * MIN,
        lastActiveAt: now - MIN,
        activeNow: true,
        secondFactor: true,
      }),
      sessions: [
        session("s-lea-1", CHROME_WIN, MIN, 3 * 60 * MIN, true),
        session("s-lea-2", SAFARI_IOS, 2 * DAY, 9 * DAY),
        session("s-lea-3", FIREFOX_LINUX, 5 * DAY, 12 * DAY),
      ],
      passkeys: 1,
    },
    {
      row: row({
        id: "demo-mo",
        name: "Mo Beispiel",
        email: "mo@demo.invalid",
        role: "admin",
        adminAreas: ["log", "errors", "versions", "health"],
        lastSignInAt: now - DAY,
        lastActiveAt: now - 20 * 60 * MIN,
      }),
      sessions: [session("s-mo-1", SAFARI_IOS, 20 * 60 * MIN, DAY)],
      passkeys: 0,
    },
    {
      row: row({
        id: "demo-sam",
        name: "Sam Muster",
        email: "sam@demo.invalid",
        lastSignInAt: now - 4 * DAY,
        lastActiveAt: now - 4 * DAY,
        absence: {
          on: true,
          from: null,
          to: new Date(now + 6 * DAY).toISOString().slice(0, 10),
          deputyId: "demo-mo",
        },
      }),
      sessions: [],
      passkeys: 0,
    },
    {
      row: row({
        id: "demo-dana",
        name: "Dana Probe",
        email: "dana@demo.invalid",
        hasPassword: false,
        lastSignInAt: null,
        lastActiveAt: null,
        openLink: { expiresAt: now + 50 * MIN },
        createdAt: now - 10 * MIN,
      }),
      sessions: [],
      passkeys: 0,
    },
    {
      row: row({
        id: "demo-kim",
        name: "Kim Alt",
        email: "kim@demo.invalid",
        locked: true,
        lastSignInAt: now - 90 * DAY,
        lastActiveAt: now - 90 * DAY,
      }),
      sessions: [],
      passkeys: 0,
    },
  ];
}

function systemAccounts(now: number): ServiceAccountRow[] {
  const pkg = (
    id: string,
    name: string,
    rights: string[],
    extra: Partial<ServiceAccountRow> = {},
  ) => ({
    id: `package:${id}`,
    owner: "package",
    ownerId: id,
    name,
    rights,
    paused: false,
    lastActiveAt: now - 3 * 60 * MIN,
    farReaching: false,
    ...extra,
  });
  return [
    pkg("org.example.weather", "Weather", ["net:api.example.org"]),
    pkg("org.example.notes", "Notes", ["data:notes:read", "data:notes:write"]),
    pkg("org.example.backup-cloud", "Cloud backup", ["data:*:read"], { farReaching: true }),
    pkg("org.example.lights", "Light scenes", ["devices:lights"], {
      paused: true,
      lastActiveAt: now - 8 * DAY,
    }),
    {
      id: "program:morning",
      owner: "program",
      ownerId: "morning",
      name: "Good morning routine",
      rights: ["devices:lights", "devices:blinds"],
      paused: false,
      lastActiveAt: now - 7 * 60 * MIN,
      farReaching: false,
    },
  ];
}

/**
 * Answers `/api/accounts…`, `/api/service-accounts…` and `/api/passkeys/accounts/:id`; `null`
 * for anything else. Changes hold until the page is reloaded.
 */
export function demoUsersHandler(
  options: { readonly now?: () => number; readonly me?: string } = {},
) {
  const clock = options.now ?? Date.now;
  const me = options.me ?? "demo-lea";
  const list = people(clock());
  const system = systemAccounts(clock());
  let next = 1;
  const find = (id: string) => list.find((p) => p.row.id === id);
  const update = (p: Person, change: Partial<UserRow>) => {
    p.row = { ...p.row, ...change, updatedAt: clock() };
    return p.row;
  };
  const link = (p: Person) => ({
    sent: false,
    purpose: p.row.hasPassword ? "reset" : "invite",
    link: `https://showcase.demo.invalid/signin/link#demo-${String(next++)}`,
    expiresAt: clock() + 60 * MIN,
  });
  return async (request: Request): Promise<Response | null> => {
    const url = new URL(request.url);
    const path = withoutSlash(url.pathname);
    const m = request.method;
    const body = async () =>
      m === "GET" || m === "DELETE"
        ? {}
        : ((await request.json().catch(() => ({}))) as Record<string, unknown>);
    if (path === "/api/service-accounts" && m === "GET") {
      return json({
        summary: {
          count: system.length,
          packages: system.filter((a) => a.owner === "package").length,
          programs: system.filter((a) => a.owner === "program").length,
          paused: system.filter((a) => a.paused).length,
          farReaching: system.filter((a) => a.farReaching).length,
        },
        accounts: system,
      });
    }
    const passkeys = /^\/api\/passkeys\/accounts\/([^/]+)$/u.exec(path);
    if (passkeys) {
      const p = find(decodeURIComponent(passkeys[1]!));
      if (!p) return json({ error: "not-found" }, 404);
      if (m === "DELETE") {
        const removed = p.passkeys;
        p.passkeys = 0;
        return json({ removed });
      }
      return json({
        passkeys: Array.from({ length: p.passkeys }, (_, i) => ({ id: `pk-${String(i)}` })),
      });
    }
    if (path === "/api/accounts") {
      if (m === "GET") return json({ accounts: list.map((p) => p.row) });
      if (m === "POST") {
        const b = await body();
        const email = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
        if (!email.includes("@"))
          return json({ error: "That is not an e-mail address.", code: "invalid" }, 400);
        if (list.some((p) => p.row.email === email))
          return json({ error: "This e-mail address is taken.", code: "conflict" }, 409);
        const now = clock();
        const p: Person = {
          row: {
            id: `demo-new-${String(next++)}`,
            email,
            name:
              typeof b.name === "string" && b.name.trim() ? b.name.trim() : email.split("@")[0]!,
            role: "person",
            locked: false,
            locale: null,
            lastSignInAt: null,
            createdAt: now,
            updatedAt: now,
            hasPassword: false,
            secondFactor: false,
            openLink: { expiresAt: now + 60 * MIN },
            lastActiveAt: null,
            activeNow: false,
            adminAreas: [],
            absence: NO_ABSENCE,
          },
          sessions: [],
          passkeys: 0,
        };
        list.push(p);
        return json({ account: p.row, link: link(p) }, 201);
      }
    }
    const one = /^\/api\/accounts\/([^/]+)(?:\/([a-z-]+)(?:\/([^/]+))?)?$/u.exec(path);
    if (!one) return null;
    const p = find(decodeURIComponent(one[1]!));
    if (!p) return json({ error: "This account does not exist.", code: "not-found" }, 404);
    const sub = one[2] ?? "";
    if (sub === "") {
      if (m === "GET") return json({ account: p.row });
      if (m === "PATCH") {
        const b = await body();
        const change: { -readonly [K in keyof UserRow]?: UserRow[K] } = {};
        if (typeof b.name === "string") change.name = b.name.trim();
        if (typeof b.role === "string") change.role = b.role;
        if (b.adminAreas === null || Array.isArray(b.adminAreas))
          change.adminAreas = b.adminAreas as string[] | null;
        if (b.absence && typeof b.absence === "object") change.absence = b.absence as Absence;
        return json({ account: update(p, change) });
      }
      if (m === "DELETE") {
        if (p.row.hasPassword || p.row.lastSignInAt !== null)
          return json(
            { error: "Only accounts never used can be deleted; lock it instead.", code: "invalid" },
            409,
          );
        list.splice(list.indexOf(p), 1);
        return new Response(null, { status: 204 });
      }
    }
    if (sub === "lock" && m === "POST") {
      if (p.row.id === me)
        return json({ error: "You cannot lock yourself out.", code: "invalid" }, 409);
      p.sessions = [];
      return json({ account: update(p, { locked: true, activeNow: false }) });
    }
    if (sub === "unlock" && m === "POST") return json({ account: update(p, { locked: false }) });
    if (sub === "link" && m === "POST") {
      update(p, { openLink: { expiresAt: clock() + 60 * MIN } });
      return json({ link: link(p) });
    }
    if (sub === "second-factor" && m === "DELETE") {
      update(p, { secondFactor: false });
      return new Response(null, { status: 204 });
    }
    if (sub === "sessions") {
      const session = one[3] ? decodeURIComponent(one[3]) : null;
      if (m === "GET" && !session) return json({ sessions: p.sessions });
      if (m === "DELETE") {
        const ended = session
          ? p.sessions.filter((s) => s.id === session).length
          : p.sessions.length;
        // The showcase keeps "this session": it has no sign-in to go back to.
        p.sessions = p.sessions.filter((s) => s.current || (session !== null && s.id !== session));
        return json({ ended });
      }
    }
    return json({ error: "not-found" }, 404);
  };
}

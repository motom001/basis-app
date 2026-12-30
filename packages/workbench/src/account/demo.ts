/**
 * A made-up account of the demo house, for tests, screenshots and the README: no real data. Answers
 * the routes of `@basis-app/server` as `demoAccountFetcher` (`calls` lists what was asked).
 */
import type {
  AccountAnswer,
  ApiKeyLine,
  ApiKeyOptions,
  ConnectedApp,
  PasskeysAnswer,
  SessionLine,
  UserPackageAnswer,
} from "./account.js";

const day = (d: number, h = 9) => Date.UTC(2026, 11, d, h);

export const DEMO_ACCOUNT: AccountAnswer = {
  account: {
    id: "demo-anna",
    email: "anna@demo.invalid",
    name: "Anna Demo",
    role: "admin",
    locale: null,
    lastSignInAt: day(12, 8),
    createdAt: day(1),
  },
  picture: null,
  hasPassword: true,
  secondFactor: { enabled: true, since: day(2), recoveryCodesLeft: 9 },
  notices: [],
  fresh: false,
  passwordHint: "The song from the summer holiday",
  passwordOff: false,
};

export const DEMO_SESSIONS: readonly SessionLine[] = [
  {
    id: "s1",
    createdAt: day(12, 8),
    lastUsedAt: day(12, 10),
    expiresAt: day(26),
    userAgent: "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0",
    address: "192.0.2.10",
    current: true,
  },
  {
    id: "s2",
    createdAt: day(10, 18),
    lastUsedAt: day(11, 21),
    expiresAt: day(24),
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1",
    address: "198.51.100.7",
    current: false,
  },
];

export const DEMO_PASSKEYS: PasskeysAnswer = {
  available: true,
  passkeys: [
    {
      id: "p1",
      name: "Laptop",
      createdAt: day(3),
      lastUsedAt: day(12, 8),
      multiDevice: false,
      fits: true,
      rpId: "house.demo.invalid",
    },
    {
      id: "p2",
      name: "Phone",
      createdAt: day(4),
      lastUsedAt: day(11, 21),
      multiDevice: true,
      fits: true,
      rpId: "house.demo.invalid",
    },
  ],
};

export const DEMO_KEYS: { max: number; keys: ApiKeyLine[] } = {
  max: 10,
  keys: [
    {
      id: "k1",
      name: "Heating controller",
      prefix: "bas_key_Dm3x",
      level: "read",
      tool: null,
      expiresAt: day(31),
      createdAt: day(5),
      lastUsedAt: day(12, 7),
    },
    {
      id: "k2",
      name: "Password export",
      prefix: "bas_key_Qp7v",
      level: "read",
      tool: null,
      extras: ["passwords"],
      expiresAt: day(20),
      createdAt: day(8),
      lastUsedAt: null,
    },
  ],
};

export const DEMO_KEY_OPTIONS: ApiKeyOptions = {
  max: 10,
  levels: [
    { level: "read", title: "Read", help: "Reads everything you may read; changes nothing." },
    { level: "write", title: "Read and change", help: "Does what you may do." },
    { level: "tool", title: "One tool", help: "Only the one tool you pick." },
  ],
  tools: [{ name: "rooms.list", title: "List the rooms", writes: false }],
  extras: [
    {
      id: "passwords",
      title: "Read passwords",
      help: "Password fields come back in plain text.",
      levels: ["read", "write"],
    },
  ],
};

export const DEMO_APPS: readonly ConnectedApp[] = [
  {
    id: "g1",
    app: "Demo assistant",
    host: "assistant.demo.invalid",
    scopes: ["read"],
    createdAt: day(6),
    lastUsedAt: day(12, 9),
  },
];

/** A made-up package whose connection each person sets up for themselves (#396): a calendar. */
export const DEMO_USER_PACKAGE: UserPackageAnswer = {
  id: "calendar",
  name: "Calendar (CalDAV)",
  de: { name: "Kalender (CalDAV)", description: "Termine aus dem eigenen Kalender" },
  fields: [
    {
      key: "address",
      name: "Calendar address",
      nameDe: "Kalenderadresse",
      type: "address",
      required: true,
      example: "https://calendar.demo.invalid/dav/",
    },
    { key: "user", name: "User name", nameDe: "Benutzername", type: "text", required: true },
    {
      key: "password",
      name: "App password",
      nameDe: "App-Passwort",
      type: "secret",
      required: true,
    },
  ],
  values: {},
  secretsSet: [],
  saved: null,
  connected: false,
};

export function demoAccountFetcher(calls: string[] = []): typeof fetch {
  const answer = (body: unknown, status = 200) =>
    new Response(body === null ? null : JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  // Kept while the page is open, so the picture can be tried out; the image itself as its address.
  let picture: string | null = null;
  return async (input, init) => {
    const url = new URL(String(input), "https://demo.invalid");
    const method = init?.method ?? "GET";
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    calls.push(`${method} ${url.pathname}`);
    switch (`${method} ${url.pathname}`) {
      case "GET /api/account":
        return answer({ ...DEMO_ACCOUNT, picture });
      case "PUT /api/account/picture":
        picture = `data:image/png;base64,${String(body.picture)}`;
        return answer({ picture });
      case "DELETE /api/account/picture":
        picture = null;
        return answer(null, 204);
      case "PATCH /api/account":
        return answer({ account: { ...DEMO_ACCOUNT.account, ...body } });
      case "POST /api/account/email":
        return body.password === "right"
          ? answer({ account: DEMO_ACCOUNT.account })
          : answer({ error: "The password is not right.", code: "invalid" }, 400);
      case "POST /api/account/password":
        return answer({ ended: 1 });
      case "PUT /api/account/password-hint":
        return body.current === "right"
          ? answer({ hint: String(body.hint ?? "").trim() })
          : answer({ error: "The current password is not right.", code: "forbidden" }, 403);
      case "GET /api/account/sessions":
        return answer({ sessions: DEMO_SESSIONS });
      case "DELETE /api/account/sessions/s2":
        return answer(null, 204);
      case "POST /api/account/sessions/end-others":
        return answer({ ended: 1 });
      case "GET /api/account/apps":
        return answer({ apps: DEMO_APPS });
      case "POST /api/account/second-factor/recovery-codes":
        return answer({
          recoveryCodes: Array.from({ length: 10 }, (_, i) => `demo-${String(i).padStart(4, "0")}`),
        });
      case "GET /api/passkeys":
        return answer(DEMO_PASSKEYS);
      case "GET /api/keys":
        return answer(DEMO_KEYS);
      case "GET /api/keys/options":
        return answer(DEMO_KEY_OPTIONS);
      case "POST /api/keys":
        return body.name === "Allowed"
          ? answer({ key: { ...DEMO_KEYS.keys[0], id: "k3", ...body }, token: "bas_key_demo" }, 201)
          : answer({ error: "not-fresh", code: "not-fresh" }, 403);
      case "GET /api/account/packages":
        return answer([DEMO_USER_PACKAGE]);
      case "PUT /api/account/packages/calendar": {
        const values = (body.values ?? {}) as Record<string, unknown>;
        if (!String(values.address ?? "").startsWith("https://"))
          return answer(
            {
              error: "Please enter a public https address.",
              details: { fields: { address: "Please enter a public https address." } },
            },
            422,
          );
        const { password: _password, ...shown } = values;
        return answer({
          ...DEMO_USER_PACKAGE,
          values: shown,
          secretsSet: ["password"],
          saved: new Date(day(17)).toISOString(),
          connected: true,
        });
      }
      case "DELETE /api/account/packages/calendar":
        return answer(DEMO_USER_PACKAGE);
      default:
        return answer({ error: "not-found", code: "not-found" }, 404);
    }
  };
}

import { Accounts, type Actor } from "../accounts/accounts.js";
import { AuditLog } from "../log/audit.js";
import { memoryStore } from "../store/memory.js";
import type { Account } from "../store/types.js";
import { ApiKeys } from "./api-keys.js";
import { apiKeyRoutes } from "./routes.js";

const system: Actor = { account: null, via: "system", viaId: null };

describe("API key routes", () => {
  let actor: Actor | null;
  let routes: ReturnType<typeof apiKeyRoutes>;
  let sam: Account;
  let ada: Account;

  beforeEach(async () => {
    const store = memoryStore();
    const accounts = new Accounts(store, new AuditLog(store, Date.now), Date.now);
    sam = await accounts.create(system, { email: "sam@example.org", name: "Sam" });
    ada = await accounts.create(system, { email: "ada@example.org", name: "Ada", role: "admin" });
    const keys = new ApiKeys({
      store,
      narrowTools: [{ name: "counters.read", title: { en: "Counters", de: "Zähler" } }],
      extras: [
        {
          id: "passwords",
          title: { en: "Read passwords", de: "Passwörter lesen" },
          help: { en: "Password fields in plain text.", de: "Passwortfelder im Klartext." },
          levels: ["read"],
        },
      ],
    });
    routes = apiKeyRoutes({ keys, authenticate: async () => actor });
    actor = { account: sam, via: "session", viaId: "s1", fresh: true };
  });

  const call = async (method: string, path: string, body?: unknown, lang = "en") => {
    const res = await routes.handle(
      new Request(`https://example.org${path}`, {
        method,
        headers: { "content-type": "application/json", "accept-language": lang },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    return res ? { status: res.status, body: res.status === 204 ? null : await res.json() } : null;
  };

  it("takes only a body that says it is JSON", async () => {
    const body = JSON.stringify({ name: "Scanner", level: "read" });
    const res = await routes.handle(
      new Request("https://example.org/api/keys", { method: "POST", body }),
    );
    expect(res?.status).toBe(415);
    expect((await call("GET", "/api/keys"))?.body).toMatchObject({ keys: [] });
  });

  it("is not in charge of other paths and needs a sign-in", async () => {
    expect(await call("GET", "/api/other")).toBeNull();
    actor = null;
    expect(await call("GET", "/api/keys", undefined, "de")).toEqual({
      status: 401,
      body: { error: "Bitte melde dich an." },
    });
  });

  it("creates, lists, extends and revokes a key", async () => {
    const made = await call("POST", "/api/keys", { name: "Scanner", level: "write" });
    expect(made?.status).toBe(201);
    const { key, token } = made!.body as { key: { id: string }; token: string };
    expect(token).toMatch(/^bas_key_/);
    const list = await call("GET", "/api/keys");
    expect(list?.body).toMatchObject({ max: 50, keys: [{ id: key.id, name: "Scanner" }] });
    expect(JSON.stringify(list?.body)).not.toContain(token);
    const later = Date.now() + 86_400_000;
    expect((await call("PATCH", `/api/keys/${key.id}`, { expiresAt: later }))?.body).toMatchObject({
      expiresAt: later,
    });
    expect((await call("DELETE", `/api/keys/${key.id}`))?.status).toBe(204);
    expect((await call("DELETE", `/api/keys/${key.id}`))?.status).toBe(404);
  });

  it("answers not-fresh, refusals in the person's language and options", async () => {
    actor = { account: sam, via: "session", viaId: "s1" };
    expect(await call("POST", "/api/keys", { name: "x", level: "read" })).toEqual({
      status: 403,
      body: { error: "Please sign in again to confirm this.", code: "not-fresh" },
    });
    expect((await call("POST", "/api/keys", { name: "" }, "de"))?.body).toEqual({
      error: "Bitte einen Namen angeben, z. B. „Scanner Büro“.",
    });
    expect((await call("POST", "/api/keys", "nope"))?.status).toBe(400);
    expect((await call("GET", "/api/keys?all=1"))?.status).toBe(403);
    const options = await call("GET", "/api/keys/options", undefined, "de");
    expect(options?.body).toMatchObject({
      max: 50,
      levels: [{ level: "read", title: "nur lesen" }, { level: "write" }, { level: "tool" }],
      tools: [{ name: "counters.read", title: "Zähler", writes: false }],
      extras: [
        {
          id: "passwords",
          title: "Passwörter lesen",
          help: "Passwortfelder im Klartext.",
          levels: ["read"],
        },
      ],
    });
  });

  it("makes a key with an extra right (#349)", async () => {
    const made = await call("POST", "/api/keys", {
      name: "Export",
      level: "read",
      extras: ["passwords"],
    });
    expect(made).toMatchObject({ status: 201, body: { key: { extras: ["passwords"] } } });
    const wrong = await call("POST", "/api/keys", {
      name: "W",
      level: "write",
      extras: ["passwords"],
    });
    expect(wrong?.status).toBe(422);
  });

  it("lets admins list everyone's keys", async () => {
    await call("POST", "/api/keys", { name: "Sam's", level: "tool", tool: "counters.read" });
    actor = { account: ada, via: "session", viaId: "s2", fresh: true };
    expect((await call("GET", "/api/keys"))?.body).toMatchObject({ keys: [] });
    expect((await call("GET", "/api/keys?all=1"))?.body).toMatchObject({
      keys: [{ name: "Sam's", accountId: sam.id }],
      // Whose they are (#319).
      owners: { [sam.id]: { name: sam.name } },
    });
    expect((await call("GET", "/api/keys"))?.body).not.toHaveProperty("owners");
  });
});

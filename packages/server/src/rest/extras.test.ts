import { Accounts, type Actor } from "../accounts/accounts.js";
import { ApiKeys } from "../api-keys/api-keys.js";
import type { RequestInfo } from "../http/node.js";
import { AuditLog } from "../log/audit.js";
import { McpTools } from "../mcp/tools.js";
import { Confirmations } from "../rights/confirm.js";
import { Rights, hasExtra } from "../rights/rights.js";
import { memoryStore } from "../store/memory.js";
import type { Account } from "../store/types.js";
import { type RestCaller, restCallers, restRoutes } from "./routes.js";

/** Extra rights of API keys (#349) through the REST API. Made-up vault data only. */
const system: Actor = { account: null, via: "system", viaId: null };
const info: RequestInfo = { address: "127.0.0.1", origin: "https://home.example.org", https: true };

describe("extra rights of API keys over REST (#349)", () => {
  let keys: ApiKeys;
  let lea: Account;
  let caller: RestCaller | null;
  let handler: ReturnType<typeof restRoutes>;
  let fromKey: ReturnType<typeof restCallers>;

  beforeEach(async () => {
    const clock = Date.now;
    const store = memoryStore();
    const log = new AuditLog(store, clock);
    lea = await new Accounts(store, log, clock).create(system, {
      email: "lea@example.org",
      name: "Lea",
    });
    const rights = new Rights(store, log, clock, {
      groups: [{ name: "vault", title: { en: "Vault", de: "Tresor" } }],
    });
    keys = new ApiKeys({
      store,
      clock,
      extras: [
        {
          id: "passwords",
          title: { en: "Read passwords", de: "Passwörter lesen" },
          levels: ["read"],
        },
      ],
    });
    const tools = new McpTools(rights, [
      {
        name: "vault.entry",
        title: { en: "Vault entry", de: "Tresoreintrag" },
        description: "One entry; the password only in plain text with the right.",
        kind: "read",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
        run: async (_input, context) => ({
          text: "entry",
          data: { password: context.has?.("passwords") ? "demo-secret" : "••••" },
        }),
      },
    ]);
    fromKey = restCallers({ apiKeys: keys });
    caller = null;
    handler = restRoutes({
      tools,
      rights,
      confirmations: new Confirmations(store, log, clock, rights),
      log,
      authenticate: async (request, i) => caller ?? fromKey(request, i),
      account: (id) => store.accounts.get(id),
      info: { title: "Vault", version: "1.0.0" },
      publicUrl: "https://home.example.org",
    });
  });

  const read = async (token?: string) => {
    const r = await handler(
      new Request("https://home.example.org/rest/v1/vault/entry", {
        headers: token ? { authorization: `Bearer ${token}` } : {},
      }),
      info,
    );
    expect(r!.status).toBe(200);
    return ((await r!.json()) as { data: { password: string } }).data.password;
  };
  const fresh = (): Actor => ({ account: lea, via: "session", viaId: "s1", fresh: true });

  it("gives the plain password only to a key with the right", async () => {
    const plain = await keys.create(fresh(), { name: "Plain", level: "read" });
    const given = await keys.create(fresh(), {
      name: "Export",
      level: "read",
      extras: ["passwords"],
    });
    expect(await read(plain.token)).toBe("••••");
    expect(await read(given.token)).toBe("demo-secret");
  });

  it("gives it to the person in the browser, never to an AI connection", async () => {
    caller = { account: lea, actor: fresh(), through: null };
    expect(await read()).toBe("demo-secret");
    caller = {
      account: lea,
      actor: { account: lea, via: "connection", viaId: "g1" },
      through: { scopes: ["mcp:read"], connection: "g1" },
    };
    expect(await read()).toBe("••••");
    expect(hasExtra({ scopes: [], extras: ["passwords"] }, "passwords")).toBe(true);
    expect(hasExtra({ scopes: [] }, "passwords")).toBe(false);
  });
});

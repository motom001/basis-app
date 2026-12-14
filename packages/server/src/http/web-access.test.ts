import { describe, expect, it } from "vitest";
import type { Actor } from "../accounts/accounts.js";
import { Accounts } from "../accounts/accounts.js";
import { AuditLog } from "../log/audit.js";
import { memoryStore } from "../store/memory.js";
import { Gateways } from "./address.js";
import type { RequestInfo } from "./node.js";
import {
  WebAccess,
  isLocalClient,
  reachableFromOutside,
  webAccessGuard,
  webAccessRoutes,
} from "./web-access.js";

const SITE = "https://home.example";
const HOME: RequestInfo = { address: "192.168.1.20", origin: SITE, https: true };
const OUTSIDE: RequestInfo = { address: "203.0.113.9", origin: SITE, https: true };
const GATEWAY: RequestInfo = { address: "172.17.0.1", origin: SITE, https: true };

async function setup() {
  const clock = () => Date.UTC(2026, 11, 14, 9);
  const store = memoryStore({ clock });
  const log = new AuditLog(store, clock);
  const accounts = new Accounts(store, log, clock);
  const system: Actor = { account: null, via: "system", viaId: null };
  const ada = await accounts.create(system, {
    email: "ada@example.org",
    name: "Ada Demo",
    role: "admin",
  });
  const bo = await accounts.create(system, { email: "bo@example.org", name: "Bo Demo" });
  const gateways = new Gateways(() => ["172.17.0.1"]);
  const access = new WebAccess(store.settings, log, gateways);
  const as = (account: typeof ada, fresh = true): Actor => ({
    account,
    via: "session",
    viaId: "s1",
    fresh,
  });
  return { store, access, ada, bo, as, gateways };
}

describe("web interface from the local network only (#301)", () => {
  it("knows the local network, but never a gateway of the server's own networks", () => {
    const gateways = new Gateways(() => ["172.17.0.1"]);
    expect(isLocalClient("192.168.1.20", gateways)).toBe(true);
    expect(isLocalClient("::ffff:10.0.0.5", gateways)).toBe(true);
    expect(isLocalClient("127.0.0.1", gateways)).toBe(true);
    expect(isLocalClient("fd00::1", gateways)).toBe(true);
    expect(isLocalClient("fe80::1%eth0", gateways)).toBe(true);
    expect(isLocalClient(`10.0.0.1${"%".repeat(50_000)}`, gateways)).toBe(true);
    expect(isLocalClient("172.17.0.1", gateways)).toBe(false);
    expect(isLocalClient("203.0.113.9", gateways)).toBe(false);
    expect(isLocalClient("", gateways)).toBe(false);
  });

  it("keeps MCP and what OAuth needs reachable from outside", () => {
    for (const p of [
      "/mcp",
      "/.well-known/oauth-protected-resource/mcp",
      "/.well-known/oauth-authorization-server",
      "/oauth/register",
      "/oauth/token",
      "/oauth/revoke",
    ])
      expect(reachableFromOutside(p)).toBe(true);
    for (const p of ["/", "/workbench", "/signin", "/oauth/authorize", "/oauth/consent", "/mcpx"])
      expect(reachableFromOutside(p)).toBe(false);
  });

  it("lets everyone in by default, and only the local network once switched", async () => {
    const { access, ada, as } = await setup();
    const guard = webAccessGuard(access);
    const page = new Request(`${SITE}/workbench`, { headers: { "accept-language": "de" } });
    expect(await guard(page, OUTSIDE)).toBeNull();
    await access.set(as(ada), "local", HOME);
    const refused = (await guard(page, OUTSIDE))!;
    expect(refused.status).toBe(403);
    expect(await refused.text()).toContain("Nur im lokalen Netz");
    expect((await guard(page, GATEWAY))!.status).toBe(403);
    expect(await guard(page, HOME)).toBeNull();
    expect(await guard(new Request(`${SITE}/mcp`, { method: "POST" }), OUTSIDE)).toBeNull();
    expect(await guard(new Request(`${SITE}/oauth/token`, { method: "POST" }), OUTSIDE)).toBeNull();
    const api = (await guard(
      new Request(`${SITE}/api/account`, { headers: { accept: "application/json" } }),
      OUTSIDE,
    ))!;
    expect(((await api.json()) as { code: string }).code).toBe("local-only");
  });

  it("switches only for admins with a fresh sign-in, never locks out from outside, and logs it", async () => {
    const { store, access, ada, bo, as } = await setup();
    await expect(access.set(as(bo), "local", HOME)).rejects.toMatchObject({ code: "forbidden" });
    await expect(access.set(as(ada, false), "local", HOME)).rejects.toMatchObject({
      code: "not-fresh",
    });
    await expect(access.set(as(ada), "local", OUTSIDE)).rejects.toMatchObject({ code: "self" });
    expect(await access.mode()).toBe("everywhere");
    await access.set(as(ada), "local", HOME);
    // Back to "everywhere" works from anywhere.
    await access.set(as(ada), "everywhere", OUTSIDE);
    const entries = await store.log.query({ action: "http.web-access" });
    expect(entries.map((e) => e.details)).toEqual(
      expect.arrayContaining([
        { before: "everywhere", after: "local" },
        { before: "local", after: "everywhere" },
      ]),
    );
    // A new instance reads the stored mode.
    await access.set(as(ada), "local", HOME);
    const again = new WebAccess(store.settings, new AuditLog(store, () => 0));
    expect(await again.mode()).toBe("local");
  });

  it("serves the setting to admins as JSON", async () => {
    const { access, ada, bo, as } = await setup();
    let who: Actor | null = as(ada);
    const routes = webAccessRoutes({ access, authenticate: async () => who });
    const put = (mode: string, info: RequestInfo) =>
      routes(
        new Request(`${SITE}/api/web-access`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ mode }),
        }),
        info,
      );
    expect(await routes(new Request(`${SITE}/api/other`), HOME)).toBeNull();
    expect(await (await routes(new Request(`${SITE}/api/web-access`), OUTSIDE))!.json()).toEqual({
      mode: "everywhere",
      local: false,
    });
    expect((await put("local", OUTSIDE))!.status).toBe(409);
    expect(await (await put("local", HOME))!.json()).toEqual({ mode: "local", local: true });
    expect((await put("nowhere", HOME))!.status).toBe(400);
    who = as(bo);
    expect((await routes(new Request(`${SITE}/api/web-access`), HOME))!.status).toBe(403);
    who = null;
    expect((await routes(new Request(`${SITE}/api/web-access`), HOME))!.status).toBe(401);
  });
});

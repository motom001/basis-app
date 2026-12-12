import type { DiscoveryDeps } from "./discovery.js";
import { MailService } from "./mail.js";
import { memorySettings, type Actor, type MailTransport, type TransportConfig } from "./ports.js";
import { mailRoutes } from "./routes.js";

const ADMIN: Actor = { id: "a1", email: "sam@example.org", role: "admin", locale: "de" };
const PERSON: Actor = { id: "p1", email: "lee@example.org", role: "person" };

function setup() {
  const sent: TransportConfig[] = [];
  const transport: MailTransport = {
    verify: async (c) => void sent.push(c),
    send: async (c) => void sent.push(c),
  };
  const discovery: DiscoveryDeps = {
    srv: async (n) =>
      n === "_submissions._tcp.example.org"
        ? [{ name: "smtp.example.org", port: 465, priority: 0, weight: 0 }]
        : [],
    mx: async () => [],
    fetch: async () => ({ ok: false, status: 404, text: async () => "" }),
  };
  const service = new MailService({
    settings: memorySettings(),
    transport,
    appName: "DomusVox",
    secrets: { seal: (p) => `sealed:${p}`, unseal: (s) => s.slice(7) },
    discovery,
  });
  let who: Actor | null = ADMIN;
  const handle = mailRoutes({ service, authenticate: async () => who });
  const call = (
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) =>
    handle(
      new Request(`http://localhost${path}`, {
        method,
        headers,
        ...(body === undefined
          ? {}
          : { body: typeof body === "string" ? body : JSON.stringify(body) }),
      }),
    );
  // JSON body of an answer, typed loosely for the checks.
  const read = async (r: Response | undefined) => (await r!.json()) as any;
  return { service, call, read, sent, as: (a: Actor | null) => void (who = a) };
}

describe("mail routes", () => {
  it("not mine: other paths and methods go on", async () => {
    const { call } = setup();
    expect(await call("GET", "/api/other")).toBeUndefined();
    expect(await call("DELETE", "/api/mail/settings")).toBeUndefined();
    expect(await call("GET", "/api/mailbox")).toBeUndefined();
  });

  it("admins only", async () => {
    const { call, as } = setup();
    as(null);
    expect((await call("GET", "/api/mail/settings"))?.status).toBe(401);
    as(PERSON);
    for (const [m, p] of [
      ["GET", "/api/mail/settings"],
      ["PUT", "/api/mail/settings"],
      ["POST", "/api/mail/suggest"],
      ["POST", "/api/mail/test-connection"],
      ["POST", "/api/mail/test-mail"],
    ] as const)
      expect((await call(m, p, m === "GET" ? undefined : {}))?.status, p).toBe(403);
  });

  it("get and put settings: never the password, answers in the asker's language", async () => {
    const { call, read } = setup();
    const r = await call("PUT", "/api/mail/settings", {
      publicUrl: "https://app.example.org",
      mail: {
        enabled: true,
        host: "smtp.example.org",
        user: "sam@example.org",
        password: "pw-123456",
      },
    });
    expect(r?.status).toBe(200);
    const body = await r!.text();
    expect(body).not.toContain("pw-123456");
    expect(body).not.toContain("sealed:");
    const v = JSON.parse(body);
    expect(v).toMatchObject({
      publicUrl: "https://app.example.org",
      isLocalhost: false,
      message: "Gespeichert – gilt ab sofort.",
      mail: { enabled: true, passwordSet: true },
    });
    const bad = await call("PUT", "/api/mail/settings", { publicUrl: "ftp://x.example.org" });
    expect(bad?.status).toBe(422);
    expect((await read(bad)).error).toMatch(/http:\/\/ oder https:\/\//);
    const en = await call("PUT", "/api/mail/settings", { mail: { port: 0 } }, {});
    expect((await read(en)).error).toMatch(/Port/);
    expect((await call("PUT", "/api/mail/settings", "{nope"))?.status).toBe(400);
  });

  it("suggest: source, what left the device, provider notes", async () => {
    const { call, read } = setup();
    const list = await read(await call("POST", "/api/mail/suggest", { email: "sam@gmx.de" }));
    expect(list.found).toMatchObject({ host: "mail.gmx.net", source: "list" });
    expect(list.leftDevice).toBe("Ohne Netzaufruf: aus der eingebauten Liste.");
    expect(list.provider.hints[0].text).toMatch(/^Bei GMX/);
    expect(list.provider.hints[0].linkText).toBe("Hilfe von GMX");
    const dns = await read(
      await call("POST", "/api/mail/suggest", {
        email: "sam@example.org",
      }),
    );
    expect(dns.found).toMatchObject({ host: "smtp.example.org", port: 465, source: "dns" });
    expect(dns.leftDevice).toMatch(/DNS \(example\.org\)/);
    const none = await read(
      await call("POST", "/api/mail/suggest", {
        email: "sam@example.com",
      }),
    );
    expect(none.found).toBeNull();
    expect(none.notFound.thunderbird).toMatch(/example\.com/);
    expect((await call("POST", "/api/mail/suggest", { email: "x" }))?.status).toBe(422);
  });

  it("test connection and test mail", async () => {
    const { call, read, sent } = setup();
    const form = {
      host: "smtp.example.org",
      port: 465,
      security: "ssl",
      user: "sam@example.org",
      password: "pw",
    };
    const c = await read(await call("POST", "/api/mail/test-connection", form));
    expect(c.ok).toBe(true);
    const m = await read(
      await call("POST", "/api/mail/test-mail", {
        mail: form,
        to: "lee@example.org",
      }),
    );
    expect(m).toMatchObject({ ok: true });
    expect(m.message).toMatch(/Testmail an lee@example.org/);
    expect(sent).toHaveLength(2);
  });
});

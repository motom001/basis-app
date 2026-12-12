// From Ablago (motom001/dms), server/test/mailversand.test.ts (error messages, sending, OAuth rules).
import { checkPublicUrl, isLocalhost } from "./address.js";
import type { DiscoveryDeps } from "./discovery.js";
import { MailError } from "./mail-error.js";
import {
  cleanSettings,
  explainMailError,
  letter,
  MAIL_SETTINGS_KEYS,
  MailService,
  sendToAdmins,
  type MailServiceOptions,
  type MailSettings,
} from "./mail.js";
import {
  memorySettings,
  type MailOAuth,
  type MailTransport,
  type OutgoingMail,
  type Secrets,
  type TransportConfig,
} from "./ports.js";
import { text } from "./texts.js";

const status = (s: number) => (e: unknown) => e instanceof MailError && e.status === s;

/** Seals by reversing and marking; a "lost key" throws. */
function fakeSecrets(): Secrets & { lost: boolean } {
  const s = {
    lost: false,
    seal: (plain: string) => `sealed:${[...plain].reverse().join("")}`,
    unseal: (sealed: string) => {
      if (s.lost || !sealed.startsWith("sealed:")) throw new Error("cannot unseal");
      return [...sealed.slice(7)].reverse().join("");
    },
  };
  return s;
}

/** Fake SMTP client: remembers what it was asked; `fail` makes it throw. */
function fakeTransport() {
  const calls: Array<{ kind: "verify" | "send"; config: TransportConfig; message?: OutgoingMail }> =
    [];
  let fail: unknown = null;
  const transport: MailTransport = {
    async verify(config) {
      calls.push({ kind: "verify", config });
      if (fail) throw fail;
    },
    async send(config, message) {
      calls.push({ kind: "send", config, message });
      if (fail) throw fail;
    },
  };
  return {
    transport,
    calls,
    failWith: (e: unknown) => {
      fail = e;
    },
  };
}

const offline: DiscoveryDeps = {
  srv: async () => [],
  mx: async () => [],
  fetch: async () => ({ ok: false, status: 404, text: async () => "" }),
};

async function setup(extra: Partial<MailServiceOptions> = {}) {
  const settings = memorySettings();
  const secrets = fakeSecrets();
  const t = fakeTransport();
  const events: Array<{ action: string; details?: Record<string, unknown> }> = [];
  const service = new MailService({
    settings,
    transport: t.transport,
    appName: "DomusVox",
    installationName: () => "Demo House",
    secrets,
    discovery: offline,
    log: { record: (e) => void events.push(e) },
    ...extra,
  });
  await service.load();
  return { service, settings, secrets, events, ...t };
}

const FORM = {
  enabled: true,
  host: "smtp.example.org",
  port: 587,
  security: "starttls",
  user: "sam@example.org",
  password: "app-password-1",
};

describe("public address", () => {
  it("normalises, refuses query, anchor and other schemes", () => {
    expect(checkPublicUrl("nas.home.arpa:8080")).toBe("http://nas.home.arpa:8080");
    expect(checkPublicUrl(" https://app.example.org/home/ ")).toBe("https://app.example.org/home");
    expect(checkPublicUrl("")).toBe("");
    expect(() => checkPublicUrl("https://app.example.org/?a=1")).toThrow(MailError);
    expect(() => checkPublicUrl("https://app.example.org/#x")).toThrow(MailError);
    expect(() => checkPublicUrl("ftp://app.example.org")).toThrow(/http:\/\/ or https:\/\//);
    expect(() => checkPublicUrl("https://user:pw@app.example.org")).toThrow(MailError);
    expect(() => checkPublicUrl("http://exa mple")).toThrow(MailError);
  });

  it("knows localhost", () => {
    expect(isLocalhost("http://localhost:3000")).toBe(true);
    expect(isLocalhost("http://127.0.0.1:8080")).toBe(true);
    expect(isLocalhost("http://[::1]:8080")).toBe(true);
    expect(isLocalhost("http://app.localhost")).toBe(true);
    expect(isLocalhost("https://app.example.org")).toBe(false);
  });

  it("publicUrl: maintained, otherwise the default; the notice says so", async () => {
    const { service, settings, events } = await setup();
    expect(service.configuredPublicUrl()).toBeNull();
    expect(service.publicUrl()).toBe("http://localhost:3000");
    expect(service.isLocalhost()).toBe(true);
    const v = await service.view("de");
    expect(v.isLocalhost).toBe(true);
    expect(v.addressNotice).toMatch(/noch localhost/);
    await service.savePublicUrl("https://app.example.org/", "admin-1");
    expect(service.publicUrl()).toBe("https://app.example.org");
    expect(service.isHttps()).toBe(true);
    expect(await settings.get(MAIL_SETTINGS_KEYS.publicUrl)).toBe("https://app.example.org");
    expect((await service.view("en")).addressNotice).toBeNull();
    expect(events.at(-1)).toMatchObject({ action: "mail.address.changed", actor: "admin-1" });
    // A non-local default without a maintained address: no localhost notice, but "not maintained".
    const other = await setup({ defaultPublicUrl: "http://nas.home.arpa:8080" });
    const v2 = await other.service.view("en");
    expect([v2.isLocalhost, v2.addressNotice]).toEqual([
      false,
      "No address maintained yet. Links in emails use http://nas.home.arpa:8080 until then.",
    ]);
  });
});

describe("settings", () => {
  it("password stored sealed, never shown, kept when left empty, removable", async () => {
    const { service, settings, events } = await setup();
    await service.saveSettings(FORM);
    const stored = await settings.get<MailSettings>(MAIL_SETTINGS_KEYS.sending);
    expect(stored?.password).toMatch(/^sealed:/);
    expect(JSON.stringify(stored)).not.toContain("app-password-1");
    const v = await service.view("en");
    expect(v.mail.passwordSet).toBe(true);
    expect(v.mail.passwordReadable).toBe(true);
    expect(JSON.stringify(v)).not.toContain("app-password-1");
    expect(JSON.stringify(v)).not.toContain("sealed:");
    expect(JSON.stringify(events)).not.toContain("app-password-1");
    expect(JSON.stringify(events)).not.toContain("sealed:");
    expect(events.at(-1)?.details).toMatchObject({ passwordChanged: true });
    await service.saveSettings({ ...FORM, password: "" });
    expect((await settings.get<MailSettings>(MAIL_SETTINGS_KEYS.sending))?.password).toBe(
      stored?.password,
    );
    await service.saveSettings({ ...FORM, password: "", removePassword: true });
    expect((await service.view("en")).mail.passwordSet).toBe(false);
  });

  it("without the secrets port no password can be saved", async () => {
    const plain = new MailService({
      settings: memorySettings(),
      transport: fakeTransport().transport,
      appName: "DomusVox",
      discovery: offline,
    });
    await expect(plain.saveSettings(FORM)).rejects.toSatisfy(status(409));
    await plain.saveSettings({ ...FORM, password: "" });
    expect((await plain.view("en")).passwordsPossible).toBe(false);
  });

  it("a password sealed with a lost key is reported as unreadable", async () => {
    const { service, secrets } = await setup();
    await service.saveSettings(FORM);
    secrets.lost = true;
    expect((await service.view("en")).mail.passwordReadable).toBe(false);
  });

  it("checks port, host, sender, enabling without server", () => {
    const seal = (p: string) => p;
    const empty = cleanSettings({}, {} as MailSettings, seal);
    expect(empty).toMatchObject({
      enabled: false,
      port: 587,
      security: "starttls",
      signIn: "password",
    });
    expect(cleanSettings({ security: "ssl" }, empty, seal).port).toBe(465);
    const fails = (x: Record<string, unknown>) => {
      try {
        cleanSettings(x, empty, seal);
        return "";
      } catch (e) {
        return (e as MailError).messageIn("de");
      }
    };
    expect(fails({ port: 0 })).toMatch(/Port/);
    expect(fails({ host: "smtp example" })).toMatch(/Rechnername/);
    expect(fails({ host: "smtp.example.org", sender: "DomusVox <keine>" })).toMatch(/Absender/);
    expect(fails({ enabled: true })).toMatch(/Server/);
    expect(fails({ host: "[::1]", sender: "DomusVox <sam@example.org>" })).toBe("");
  });

  it("OAuth: token only to the provider's server, only encrypted, user is the address", () => {
    const seal = (p: string) => p;
    const M365 = {
      enabled: true,
      signIn: "oauth",
      oauthProvider: "microsoft",
      host: "smtp.office365.com",
      port: 587,
      security: "starttls",
      user: "sam@example.org",
    };
    const prev = cleanSettings({}, {} as MailSettings, seal);
    const s = cleanSettings({ ...M365, password: "stays-not", allowSelfSigned: true }, prev, seal);
    expect([s.signIn, s.oauthProvider, s.password, s.allowSelfSigned]).toEqual([
      "oauth",
      "microsoft",
      "",
      false,
    ]);
    for (const bad of [
      { host: "smtp.example.org" },
      { oauthProvider: "google" },
      { security: "none" },
      { user: "sam" },
      { oauthProvider: "other" },
    ])
      expect(() => cleanSettings({ ...M365, ...bad }, prev, seal)).toThrow(MailError);
  });
});

describe("sending", () => {
  it("sender ‹App› – ‹installation› <user>, password unsealed only for the transport", async () => {
    const { service, calls, events } = await setup();
    expect(service.mailer()).toBeNull();
    await service.saveSettings(FORM);
    await service.mailer()!.send({ to: "lee@example.org", subject: "Hello", text: "Text" });
    const c = calls.at(-1)!;
    expect(c.config.password).toBe("app-password-1");
    expect(c.message?.from).toBe("DomusVox – Demo House <sam@example.org>");
    expect(events.at(-1)).toMatchObject({
      action: "mail.sent",
      details: { to: "lee@example.org" },
    });
    expect(JSON.stringify(events.at(-1))).not.toContain("Hello");
    // A sender entered by hand wins.
    await service.saveSettings({ ...FORM, password: "", sender: "Hub <hub@example.org>" });
    await service.mailer()!.send({ to: "lee@example.org", subject: "x", text: "y" });
    expect(calls.at(-1)?.message?.from).toBe("Hub <hub@example.org>");
  });

  it("failure: cause in one sentence, server answer, recipient shortened in the log with logAs", async () => {
    const { service, failWith, events } = await setup();
    await service.saveSettings(FORM);
    failWith(
      Object.assign(new Error("x"), {
        code: "EENVELOPE",
        responseCode: 550,
        response: "550 5.7.1 relay denied for lee@example.org",
      }),
    );
    const err = await service
      .mailer()!
      .send({ to: "lee@example.org", subject: "x", text: "y", logAs: "l***@example.org" })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MailError);
    expect((err as MailError).messageIn("de")).toMatch(/Absender/);
    const logged = JSON.stringify(events.at(-1));
    expect(events.at(-1)?.action).toBe("mail.failed");
    expect(logged).not.toContain("lee@example.org");
    expect(logged).toContain("l***@example.org");
  });

  it("maintenance mode: nothing goes out, skipped with 503", async () => {
    let paused = true;
    const { service, calls, events } = await setup({ paused: () => paused });
    await service.saveSettings(FORM);
    await expect(
      service.mailer()!.send({ to: "lee@example.org", subject: "x", text: "y" }),
    ).rejects.toSatisfy(status(503));
    expect(calls).toEqual([]);
    expect(events.at(-1)?.action).toBe("mail.skipped");
    paused = false;
    await service.mailer()!.send({ to: "lee@example.org", subject: "x", text: "y" });
    expect(calls).toHaveLength(1);
  });

  it("OAuth: access token from the port, no password; changed account signs out", async () => {
    const signedOut: string[] = [];
    const oauth: MailOAuth = {
      accessToken: async ({ user }) => `token-for-${user}`,
      signOut: async ({ user }) => void signedOut.push(user),
    };
    const M365 = {
      enabled: true,
      signIn: "oauth",
      oauthProvider: "microsoft",
      host: "smtp.office365.com",
      port: 587,
      security: "starttls",
      user: "sam@example.org",
    };
    const { service, calls } = await setup({ oauth });
    await service.saveSettings(M365);
    await service.mailer()!.send({ to: "lee@example.org", subject: "x", text: "y" });
    expect(calls.at(-1)?.config).toMatchObject({
      password: "",
      accessToken: "token-for-sam@example.org",
    });
    expect((await service.testConnection(M365, "en")).ok).toBe(true);
    // Not with an account other than the saved one.
    await expect(
      service.testConnection({ ...M365, user: "lee@example.org" }, "en"),
    ).rejects.toSatisfy(status(409));
    await service.saveSettings({ ...M365, user: "lee@example.org" });
    expect(signedOut).toEqual(["sam@example.org"]);
    // Without the port: a clear refusal, not a server code.
    const without = await setup();
    await without.service.saveSettings(M365);
    await expect(
      without.service.mailer()!.send({ to: "lee@example.org", subject: "x", text: "y" }),
    ).rejects.toSatisfy(status(409));
  });

  it("sendToAdmins: only unlocked admins with a real address, each in their language", async () => {
    const sent: Array<{ to: string; subject: string }> = [];
    const mailer = { send: async (m: { to: string; subject: string }) => void sent.push(m) };
    const n = await sendToAdmins(
      [
        { email: "sam@example.org", role: "admin", locale: "de" },
        { email: "lee@example.org", role: "admin", locale: "en-GB" },
        { email: "kim@example.org", role: "person" },
        { email: "old@example.org", role: "admin", locked: true },
        { email: "x@deleted.invalid", role: "admin" },
      ],
      mailer,
      (locale) => ({ subject: text(locale, "test.subject", { app: "DomusVox" }), text: "" }),
    );
    expect(n).toBe(2);
    expect(sent.map((m) => m.subject)).toEqual([
      "Testmail von DomusVox",
      "Test email from DomusVox",
    ]);
    expect(await sendToAdmins([], null, () => ({ subject: "", text: "" }))).toBe(0);
  });

  it("letter: greeting, paragraphs, blank line at the end", () => {
    expect(letter("de", "Sam", "Erster.", "Zweiter.")).toBe("Hallo Sam,\n\nErster.\n\nZweiter.\n");
    expect(letter("en", "", "One.")).toBe("Hello,\n\nOne.\n");
  });
});

describe("understandable error messages when testing", () => {
  const f = (x: Record<string, unknown>) =>
    text("de", explainMailError(Object.assign(new Error(String(x.message ?? "")), x)).key);
  const tech = (x: Record<string, unknown>) =>
    explainMailError(Object.assign(new Error(String(x.message ?? "")), x)).technical;

  it("cause instead of server code, server answer to read up", () => {
    expect(
      f({ code: "EAUTH", responseCode: 535, response: "535 Authentication credentials invalid" }),
    ).toMatch(/^Passwort falsch oder App-Passwort nötig/);
    expect(
      tech({
        code: "EAUTH",
        responseCode: 535,
        response: "535 Authentication credentials invalid",
      }),
    ).toBe("535 Authentication credentials invalid");
    expect(
      f({
        code: "EAUTH",
        responseCode: 534,
        response: "534-5.7.9 Application-specific password required.",
      }),
    ).toMatch(/App-Passwort/);
    expect(
      f({
        code: "EAUTH",
        responseCode: 535,
        response:
          "535 5.7.139 Authentication unsuccessful, SmtpClientAuthentication is disabled for the Tenant.",
      }),
    ).toMatch(/Microsoft .*OAuth/);
    expect(
      text(
        "de",
        explainMailError(
          Object.assign(new Error("x"), { code: "EAUTH", responseCode: 535 }),
          "oauth",
        ).key,
      ),
    ).toMatch(/OAuth abgelehnt.*SMTP\.Send/);
    expect(
      f({
        code: "EENVELOPE",
        responseCode: 553,
        response: "553 5.7.1 Sender address rejected: not owned by user",
      }),
    ).toMatch(/Absender/);
    expect(
      f({
        code: "ESOCKET",
        message: "C0:error:0A00010B:SSL routines:ssl3_get_record:wrong version number",
      }),
    ).toMatch(/465 gehört zu SSL\/TLS/);
    expect(f({ code: "ESOCKET", message: "self-signed certificate" })).toMatch(/Zertifikat/);
    expect(f({ code: "EDNS", message: "getaddrinfo ENOTFOUND smtp.example.org" })).toMatch(
      /gibt es nicht/,
    );
    expect(f({ code: "ETIMEDOUT", message: "Connection timeout" })).toMatch(/antwortet nicht/);
    expect(f({ code: "ESOCKET", message: "connect ECONNREFUSED 127.0.0.1:25" })).toMatch(
      /Keine Verbindung/,
    );
    expect(f({ message: "something unexpected" })).toMatch(/Antwort steht darunter/);
    // No line breaks, limited length.
    expect(tech({ response: `a\r\nb${"x".repeat(900)}` })).not.toContain("\n");
    expect(tech({ response: "x".repeat(900) }).length).toBeLessThanOrEqual(500);
  });

  it("test connection: cause and answer apart, nothing sent, form values unsaved", async () => {
    const { service, calls, failWith, settings } = await setup();
    failWith(
      Object.assign(new Error("Invalid login"), {
        code: "EAUTH",
        responseCode: 535,
        response: "535 Authentication failed",
      }),
    );
    const p = await service.testConnection(
      {
        host: "mail.gmx.net",
        port: 587,
        security: "starttls",
        user: "sam@gmx.de",
        password: "wrong",
      },
      "de",
    );
    expect(p.ok).toBe(false);
    expect(p.message).toMatch(/^Passwort falsch oder App-Passwort nötig/);
    expect(p.technical).toBe("535 Authentication failed");
    expect(calls.map((c) => c.kind)).toEqual(["verify"]);
    expect(calls[0]?.config.password).toBe("wrong");
    expect(await settings.get(MAIL_SETTINGS_KEYS.sending)).toBeNull();
  });

  it("test connection with the saved password when the field is empty; test mail in the asker's language", async () => {
    const { service, calls } = await setup();
    await service.saveSettings(FORM);
    const ok = await service.testConnection({ ...FORM, password: "" }, "en");
    expect(ok).toMatchObject({ ok: true });
    expect(ok.message).toMatch(/signed in as sam@example.org/);
    expect(calls.at(-1)?.config.password).toBe("app-password-1");
    const m = await service.sendTestMail({ ...FORM, password: "" }, "lee@example.org", "de");
    expect(m.ok).toBe(true);
    expect(calls.at(-1)?.message).toMatchObject({
      to: "lee@example.org",
      subject: "Testmail von DomusVox",
      from: "DomusVox – Demo House <sam@example.org>",
    });
    expect(calls.at(-1)?.message?.text).toMatch(/über smtp\.example\.org funktioniert/);
    await expect(service.sendTestMail(FORM, "no-address", "en")).rejects.toSatisfy(status(422));
    await expect(service.testConnection({ ...FORM, host: "" }, "en")).rejects.toSatisfy(
      status(422),
    );
  });

  it("an echoed password never reaches the answer", async () => {
    const { service, failWith } = await setup();
    failWith(Object.assign(new Error("x"), { response: "500 bad pass app-password-1" }));
    const p = await service.testConnection(FORM, "en");
    expect(p.technical).toBe("500 bad pass ***");
  });
});

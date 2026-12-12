// From Ablago (motom001/dms), server/test/mailversand.test.ts (finding the server).
import { discoverMailServer, fromAutoconfig, type DiscoveryDeps } from "./discovery.js";
import { MailError } from "./mail-error.js";
import {
  MAIL_PROVIDERS,
  providerForAddress,
  providerForMx,
  senderSuggestion,
} from "./providers.js";

/** Simulated network: remembers every query; what is not given does not exist. */
function network(
  o: {
    srv?: Record<string, Array<{ name: string; port: number }>>;
    mx?: Record<string, string[]>;
    files?: Record<string, string>;
    hangs?: boolean;
  } = {},
) {
  const asked: string[] = [];
  const never = new Promise<never>(() => {});
  const d: DiscoveryDeps = {
    timeoutMs: 200,
    srv: async (n) => {
      asked.push(`srv ${n}`);
      if (o.hangs) return never;
      const l = o.srv?.[n];
      if (!l) throw Object.assign(new Error("ENOTFOUND"), { code: "ENOTFOUND" });
      return l.map((x) => ({ ...x, priority: 0, weight: 0 }));
    },
    mx: async (n) => {
      asked.push(`mx ${n}`);
      if (o.hangs) return never;
      const l = o.mx?.[n];
      if (!l) throw new Error("ENODATA");
      return l.map((exchange, priority) => ({ exchange, priority }));
    },
    fetch: async (url, init) => {
      asked.push(`https ${url} ${init.redirect}`);
      if (o.hangs)
        return new Promise((_, reject) =>
          init.signal.addEventListener("abort", () => reject(new Error("aborted"))),
        );
      const t = o.files?.[url];
      return {
        ok: t !== undefined,
        status: t !== undefined ? 200 : 404,
        text: async () => t ?? "",
      };
    },
  };
  return { d, asked };
}

const XML = (
  host: string,
  port: number,
  type: string,
  user = "%EMAILADDRESS%",
) => `<?xml version="1.0"?><clientConfig version="1.1"><emailProvider id="example.org">
  <incomingServer type="imap"><hostname>imap.example.org</hostname><port>993</port><socketType>SSL</socketType></incomingServer>
  <outgoingServer type="smtp"><hostname>${host}</hostname><port>${port}</port><socketType>${type}</socketType><username>${user}</username><authentication>password-cleartext</authentication></outgoingServer>
</emailProvider></clientConfig>`;

describe("finding the server from the address", () => {
  it("built-in list: GMX, WEB.DE, T-Online, Gmail, Outlook, iCloud, Posteo, mailbox.org, without any network call", async () => {
    const { d, asked } = network();
    for (const [address, host, port, security] of [
      ["sam@gmx.de", "mail.gmx.net", 587, "starttls"],
      ["sam@web.de", "smtp.web.de", 587, "starttls"],
      ["sam@t-online.de", "securesmtp.t-online.de", 465, "ssl"],
      ["sam@gmail.com", "smtp.gmail.com", 465, "ssl"],
      ["sam@outlook.de", "smtp-mail.outlook.com", 587, "starttls"],
      ["sam@icloud.com", "smtp.mail.me.com", 587, "starttls"],
      ["sam@posteo.de", "posteo.de", 587, "starttls"],
      ["sam@mailbox.org", "smtp.mailbox.org", 465, "ssl"],
      ["Sam@GMX.NET", "mail.gmx.net", 587, "starttls"],
    ] as const) {
      const r = await discoverMailServer(address, {}, d);
      expect([r.found?.host, r.found?.port, r.found?.security, r.found?.source], address).toEqual([
        host,
        port,
        security,
        "list",
      ]);
      expect(r.asked).toEqual([]);
    }
    expect(asked).toEqual([]);
    // The "Thunderbird" button asks nobody for known providers either.
    expect((await discoverMailServer("sam@gmx.de", { thunderbird: true }, d)).found?.source).toBe(
      "list",
    );
    expect(asked).toEqual([]);
  });

  it("list: notes with link, OAuth at Microsoft and Google, no duplicate domains", () => {
    expect(providerForAddress("sam@gmx.de")?.hints[0]?.text).toBe("hint.enable");
    expect(providerForAddress("sam@gmail.com")?.hints[0]?.link).toMatch(
      /^https:\/\/support\.google\.com\//,
    );
    expect(providerForAddress("sam@icloud.com")?.hints[0]?.text).toBe("hint.appPassword");
    expect(providerForAddress("sam@hotmail.com")?.oauth).toBe("microsoft");
    expect(providerForAddress("sam@googlemail.com")?.oauth).toBe("google");
    expect(providerForAddress("sam@example.org")).toBeNull();
    const all = MAIL_PROVIDERS.flatMap((p) => p.domains);
    expect(new Set(all).size).toBe(all.length);
    for (const p of MAIL_PROVIDERS)
      for (const h of p.hints) if (h.link) expect(h.link).toMatch(/^https:\/\//);
    expect(providerForMx("mx00.ionos.de.")?.id).toBe("ionos");
    expect(providerForMx("example-org.mail.protection.outlook.com")?.id).toBe("microsoft365");
    expect(providerForMx("evil-ionos.de")).toBeNull();
  });

  it("sender suggestion: ‹App› – ‹installation› <address>", () => {
    expect(senderSuggestion("sam@example.org", "DomusVox", "Demo House")).toBe(
      "DomusVox – Demo House <sam@example.org>",
    );
    expect(senderSuggestion(" sam@example.org ", "DomusVox", "")).toBe(
      "DomusVox <sam@example.org>",
    );
    expect(senderSuggestion("sam@example.org", "DomusVox", 'A <b> "c"')).toBe(
      "DomusVox – A b c <sam@example.org>",
    );
  });

  it("own domain: SRV record (RFC 8314 before RFC 6186), only the domain goes out", async () => {
    const { d, asked } = network({
      srv: {
        "_submission._tcp.example.org": [{ name: "smtp.example.org", port: 587 }],
        "_submissions._tcp.example.org": [{ name: "smtps.example.org.", port: 465 }],
      },
    });
    const r = await discoverMailServer("sam.secret@example.org", {}, d);
    expect(r.found).toEqual({
      host: "smtps.example.org",
      port: 465,
      security: "ssl",
      source: "dns",
      provider: null,
      user: "address",
    });
    expect(r.asked).toEqual(["DNS (example.org)"]);
    expect(asked.every((a) => !a.includes("sam"))).toBe(true);
    // "." means no service (RFC 6186).
    const n2 = network({ srv: { "_submission._tcp.example.org": [{ name: ".", port: 0 }] } });
    expect((await discoverMailServer("sam@example.org", {}, n2.d)).found).toBeNull();
  });

  it("own domain at IONOS, Strato, Microsoft 365: recognised by the MX record", async () => {
    const { d } = network({
      mx: {
        "example.org": ["mx01.ionos.de", "mx00.ionos.de"],
        "example.com": ["smtpin.rzone.de"],
        "example.net": ["example-net.mail.protection.outlook.com"],
      },
    });
    expect((await discoverMailServer("sam@example.org", {}, d)).found).toEqual({
      host: "smtp.ionos.de",
      port: 587,
      security: "starttls",
      source: "mx",
      provider: "ionos",
      user: "address",
    });
    expect((await discoverMailServer("sam@example.com", {}, d)).found?.host).toBe("smtp.strato.de");
    const m365 = (await discoverMailServer("sam@example.net", {}, d)).found;
    expect([m365?.host, m365?.provider]).toEqual(["smtp.office365.com", "microsoft365"]);
  });

  it("autoconfig of the own provider: without the address, without redirects", async () => {
    const { d, asked } = network({
      files: {
        "https://example.org/.well-known/autoconfig/mail/config-v1.1.xml": XML(
          "smtp.example.org",
          587,
          "STARTTLS",
          "%EMAILLOCALPART%",
        ),
      },
    });
    const r = await discoverMailServer("sam@example.org", {}, d);
    expect(r.found).toEqual({
      host: "smtp.example.org",
      port: 587,
      security: "starttls",
      source: "autoconfig",
      provider: null,
      user: "localPart",
    });
    expect(r.asked).toEqual(["DNS (example.org)", "autoconfig.example.org", "example.org"]);
    expect(asked.filter((a) => a.startsWith("https"))).toEqual([
      "https https://autoconfig.example.org/mail/config-v1.1.xml error",
      "https https://example.org/.well-known/autoconfig/mail/config-v1.1.xml error",
    ]);
    expect(asked.some((a) => a.includes("thunderbird"))).toBe(false);
  });

  it("autoconfig: SSL/TLS preferred, unencrypted and invalid names not", () => {
    const two = XML("smtp.example.org", 587, "STARTTLS").replace(
      "</emailProvider>",
      `<outgoingServer type="smtp"><hostname>smtp.example.org</hostname><port>465</port><socketType>SSL</socketType></outgoingServer></emailProvider>`,
    );
    expect(fromAutoconfig(two)).toEqual({
      host: "smtp.example.org",
      port: 465,
      security: "ssl",
      user: "address",
    });
    expect(fromAutoconfig(XML("smtp.example.org", 25, "plain"))).toBeNull();
    expect(fromAutoconfig(XML("smtp example;org", 465, "SSL"))).toBeNull();
    expect(fromAutoconfig("no xml")).toBeNull();
  });

  it("autoconfig: a file larger than the limit is ignored", async () => {
    const big = XML("smtp.example.org", 465, "SSL") + " ".repeat(70 * 1024);
    const { d } = network({
      files: { "https://autoconfig.example.org/mail/config-v1.1.xml": big },
    });
    expect((await discoverMailServer("sam@example.org", {}, d)).found).toBeNull();
  });

  it("Thunderbird database only on button press, then only it", async () => {
    const { d, asked } = network({
      files: {
        "https://autoconfig.thunderbird.net/v1.1/example.org": XML("mail.example.org", 465, "SSL"),
      },
    });
    const without = await discoverMailServer("sam@example.org", {}, d);
    expect(without.found).toBeNull();
    expect(asked.some((a) => a.includes("thunderbird"))).toBe(false);
    asked.length = 0;
    const withIt = await discoverMailServer("sam@example.org", { thunderbird: true }, d);
    expect([withIt.found?.host, withIt.found?.source]).toEqual(["mail.example.org", "thunderbird"]);
    expect(withIt.asked).toEqual(["autoconfig.thunderbird.net"]);
    expect(asked).toEqual(["https https://autoconfig.thunderbird.net/v1.1/example.org follow"]);
  });

  it("time limit: when DNS or the server hangs, the answer still comes", async () => {
    const { d } = network({ hangs: true });
    const start = Date.now();
    const r = await discoverMailServer("sam@example.org", {}, d);
    expect(r.found).toBeNull();
    expect(Date.now() - start).toBeLessThan(2000);
  });

  it("invalid address: 422", async () => {
    await expect(discoverMailServer("no-address", {}, network().d)).rejects.toSatisfy(
      (e) => e instanceof MailError && e.status === 422,
    );
  });
});

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Accounts, type Actor } from "../accounts/accounts.js";
import { AuditLog } from "../log/audit.js";
import type { Mailer, MailMessage } from "../mail/mail.js";
import { memoryStore } from "../store/memory.js";
import { sqliteStore } from "../store/sqlite.js";
import type { Account, Store } from "../store/types.js";
import { Encryption } from "./encryption.js";
import { memorySettings } from "./ports.js";
import { encryptionRoutes } from "./routes.js";
import { sheetBlocks, sheetPdf } from "./sheet.js";
import {
  TRUSTED_MAILS_PER_DAY,
  TrustedPeople,
  TrustedPeopleError,
  checkTrustedPerson,
  shortAddress,
} from "./trusted-people.js";

const system: Actor = { account: null, via: "system", viaId: null };

const stores: [string, (clock: () => number) => { store: Store; done: () => void }][] = [
  ["memory", (clock) => ({ store: memoryStore({ clock }), done: () => {} })],
  [
    "sqlite",
    (clock) => {
      const dir = mkdtempSync(join(tmpdir(), "basis-trusted-"));
      return {
        store: sqliteStore({ path: join(dir, "t.db"), clock }),
        done: () => rmSync(dir, { recursive: true, force: true }),
      };
    },
  ],
];

describe("input of a trusted person", () => {
  it("cleans the input and refuses what is link-like or too long", () => {
    expect(
      checkTrustedPerson({ name: "  Lena\nDemo ", email: " Lena@Example.org ", note: "Sister" }),
    ).toEqual({
      value: { name: "Lena Demo", email: "lena@example.org", note: "Sister" },
      problems: [],
    });
    for (const name of ["https://x.example", "www.example.org", "lena@example.org", "a:/\u200b/b"])
      expect(checkTrustedPerson({ name, email: "a@example.org" }).problems).toContain(
        "trustedNameLink",
      );
    expect(checkTrustedPerson({ name: "", email: "x" }).problems).toEqual([
      "trustedNameEmpty",
      "trustedEmail",
    ]);
    expect(
      checkTrustedPerson({ name: "x".repeat(61), email: "a@example.org", note: "n".repeat(121) })
        .problems,
    ).toEqual(["trustedNameLong", "trustedNoteLong"]);
    expect(shortAddress("lena@example.org")).toBe("l***@example.org");
  });
});

describe.each(stores)("%s store: trusted people (#350)", (_name, open) => {
  let now: number;
  let store: Store;
  let done: () => void;
  let log: AuditLog;
  let sam: Account;
  let samActor: Actor;
  let sent: MailMessage[];
  let mailer: Mailer | null;
  let failWith: string | null;
  let people: TrustedPeople;

  const make = () =>
    new TrustedPeople({
      settings: store.settings,
      short: store.short,
      log,
      clock: () => now,
      app: "Demo house",
      mailer: () => mailer,
      timeZone: "Europe/Berlin",
    });

  beforeEach(async () => {
    now = Date.UTC(2026, 11, 12, 9);
    ({ store, done } = open(() => now));
    log = new AuditLog(store, () => now);
    const accounts = new Accounts(store, log, () => now);
    sam = await accounts.create(system, {
      email: "sam@example.org",
      name: "Sam Demo",
      role: "admin",
      locale: "de",
    });
    samActor = { account: sam, via: "session", viaId: "s1" };
    sent = [];
    failWith = null;
    mailer = {
      send: async (mail) => {
        if (failWith) throw new Error(failWith);
        sent.push(mail);
      },
    };
    people = make();
  });
  afterEach(() => done());

  const lena = { name: "Lena Demo", email: "lena@example.org", note: "Sister, has the spare key" };

  it("adds a person with a plain text mail: no link, no note, a shortened address in the log", async () => {
    const { person, mail } = await people.add(samActor, lena);
    expect(mail).toBe("sent");
    expect(person).toMatchObject({ ...lena, addedBy: sam.id, mail: "sent", mailAt: now });
    expect(sent).toHaveLength(1);
    const [m] = sent;
    expect(m!.to).toBe("lena@example.org");
    expect(m!.logAs).toBe("l***@example.org");
    expect(m!.subject).toBe("Sam Demo hat dich als Vertrauensperson eingetragen");
    expect(m!.text).toContain("Hallo Lena Demo,");
    expect(m!.text).toContain("Demo house");
    expect(m!.text).not.toContain("spare key");
    expect(m!.text).not.toMatch(/:\/\/|www\./u);
    expect(m!.attachments).toBeUndefined();
    const entries = await log.read(sam, { action: "trusted-person." });
    expect(entries.map((e) => e.action).sort()).toEqual([
      "trusted-person.add",
      "trusted-person.mail",
    ]);
    expect(JSON.stringify(entries)).not.toContain("lena@example.org");
    expect(JSON.stringify(entries)).toContain("l***@example.org");
  });

  it("is for admins in a session only", async () => {
    const lea = { ...sam, role: "person" };
    await expect(
      people.add({ account: lea, via: "session", viaId: "s2" }, lena),
    ).rejects.toMatchObject({ status: 403 });
    for (const via of ["connection", "api"] as const)
      await expect(people.add({ account: sam, via, viaId: "x" }, lena)).rejects.toBeInstanceOf(
        TrustedPeopleError,
      );
    await expect(people.list({ account: lea, via: "session", viaId: "s2" })).rejects.toThrow();
    // An admin signed in as someone else (#347) is no admin there.
    const signedInBy = { id: "admin-2", name: "Lea Demo" };
    await expect(
      people.add({ account: sam, via: "session", viaId: "s3", signedInBy }, lena),
    ).rejects.toMatchObject({ status: 403 });
  });

  it("refuses link-like names, also the admin's own, and keeps at most 10", async () => {
    await expect(people.add(samActor, { ...lena, name: "www.example.org" })).rejects.toMatchObject({
      key: "trustedNameLink",
    });
    await expect(
      people.add(
        { account: { ...sam, name: "Sam https://x.example" }, via: "session", viaId: "s1" },
        lena,
      ),
    ).rejects.toMatchObject({ key: "trustedOwnName" });
    for (let i = 0; i < 10; i++)
      await people.add(samActor, { ...lena, email: `p${String(i)}@example.org` });
    await expect(people.add(samActor, lena)).rejects.toMatchObject({ key: "trustedMax" });
    expect(await people.list(samActor)).toHaveLength(10);
  });

  it("mails the new address only when it changes, and the removal only after a sent mail", async () => {
    const { person } = await people.add(samActor, lena);
    sent = [];
    expect((await people.change(samActor, person.id, { ...lena, note: "Neighbour" })).mail).toBe(
      "none",
    );
    expect(sent).toEqual([]);
    const moved = await people.change(samActor, person.id, { ...lena, email: "lena2@example.org" });
    expect(moved.mail).toBe("sent");
    expect(sent.map((m) => m.to)).toEqual(["lena2@example.org"]);
    sent = [];
    expect((await people.remove(samActor, person.id)).mail).toBe("sent");
    expect(sent[0]!.subject).toBe("Du bist nicht mehr Vertrauensperson von Sam Demo");
    expect(await people.list(samActor)).toEqual([]);

    mailer = null;
    const waiting = await people.add(samActor, lena);
    expect(waiting.mail).toBe("waiting");
    expect((await people.remove(samActor, waiting.person.id)).mail).toBe("none");
  });

  it("sends waiting mails once mail is set up", async () => {
    mailer = null;
    await people.add(samActor, lena);
    expect((await people.state(samActor)).sending).toBe(false);
    expect(await people.deliver()).toBe(0);
    mailer = { send: async (m) => void sent.push(m) };
    expect(await people.deliver()).toBe(1);
    expect((await people.list(samActor))[0]).toMatchObject({ mail: "sent", mailAt: now });
    expect(await people.deliver()).toBe(0);
  });

  it("notes a failed mail with the address shortened", async () => {
    failWith = "550 mailbox lena@example.org unknown";
    const { mail } = await people.add(samActor, lena);
    expect(mail).toBe("failed");
    const [entry] = await log.read(sam, { action: "trusted-person.mail" });
    expect(entry).toMatchObject({
      result: "failed",
      details: { reason: "550 mailbox l***@example.org unknown" },
    });
  });

  it("sends at most 20 mails a day, counted across processes; removing works over the limit", async () => {
    const other = make();
    const ids: string[] = [];
    for (let i = 0; i < 10; i++)
      ids.push(
        (await people.add(samActor, { ...lena, email: `a${String(i)}@example.org` })).person.id,
      );
    for (let i = 0; i < 10; i++)
      await other.change(samActor, ids[i]!, { ...lena, email: `b${String(i)}@example.org` });
    expect(sent).toHaveLength(TRUSTED_MAILS_PER_DAY);
    await expect(
      people.change(samActor, ids[0]!, { ...lena, email: "c@example.org" }),
    ).rejects.toMatchObject({ status: 429, key: "trustedMailLimit" });
    // Refused before saving: the address stays.
    expect((await people.list(samActor))[0]!.email).toBe("b0@example.org");
    expect((await other.remove(samActor, ids[0]!)).mail).toBe("limit");
    expect(await people.list(samActor)).toHaveLength(9);
    // The next day counts anew.
    now += 24 * 60 * 60 * 1000;
    expect((await people.add(samActor, lena)).mail).toBe("sent");
  });

  it("asks to print the sheet again after a change, and puts the people on it", async () => {
    expect(await people.sheetOutdated()).toBe(false);
    const { person } = await people.add(samActor, lena);
    expect(await people.sheetOutdated()).toBe(true);
    await people.sheetPrinted();
    expect((await people.state(samActor)).sheetOutdated).toBe(false);
    await people.change(samActor, person.id, { ...lena, note: "Neighbour" });
    expect(await people.sheetOutdated()).toBe(true);
    expect(await people.forSheet()).toEqual([
      { name: "Lena Demo", email: "lena@example.org", note: "Neighbour" },
    ]);
  });
});

describe("trusted people on the emergency sheet", () => {
  const data = {
    locale: "en" as const,
    app: "Demo",
    version: "1.0",
    by: "Sam",
    at: Date.UTC(2026, 11, 12, 9),
    timeZone: "Europe/Berlin",
    keyText: "A".repeat(43),
    fingerprint: "ABCD-EF01-2345-6789",
    address: "https://demo.example.org",
    emergencyPath: "/emergency",
    code: "2".repeat(28),
  };

  it("lists them under “Whom to ask?”, all ten with long notes still on the one page", () => {
    const trusted = Array.from({ length: 10 }, (_, i) => ({
      name: `Person ${String(i + 1)} Demo`,
      email: `person${String(i + 1)}@example.org`,
      note: "n".repeat(119) + String(i),
    }));
    const text = sheetBlocks({ ...data, trusted })
      .map((b) => b.text)
      .join("\n");
    expect(text).toContain("Whom to ask?");
    expect(text).toContain("Person 1 Demo · person1@example.org – nnn");
    const pdf = sheetPdf({ ...data, trusted }).toString("latin1");
    expect(pdf).toContain("person10@example.org");
    expect(pdf).toMatch(/Emergency sheet \xb7 Demo \xb7 12/u);
    expect(sheetBlocks(data).some((b) => b.text === "Whom to ask?")).toBe(false);
  });
});

describe("routes of the trusted people", () => {
  let dir: string;
  let routes: ReturnType<typeof encryptionRoutes>;
  let signedIn: Actor | null;
  let sent: MailMessage[];
  let people: TrustedPeople;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "basis-trusted-routes-"));
    const now = Date.UTC(2026, 11, 12, 9);
    const clock = () => now;
    const store = memoryStore({ clock });
    const encryption = new Encryption({
      folder: join(dir, "secrets"),
      settings: memorySettings(),
      clock,
      app: "Demo",
    });
    await encryption.load();
    const log = new AuditLog(store, clock);
    sent = [];
    people = new TrustedPeople({
      settings: store.settings,
      short: store.short,
      log,
      clock,
      app: "Demo",
      mailer: () => ({ send: async (m) => void sent.push(m) }),
    });
    routes = encryptionRoutes(encryption, {
      authenticate: async () => signedIn,
      app: "Demo",
      trustedPeople: people,
    });
    signedIn = null;
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const admin = (fresh: boolean): Actor => ({
    account: {
      id: "a1",
      email: "sam@example.org",
      name: "Sam Demo",
      role: "admin",
      locked: false,
      locale: "en",
      lastSignInAt: null,
      createdAt: 0,
      updatedAt: 0,
    },
    via: "session",
    viaId: "s1",
    fresh,
  });
  const call = (path: string, method = "GET", body?: unknown) =>
    routes(
      new Request(`http://nas.home.arpa/api/encryption${path}`, {
        method,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );

  it("reads without, changes only with a fresh sign-in, and puts the people on the sheet", async () => {
    expect((await call("/trusted-people"))!.status).toBe(401);
    signedIn = admin(false);
    expect(await (await call("/trusted-people"))!.json()).toEqual({
      people: [],
      max: 10,
      sending: true,
      sheetOutdated: false,
    });
    const stale = (await call("/trusted-people", "POST", {
      name: "Lena Demo",
      email: "lena@example.org",
    }))!;
    expect(stale.status).toBe(403);
    expect(await stale.json()).toMatchObject({ error: "freshSignIn" });
    signedIn = admin(true);
    const added = (await call("/trusted-people", "POST", {
      name: "Lena Demo",
      email: "lena@example.org",
      note: "Sister",
    }))!;
    expect(added.status).toBe(201);
    const { person, mail } = (await added.json()) as { person: { id: string }; mail: string };
    expect(mail).toBe("sent");
    const link = (await call("/trusted-people", "POST", {
      name: "https://x.example",
      email: "x@example.org",
    }))!;
    expect(link.status).toBe(400);
    expect(await link.json()).toMatchObject({
      message: "A name must not contain “://”, “www.” or “@”.",
    });
    expect(
      ((await (await call("/trusted-people"))!.json()) as { sheetOutdated: boolean }).sheetOutdated,
    ).toBe(true);
    const pdf = Buffer.from(await (await call("/sheet"))!.arrayBuffer()).toString("latin1");
    expect(pdf).toContain("Lena Demo");
    expect(pdf).toContain("Sister");
    expect(
      ((await (await call("/trusted-people"))!.json()) as { sheetOutdated: boolean }).sheetOutdated,
    ).toBe(false);
    const changed = (await call(`/trusted-people/${person.id}`, "PUT", {
      name: "Lena D.",
      email: "lena@example.org",
    }))!;
    expect(((await changed.json()) as { mail: string }).mail).toBe("none");
    expect((await call(`/trusted-people/${person.id}`, "DELETE"))!.status).toBe(200);
    expect((await call(`/trusted-people/${person.id}`, "DELETE"))!.status).toBe(404);
    expect((await call("/trusted-people", "PATCH"))!.status).toBe(405);
  });
});

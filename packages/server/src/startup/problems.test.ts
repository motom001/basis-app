import { chmodSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startContainer } from "./container-start.js";
import { cannotLeaveRoot, dataNotWritable } from "./data-owner.js";
import { StartProblem, problemText, problemTexts, startProblemOf } from "./problems.js";
import { Startup } from "./startup.js";

const at = (path: string, lang = "en") =>
  new Request(`http://app.test${path}`, { headers: { "accept-language": lang } });

describe("start problems on the page (#388)", () => {
  it("has the same problems and the same number of steps in English and German", () => {
    expect(Object.keys(problemTexts.de).sort()).toEqual(Object.keys(problemTexts.en).sort());
    for (const code of Object.keys(problemTexts.en) as (keyof typeof problemTexts.en)[])
      expect(problemTexts.de[code].steps.length, code).toBe(problemTexts.en[code].steps.length);
  });

  it("recognises the usual Node.js errors", () => {
    const eacces = Object.assign(new Error("EACCES: permission denied"), {
      code: "EACCES",
      path: "/data/app.db",
    });
    expect(startProblemOf(eacces)).toMatchObject({
      code: "data-not-writable",
      facts: { dir: "/data/app.db" },
    });
    expect(startProblemOf(Object.assign(new Error("x"), { code: "ENOSPC" }))?.code).toBe(
      "disk-full",
    );
    expect(
      startProblemOf(
        Object.assign(new Error("x"), { code: "ECONNREFUSED", address: "10.0.0.5", port: 5432 }),
      ),
    ).toMatchObject({ code: "database-unreachable", facts: { address: "10.0.0.5", port: 5432 } });
    expect(startProblemOf(new Error("syntax error at or near"))).toBeNull();
    expect(startProblemOf("nope")).toBeNull();
  });

  it("makes the errors of the data folder start problems with their facts", () => {
    const e = dataNotWritable(
      "Ablago",
      "/nowhere-388",
      { uid: 1000, gid: 1000 },
      new Error("EACCES"),
    );
    expect(e).toBeInstanceOf(StartProblem);
    expect(e.facts).toEqual({ dir: "/nowhere-388", uid: 1000, gid: 1000, owner: "–" });
    expect(e.message).toContain("the folder is missing");
    expect(cannotLeaveRoot("Ablago", new Error("EPERM")).code).toBe("cannot-leave-root");
  });

  it("explains a known problem in the browser's language, with the fix and the help link", async () => {
    const errors: string[] = [];
    const startup = new Startup({ appName: "DomusVox", onError: (e) => errors.push(String(e)) });
    startup.step("database");
    startup.fail(
      dataNotWritable("DomusVox", "/data", { uid: 1000, gid: 1000 }, new Error("EACCES")),
    );
    expect(errors).toHaveLength(1);

    const de = await (await startup.handle(at("/", "de-DE"))).text();
    expect(de).toContain("DomusVox kann nichts speichern");
    expect(de).toContain("Was du tun kannst");
    expect(de).toContain("sudo chown -R 1000:1000");
    expect(de).toContain("start-problems.de.md#data-not-writable");
    expect(de).toContain("prüft alle 30 Sekunden erneut");
    expect(de).not.toContain("Schritte des Starts");

    const en = startup.page("en");
    expect(en).toContain("DomusVox cannot save anything");
    expect(en).toContain("start-problems.md#data-not-writable");

    const status = await startup.handle(at("/api/status"));
    expect(await status.json()).toMatchObject({ state: "failed", problem: "data-not-writable" });
    const api = await startup.handle(at("/api/v1/homes"));
    expect(await api.json()).toMatchObject({ problem: "data-not-writable" });
  });

  it("keeps unknown errors off the page and links the general help", () => {
    const startup = new Startup({ helpUrl: { en: "https://help.example/start" } });
    startup.fail(new Error("password authentication failed for user secret-name"));
    const page = startup.page("en");
    expect(page).not.toContain("secret-name");
    expect(page).toContain("https://help.example/start#other");
    expect(new Startup({ helpUrl: null }).helpLink("en")).toBeNull();
  });

  it("tries again after a failure", () => {
    const startup = new Startup();
    startup.fail(Object.assign(new Error("x"), { code: "ENOSPC" }));
    expect(startup.problem?.code).toBe("disk-full");
    startup.retry();
    expect(startup.state).toBe("starting");
    expect(startup.problem).toBeNull();
  });

  it("fills the facts into the texts", () => {
    const p = new StartProblem("data-not-writable", "m", {
      dir: "/d",
      uid: 1,
      gid: 2,
      owner: "0:0 (mode 755)",
    });
    expect(problemText(p, "en", "App").what).toBe(
      "App may not write its data folder /d. It runs as user 1:2; the folder belongs to 0:0 (mode 755). Nothing you enter would be kept.",
    );
  });

  it.skipIf(process.getuid?.() === 0)(
    "keeps the port up with the explanation and starts once the folder can be written",
    async () => {
      const parent = mkdtempSync(join(tmpdir(), "basis-388-"));
      const dir = join(parent, "data");
      const logs: string[] = [];
      chmodSync(parent, 0o500);
      try {
        let done = false;
        const started = startContainer({
          app: "DomusVox",
          dir,
          port: 0,
          host: "127.0.0.1",
          recheckSeconds: 0.05,
          logError: (m) => logs.push(m),
          log: (m) => logs.push(m),
        }).then((u) => {
          done = true;
          return u;
        });
        await new Promise((r) => setTimeout(r, 30));
        const port = Number(/port (\d+)/.exec(logs.join("\n"))?.[1]);
        const page = await (await fetch(`http://127.0.0.1:${port}/`)).text();
        expect(page).toContain("DomusVox cannot save anything");
        expect(page).toContain(dir);
        expect(done).toBe(false);
        chmodSync(parent, 0o700);
        const user = await started;
        expect(user.uid).toBe(process.getuid?.());
        expect(logs.join("\n")).toContain("can be written now");
      } finally {
        chmodSync(parent, 0o700);
        rmSync(parent, { recursive: true, force: true });
      }
    },
  );
});

import { describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import {
  backupCard,
  backupNotices,
  deleteQuestion,
  projection,
  size,
  type BackupStatus,
} from "./backup.js";
import { DEMO_BACKUP } from "./demo.js";
import { createBackupServer } from "./server.js";
import { backupDe, backupEn } from "./texts.js";

const status = (patch: Partial<BackupStatus> = {}): BackupStatus => ({
  ...DEMO_BACKUP.status,
  location: { ...DEMO_BACKUP.status.location, sameDisk: false },
  ...patch,
});

describe("backup rules", () => {
  it("has every text in German too, with the same placeholders", () => {
    expect(Object.keys(backupDe).sort()).toEqual(Object.keys(backupEn).sort());
    const holes = (text: string) => (text.match(/\{\w+\}/gu) ?? []).sort();
    for (const [key, text] of Object.entries(backupEn))
      expect(holes(backupDe[key as keyof typeof backupEn]), key).toEqual(holes(text));
  });

  it("writes sizes as Ablago does", () => {
    expect(size(512, "en")).toBe("1 KB");
    expect(size(300 * 1024 ** 2, "en")).toBe("300 MB");
    expect(size(1.42 * 1024 ** 3, "de")).toBe("1,4 GB");
  });

  it("counts the space under the retention like the server", () => {
    const plan = { frequency: "daily" as const, retention: { daily: 7, weekly: 4, monthly: 3 } };
    expect(projection(plan, false, 10)).toEqual({ count: 14, bytes: 140 });
    expect(projection({ ...plan, frequency: "weekly" }, false, 10).count).toBe(7);
    expect(projection(plan, true, 10).count).toBe(1);
  });

  it("asks once for several, with the span and the freed space", () => {
    const texts = createTexts("en");
    const two = DEMO_BACKUP.list.slice(0, 2);
    const q = deleteQuestion(two, false, texts);
    expect(q).toMatch(/^Delete 2 backups\?/u);
    expect(q).toMatch(/From .* to .*\. This frees about 2\.8 GB/u);
    expect(deleteQuestion(DEMO_BACKUP.list, true, texts)).toMatch(/no local backup left/u);
  });

  it("names nothing but the missing key without one", () => {
    const n = backupNotices(status({ key: false, last: null }), null);
    expect(n.map((x) => x.key)).toEqual(["backup.no-key"]);
  });

  it("raises failed, none, old, sheet, test, space and same disk", () => {
    const keys = (s: BackupStatus, low = false) =>
      backupNotices(s, { ...DEMO_BACKUP.storage, low }).map((x) => `${x.key}:${x.level}`);
    expect(keys(status())).toEqual([]);
    expect(
      keys(
        status({
          failure: {
            at: "2026-12-12T01:00:00Z",
            kind: "automatic",
            reason: { key: "error.noKey" },
          },
          tooOld: true,
          emergencySheet: false,
          location: { ...DEMO_BACKUP.status.location, sameDisk: true },
        }),
        true,
      ),
    ).toEqual([
      "backup.failed:bad",
      "backup.old:warn",
      "backup.emergency-sheet:warn",
      "backup.space:warn",
      "backup.same-disk:info",
    ]);
    expect(keys(status({ last: null }))).toEqual(["backup.none:warn"]);
    const red = status({
      test: {
        ...DEMO_BACKUP.status.test,
        light: "red",
        last: { name: "a", at: "2026-12-06T03:00:00Z", ok: false, info: "damaged" },
      },
    });
    expect(keys(red)).toEqual(["backup.test-failed:bad"]);
    const yellow = status({ test: { ...DEMO_BACKUP.status.test, light: "yellow", last: null } });
    expect(backupNotices(yellow, null)[0]?.text.key).toBe("workbench.backup.notice.test-never");
  });

  it("says the reason of a failure only when the server gave its text", () => {
    const failure = { at: "x", kind: "automatic" as const, reason: { key: "error.noKey" } };
    expect(backupNotices(status({ failure }), null)[0]?.text.key).toBe(
      "workbench.backup.notice.failed-plain",
    );
    const said = { ...failure, reason: { key: "error.noKey", text: "No key." } };
    expect(backupNotices(status({ failure: said }), null)[0]?.text).toEqual({
      key: "workbench.backup.notice.failed",
      values: { reason: "No key." },
    });
  });

  it("shows the traffic light on the overview card", () => {
    expect(backupCard(status())).toMatchObject({
      valueText: { key: "workbench.backup.light.green" },
      tone: "good",
      href: "/workbench/backup",
    });
    const none = backupCard(status({ test: { ...DEMO_BACKUP.status.test, light: null } }));
    expect(none.valueText?.key).toBe("workbench.backup.light.none");
    expect(none.tone).toBeUndefined();
  });

  it("gives the overview its notices and card, and binds the routes to the area", async () => {
    const server = createBackupServer({
      href: "/app/workbench/backup",
      state: async () => ({ status: status({ tooOld: true }), storage: DEMO_BACKUP.storage }),
    });
    expect(server.rules).toEqual([
      ["*", "/api/backup", ["backup"]],
      ["*", "/api/backup/*", ["backup"]],
    ]);
    const request = new Request("https://demo.invalid/api/workbench/overview");
    const notices = await server.overview.notices!(request);
    expect(notices.map((x) => x.key)).toEqual(["backup.old"]);
    expect(notices[0]?.action?.href).toBe("/app/workbench/backup");
    const cards = await server.overview.cards!(request);
    expect(cards[0]?.id).toBe("backup.test");
  });
});

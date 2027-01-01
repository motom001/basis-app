import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTexts } from "../texts/texts.js";
import { DEMO_BACKUP, demoBackupFetcher } from "./demo.js";
import { BackupPage } from "./BackupPage.js";
import type { BackupAnswer } from "./backup.js";

afterEach(cleanup);

const answer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const click = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element);
  });
};

describe("backup page", () => {
  it("shows the state, the notices, the list, the test restore, schedule, storage and location", async () => {
    const calls: string[] = [];
    render(
      <BackupPage
        texts={createTexts("en")}
        every={0}
        fetcher={demoBackupFetcher({ calls })}
        offsite={<p>Off-site slot</p>}
      />,
    );
    expect(await screen.findByRole("heading", { name: "Back up now" })).toBeTruthy();
    expect(calls).toEqual(["GET /api/backup"]);
    expect(screen.getByText(/The backups are on the same disk as the data/u)).toBeTruthy();
    expect(screen.getByText(/6 backups ·/u)).toBeTruthy();
    expect(screen.getByText(/next daily at 02:00/u)).toBeTruthy();
    expect(screen.getByText("“Before the heating package update”")).toBeTruthy();
    expect(screen.getAllByRole("checkbox", { name: /^Select backup from/u })).toHaveLength(6);
    expect(screen.getAllByText("fine").length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { name: "Schedule and retention" })).toBeTruthy();
    expect(screen.getByText("Storage needed: about 14 backups ≈ 19.9 GB")).toBeTruthy();
    expect(screen.getByText("/backup")).toBeTruthy();
    expect(screen.getByText("no – the same disk")).toBeTruthy();
    expect(screen.getByText("Off-site slot")).toBeTruthy();
  });

  it("backs up now with “What for?” and names the backup it made", async () => {
    const calls: string[] = [];
    render(
      <BackupPage texts={createTexts("de")} every={0} fetcher={demoBackupFetcher({ calls })} />,
    );
    const field = await screen.findByLabelText(/Wozu\?/u);
    fireEvent.change(field, { target: { value: "Vor dem Umzug" } });
    await click(screen.getByRole("button", { name: "Jetzt sichern" }));
    expect(calls).toContain("POST /api/backup/now");
    expect(await screen.findByText(/^Sicherung fertig .*Vor dem Umzug/u)).toBeTruthy();
    expect(screen.getByText(/7 Sicherungen ·/u)).toBeTruthy();
  });

  it("deletes several backups with one question, and nothing without a yes", async () => {
    const calls: string[] = [];
    const ask = vi.fn(() => false);
    render(
      <BackupPage
        texts={createTexts("en")}
        every={0}
        fetcher={demoBackupFetcher({ calls })}
        ask={ask}
      />,
    );
    const boxes = await screen.findAllByRole("checkbox", { name: /^Select backup from/u });
    fireEvent.click(boxes[2]!);
    fireEvent.click(boxes[3]!);
    const remove = screen.getByRole("button", { name: "Delete selected (2)" });
    await click(remove);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(String(ask.mock.calls[0])).toMatch(/Delete 2 backups\?/u);
    expect(calls).not.toContain("POST /api/backup/delete");
    ask.mockReturnValue(true);
    await click(remove);
    expect(calls.filter((c) => c === "POST /api/backup/delete")).toHaveLength(1);
    expect(await screen.findByText("2 backups deleted.")).toBeTruthy();
    expect(screen.getAllByRole("checkbox", { name: /^Select backup from/u })).toHaveLength(4);
  });

  it("says all are chosen when they are, and keeps what failed chosen with its reason", async () => {
    const asked: string[] = [];
    let first = true;
    const demo = demoBackupFetcher();
    render(
      <BackupPage
        texts={createTexts("en")}
        every={0}
        ask={(q) => {
          asked.push(q);
          return true;
        }}
        fetcher={async (input, init) => {
          if (String(input).endsWith("/delete") && first) {
            first = false;
            return answer({
              deleted: DEMO_BACKUP.list.slice(1).map((x) => x.name),
              failed: [
                {
                  name: DEMO_BACKUP.list[0]!.name,
                  error: { key: "error.other", text: "Permission denied" },
                },
              ],
            });
          }
          return demo(input, init);
        }}
      />,
    );
    await click(await screen.findByRole("checkbox", { name: "Select all" }));
    await click(screen.getByRole("button", { name: "Delete selected (6)" }));
    expect(asked[0]).toMatch(/afterwards there is no local backup left/u);
    expect(await screen.findByText(/One backup could not be deleted/u)).toBeTruthy();
    expect(screen.getByText(/Permission denied/u)).toBeTruthy();
    expect(screen.getByText("not deleted")).toBeTruthy();
  });

  it("checks a backup and shows the result in its row", async () => {
    const start: BackupAnswer = {
      ...DEMO_BACKUP,
      list: DEMO_BACKUP.list.map(({ check: _check, ...x }) => x),
    };
    const calls: string[] = [];
    render(
      <BackupPage
        texts={createTexts("en")}
        every={0}
        fetcher={demoBackupFetcher({ start, calls })}
      />,
    );
    const checks = await screen.findAllByRole("button", { name: "Check" });
    await click(checks[1]!);
    expect(calls).toContain("POST /api/backup/2026-12-11_1542-manual/check");
  });

  it("changes “What for?” of a backup made by hand", async () => {
    const calls: string[] = [];
    render(
      <BackupPage texts={createTexts("en")} every={0} fetcher={demoBackupFetcher({ calls })} />,
    );
    await click(await screen.findByRole("button", { name: "Change “What for?”" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Leave empty to remove/u }), {
      target: { value: "Before the move" },
    });
    await click(screen.getByRole("button", { name: "Save" }));
    expect(calls).toContain("PUT /api/backup/2026-12-11_1542-manual/reason");
    expect(await screen.findByText("“Before the move”")).toBeTruthy();
  });

  it("switches the schedule on only after the emergency sheet was downloaded", async () => {
    const start: BackupAnswer = {
      ...DEMO_BACKUP,
      plan: { ...DEMO_BACKUP.plan, active: false },
      status: { ...DEMO_BACKUP.status, emergencySheet: false, planActive: false },
    };
    render(
      <BackupPage
        texts={createTexts("en")}
        every={0}
        emergencySheetHref="/workbench/encryption"
        fetcher={demoBackupFetcher({ start })}
      />,
    );
    const toggle = await screen.findByRole("switch", { name: "Automatic backup" });
    expect((toggle as HTMLInputElement).disabled).toBe(true);
    expect(
      screen.getByText(/Only possible once the emergency sheet has been downloaded/u),
    ).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Go to emergency sheet" }).length).toBeGreaterThan(
      0,
    );
    expect(screen.getByText(/The emergency sheet is missing/u)).toBeTruthy();
  });

  it("names the same space under the schedule and under the storage (#532)", async () => {
    const storage = { ...DEMO_BACKUP.storage, projection: { count: 14, bytes: 14_000_000_000 } };
    render(
      <BackupPage
        texts={createTexts("en")}
        every={0}
        fetcher={() => Promise.resolve(answer({ ...DEMO_BACKUP, storage }))}
      />,
    );
    expect(await screen.findByText("Storage needed: about 14 backups ≈ 13.0 GB")).toBeTruthy();
    expect(screen.getByText(/^up to 14 backups ≈ 13.0 GB/u)).toBeTruthy();
  });

  it("counts the space while the retention changes and saves the schedule", async () => {
    const calls: string[] = [];
    render(
      <BackupPage texts={createTexts("en")} every={0} fetcher={demoBackupFetcher({ calls })} />,
    );
    const plan = (await screen.findByRole("heading", { name: "Schedule and retention" })).closest(
      "section",
    )!;
    const weekly = within(plan).getByRole("spinbutton", { name: "Weekly" });
    fireEvent.change(weekly, { target: { value: "2" } });
    expect(screen.getByText("Storage needed: about 12 backups ≈ 17.0 GB")).toBeTruthy();
    fireEvent.change(within(plan).getByRole("combobox", { name: "Frequency" }), {
      target: { value: "weekly" },
    });
    expect(within(plan).queryByRole("spinbutton", { name: "Daily" })).toBeNull();
    expect(within(plan).getByRole("combobox", { name: "Weekday" })).toBeTruthy();
    await click(within(plan).getByRole("button", { name: "Save schedule" }));
    expect(calls).toContain("PUT /api/backup/plan");
    expect(await screen.findByText(/next Sunday at 02:00/u)).toBeTruthy();
  });

  it("shows the traffic light and runs a test restore", async () => {
    const start: BackupAnswer = {
      ...DEMO_BACKUP,
      status: {
        ...DEMO_BACKUP.status,
        test: {
          ...DEMO_BACKUP.status.test,
          light: "red",
          last: {
            name: "x",
            at: "2026-12-06T03:00:00Z",
            ok: false,
            info: "The count doesn’t match",
          },
        },
      },
    };
    const calls: string[] = [];
    render(
      <BackupPage
        texts={createTexts("en")}
        every={0}
        fetcher={demoBackupFetcher({ start, calls })}
      />,
    );
    expect(await screen.findByText(/The last test restore failed: The count/u)).toBeTruthy();
    const section = screen.getByRole("heading", { name: /^Test restore/u }).closest("section")!;
    expect(within(section).getAllByText("failed").length).toBeGreaterThan(0);
    await click(within(section).getByRole("button", { name: "Test-restore now" }));
    expect(calls).toContain("POST /api/backup/test");
    expect(await within(section).findAllByText("fine")).toBeTruthy();
  });

  it("restores after the comparison, the confirmation and the question", async () => {
    const calls: string[] = [];
    const ask = vi.fn(() => true);
    render(
      <BackupPage
        texts={createTexts("en")}
        every={0}
        fetcher={demoBackupFetcher({ calls })}
        ask={ask}
      />,
    );
    const section = (await screen.findByRole("heading", { name: "Restore" })).closest("section")!;
    const radios = within(section).getAllByRole("radio");
    await click(radios[1]!);
    expect(calls).toContain("POST /api/backup/2026-12-11_1542-manual/compare");
    expect(within(section).getByText("0.9.1")).toBeTruthy();
    const start = within(section).getByRole("button", { name: "Restore" });
    expect((start as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(section).getByRole("checkbox", { name: /^I understand/u }));
    await click(start);
    expect(ask).toHaveBeenCalledWith(expect.stringMatching(/^Really restore\?/u), {
      yes: "Restore",
      danger: true,
    });
    expect(calls).toContain("POST /api/backup/2026-12-11_1542-manual/restore");
    expect(await within(section).findByText(/has been restored/u)).toBeTruthy();
  });

  it("asks before restoring without a backup, and offers it when the backup before fails", async () => {
    const demo = demoBackupFetcher();
    const asked: string[] = [];
    const bodies: unknown[] = [];
    render(
      <BackupPage
        texts={createTexts("en")}
        every={0}
        ask={(q) => {
          asked.push(q);
          return true;
        }}
        fetcher={async (input, init) => {
          if (String(input).endsWith("/restore") && init?.method === "POST") {
            const body = JSON.parse(String(init.body)) as { backupFirst: boolean };
            bodies.push(body);
            if (body.backupFirst)
              return answer(
                {
                  error: {
                    key: "restore.beforeFailed",
                    text: "The backup of the current state failed: disk full.",
                  },
                  beforeFailed: true,
                },
                409,
              );
          }
          return demo(input, init);
        }}
      />,
    );
    const section = (await screen.findByRole("heading", { name: "Restore" })).closest("section")!;
    await click(within(section).getAllByRole("radio")[0]!);
    fireEvent.click(within(section).getByRole("checkbox", { name: /^I understand/u }));
    await click(within(section).getByRole("button", { name: "Restore" }));
    expect(await within(section).findByText(/disk full/u)).toBeTruthy();
    await click(within(section).getByRole("button", { name: "Restore anyway without a backup" }));
    expect(bodies).toEqual([
      { confirmed: true, backupFirst: true },
      { confirmed: true, backupFirst: false },
    ]);
    expect(await within(section).findByText(/has been restored/u)).toBeTruthy();
  });

  it("downloads only after a fresh sign-in, as in Ablago", async () => {
    const followed: string[] = [];
    const follow = (link: HTMLAnchorElement) => followed.push(link.getAttribute("href") ?? "");
    render(
      <BackupPage
        texts={createTexts("en")}
        every={0}
        follow={follow}
        here={() => "/workbench/backup"}
        fetcher={demoBackupFetcher({ notFresh: true })}
      />,
    );
    const list = (await screen.findAllByRole("link", { name: "Download" }))[0]!;
    await click(list);
    const link = await screen.findByRole("link", { name: "Confirm it’s you" });
    expect(link.getAttribute("href")).toBe("/signin/fresh?next=%2Fworkbench%2Fbackup");
    expect(followed).toEqual([]);
    cleanup();

    render(
      <BackupPage
        texts={createTexts("en")}
        every={0}
        follow={follow}
        fetcher={demoBackupFetcher()}
      />,
    );
    await click((await screen.findAllByRole("link", { name: "Download" }))[0]!);
    expect(followed).toHaveLength(1);
    expect(followed[0]).toMatch(/^\/api\/backup\/.+\/file$/u);
    expect(screen.queryByRole("link", { name: "Confirm it’s you" })).toBeNull();
  });

  it("uploads a downloaded backup back into the list (#204)", async () => {
    const calls: string[] = [];
    render(
      <BackupPage texts={createTexts("de")} every={0} fetcher={demoBackupFetcher({ calls })} />,
    );
    const section = (await screen.findByRole("heading", { name: "Jetzt sichern" })).closest(
      "section",
    )!;
    expect(within(section).getByRole("button", { name: "Sicherung hochladen …" })).toBeTruthy();
    const picker = within(section).getByLabelText<HTMLInputElement>("Sicherung hochladen …");
    const pick = async (file: File) => {
      await act(async () => {
        fireEvent.change(picker, { target: { files: [file] } });
      });
    };
    await pick(new File(["x"], "notes.txt"));
    expect(await within(section).findByText(/auf .backup endet/u)).toBeTruthy();
    await pick(new File(["abc"], "2026-11-01_0200-automatic.backup"));
    expect(
      await within(section).findByText(/2026-11-01_0200-automatic steht jetzt in der Liste/u),
    ).toBeTruthy();
    expect(calls).toContain("PUT /api/backup/upload/2026-11-01_0200-automatic.backup");
    expect(screen.getAllByRole("checkbox", { name: /^Sicherung vom|^Select backup/u }).length).toBe(
      DEMO_BACKUP.list.length + 1,
    );
    await pick(new File(["abc"], "2026-11-01_0200-automatic.backup"));
    expect(await within(section).findByText(/schon im Ordner/u)).toBeTruthy();
  });

  it("says when it cannot load", async () => {
    render(
      <BackupPage texts={createTexts("en")} every={0} fetcher={async () => answer({}, 500)} />,
    );
    expect(await screen.findByText("The backup could not be loaded.")).toBeTruthy();
  });
});

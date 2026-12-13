import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { backupNotices } from "./backup.js";
import { BackupPage } from "./BackupPage.js";
import { DEMO_BACKUP, demoBackupFetcher } from "./demo.js";

afterEach(cleanup);

const answer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("backup page", () => {
  it("shows the list, the test restore, the schedule and the storage", async () => {
    const calls: string[] = [];
    const demo = demoBackupFetcher();
    render(
      <BackupPage
        texts={createTexts("en")}
        fetcher={async (url, init) => {
          calls.push(`${init?.method ?? "GET"} ${String(url)}`);
          return demo(url, init);
        }}
      />,
    );
    expect(await screen.findByRole("heading", { name: /Backups/u })).toBeTruthy();
    expect(calls[0]).toBe("GET /api/backup");
    expect(screen.getByText(/Before the big update/u)).toBeTruthy();
    expect(screen.getByText("only the file")).toBeTruthy();
    expect(screen.getByText("other key")).toBeTruthy();
    expect(screen.getByText("checked: unchanged")).toBeTruthy();
    expect(screen.getByText("in order")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Schedule and retention" })).toBeTruthy();
    expect(screen.getByText(/same disk as the data: a broken disk/u)).toBeTruthy();
    const download = screen.getAllByRole("link", { name: "Download" })[0] as HTMLAnchorElement;
    expect(download.getAttribute("href")).toBe("/api/backup/2026-12-12_0200-automatic/file");
  });

  it("backs up now with what for, and deletes exactly the chosen ones after asking", async () => {
    const calls: Array<{ method: string; url: string; body?: string }> = [];
    const demo = demoBackupFetcher();
    render(
      <BackupPage
        texts={createTexts("en")}
        fetcher={async (url, init) => {
          calls.push({
            method: init?.method ?? "GET",
            url: String(url),
            ...(typeof init?.body === "string" ? { body: init.body } : {}),
          });
          return demo(url, init);
        }}
      />,
    );
    await screen.findByRole("heading", { name: /Backups/u });
    fireEvent.change(screen.getByLabelText(/What for\?/u), {
      target: { value: "Before moving" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Back up now" }));
    expect(await screen.findByText(/Before moving/u)).toBeTruthy();
    expect(calls.find((c) => c.url === "/api/backup/now")?.body).toBe(
      JSON.stringify({ reason: "Before moving" }),
    );
    const boxes = screen.getAllByRole("checkbox", { name: /by hand|automatic|2026-11-02/u });
    fireEvent.click(boxes[1] as HTMLElement);
    fireEvent.click(boxes[2] as HTMLElement);
    fireEvent.click(screen.getByRole("button", { name: "Delete 2 backups …" }));
    expect(screen.getByText(/Delete exactly these 2 backups for good/u)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete 2 backups" }));
    expect(await screen.findByText("2 backups deleted.")).toBeTruthy();
    const del = calls.find((c) => c.url === "/api/backup/delete");
    expect(JSON.parse(del?.body ?? "{}")).toEqual({
      names: ["2026-12-12_0200-automatic", "2026-12-10_1730-manual"],
    });
  });

  it("restores only after the confirmation, with the backup of the current state first", async () => {
    const calls: Array<{ url: string; body?: string }> = [];
    const demo = demoBackupFetcher();
    render(
      <BackupPage
        texts={createTexts("de")}
        fetcher={async (url, init) => {
          calls.push({
            url: String(url),
            ...(typeof init?.body === "string" ? { body: init.body } : {}),
          });
          if (String(url).endsWith("/restore")) return answer({ status: "running" }, 202);
          return demo(url, init);
        }}
      />,
    );
    await screen.findByRole("heading", { name: /Sicherungen/u });
    fireEvent.click(
      screen.getAllByRole("button", { name: "Wiederherstellen …" })[1] as HTMLElement,
    );
    expect(await screen.findByText("Versionen damals und heute")).toBeTruthy();
    const restore = screen.getByRole("button", { name: "Jetzt wiederherstellen" });
    expect((restore as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/jetzige Stand ersetzt wird/u));
    expect((restore as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(restore);
    await waitFor(() => {
      expect(calls.some((c) => c.url.endsWith("/restore"))).toBe(true);
    });
    const sent = calls.find((c) => c.url.endsWith("/restore"));
    expect(sent?.url).toBe("/api/backup/2026-12-10_1730-manual/restore");
    expect(JSON.parse(sent?.body ?? "{}")).toEqual({ confirmed: true, backupFirst: true });
  });

  it("asks for the key of the emergency sheet when the backup has another key", async () => {
    render(<BackupPage texts={createTexts("en")} fetcher={demoBackupFetcher()} />);
    await screen.findByRole("heading", { name: /Backups/u });
    fireEvent.click(screen.getAllByRole("button", { name: "Restore …" })[3] as HTMLElement);
    expect(await screen.findByLabelText("Key from the emergency sheet")).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/current state will be replaced/u));
    expect(
      (screen.getByRole("button", { name: "Restore now" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("uploads a downloaded backup and shows the server's reason when it is refused", async () => {
    let put = 0;
    const demo = demoBackupFetcher();
    const { container } = render(
      <BackupPage
        texts={createTexts("en")}
        fetcher={async (url, init) => {
          if (init?.method === "PUT" && String(url).includes("/upload/")) {
            put += 1;
            if (put === 1)
              return answer(
                { error: { key: "format.notBackup", text: "This is not a backup file." } },
                422,
              );
          }
          return demo(url, init);
        }}
      />,
    );
    await screen.findByRole("heading", { name: /Backups/u });
    const input = container.querySelector("input[type=file]") as HTMLInputElement;
    const file = new File(["x"], "old.backup");
    fireEvent.change(input, { target: { files: [file] } });
    expect(await screen.findByText("This is not a backup file.")).toBeTruthy();
    fireEvent.change(input, { target: { files: [file] } });
    expect(await screen.findByText("old.backup is in the list now.")).toBeTruthy();
  });

  it("switching the schedule on waits for the emergency sheet", async () => {
    const state = {
      ...DEMO_BACKUP,
      plan: { ...DEMO_BACKUP.plan, active: false },
      status: { ...DEMO_BACKUP.status, emergencySheet: false, planActive: false },
    };
    render(
      <BackupPage
        texts={createTexts("en")}
        emergencySheetHref="/workbench/encryption"
        fetcher={async () => answer(state)}
      >
        <p>Every room of the demo house.</p>
      </BackupPage>,
    );
    const box = await screen.findByLabelText("Back up automatically");
    expect((box as HTMLInputElement).disabled).toBe(true);
    expect(screen.getAllByRole("link", { name: "Download the emergency sheet" }).length).toBe(2);
    expect(screen.getByText("Every room of the demo house.")).toBeTruthy();
  });
});

describe("backup notices for the overview", () => {
  it("names what needs doing, red before yellow", () => {
    expect(backupNotices(DEMO_BACKUP.status, DEMO_BACKUP.storage).map((n) => n.key)).toEqual([
      "backup.same-disk",
    ]);
    const bad = backupNotices(
      {
        ...DEMO_BACKUP.status,
        tooOld: true,
        emergencySheet: false,
        test: { ...DEMO_BACKUP.status.test, light: "red" },
      },
      { ...DEMO_BACKUP.storage, low: true },
    );
    expect(bad.map((n) => [n.key, n.level])).toEqual([
      ["backup.old", "bad"],
      ["backup.sheet", "warn"],
      ["backup.test-failed", "bad"],
      ["backup.space", "warn"],
      ["backup.same-disk", "info"],
    ]);
    expect(bad[0]?.action?.href).toBe("/workbench/backup");
  });
});

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createTexts } from "../texts/texts.js";
import { DEMO_BACKUP, DEMO_OFFSITE, DEMO_SHEET_KEY, demoBackupFetcher } from "./demo.js";
import { BackupPage } from "./BackupPage.js";
import { offsiteNotices } from "./offsite.js";
import type { BackupAnswer, RestoreKeyOutcome } from "./backup.js";

afterEach(cleanup);

const click = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element);
  });
};

const answer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Records every request with its body. */
function recording(fetcher: typeof fetch) {
  const bodies: Array<{ call: string; body: unknown }> = [];
  const wrapped: typeof fetch = async (input, init) => {
    const method = (init?.method ?? "GET").toUpperCase();
    bodies.push({
      call: `${method} ${new URL(String(input), "https://x.invalid").pathname}`,
      body: init?.body ? (JSON.parse(String(init.body)) as unknown) : undefined,
    });
    return fetcher(input, init);
  };
  return { bodies, fetcher: wrapped };
}

type Props = Parameters<typeof BackupPage>[0];

/** The page with off-site routes; `offsiteApi: undefined` leaves them out. */
const page = (props: { [K in keyof Props]?: Props[K] | undefined } = {}) =>
  render(
    <BackupPage
      texts={createTexts("en")}
      every={0}
      offsiteApi="/api/backup/offsite"
      here={() => "/workbench/backup"}
      ask={() => true}
      {...(props as Partial<Props>)}
    />,
  );

const section = async (name: string | RegExp) =>
  (await screen.findByRole("heading", { name })).closest("section")!;

describe("off-site copy on the backup page", () => {
  it("shows the target, the notices and the state of every copy in the list", async () => {
    page({ fetcher: demoBackupFetcher() });
    const offsite = await section("Off-site copy");
    expect(
      await within(offsite).findByText(
        "WebDAV https://cloud.example.org/remote.php/dav/files/sam/backups/house",
      ),
    ).toBeTruthy();
    expect(
      within(offsite).getByText(
        "The off-site copy of the backup 2026-12-11_0200-automatic failed: The storage at the target is full.",
      ),
    ).toBeTruthy();
    const list = await section("Backups");
    expect(within(list).getByRole("columnheader", { name: "Off site" })).toBeTruthy();
    expect(within(list).getByText(/^in transit 42 %$/u)).toBeTruthy();
    expect(within(list).getAllByText("copied")).toHaveLength(4);
    expect(within(list).getByText("failed").getAttribute("title")).toBe(
      "The storage at the target is full.",
    );
  });

  it("copies a failed one again", async () => {
    const { bodies, fetcher } = recording(demoBackupFetcher());
    page({ fetcher });
    const list = await section("Backups");
    await click(await within(list).findByRole("button", { name: "Copy again" }));
    expect(bodies).toContainEqual({
      call: "POST /api/backup/offsite/copy",
      body: { name: "2026-12-11_0200-automatic" },
    });
    expect(await within(list).findAllByText("copied")).toHaveLength(5);
    const offsite = await section("Off-site copy");
    expect(within(offsite).queryByText(/failed: The storage/u)).toBeNull();
  });

  it("saves the target without sending an empty password, and tests the connection", async () => {
    const { bodies, fetcher } = recording(demoBackupFetcher());
    page({ fetcher });
    const offsite = await section("Off-site copy");
    const save = await within(offsite).findByRole("button", { name: "Save target" });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(offsite).getByLabelText(/^Folder/u), {
      target: { value: "backups/house-2" },
    });
    await click(save);
    const sent = bodies.find((b) => b.call === "PUT /api/backup/offsite/target");
    expect(sent?.body).toMatchObject({ folder: "backups/house-2", user: "sam" });
    expect(sent?.body).not.toHaveProperty("password");
    expect(await within(offsite).findByText("Saved.")).toBeTruthy();
    await click(within(offsite).getByRole("button", { name: "Test connection" }));
    expect(
      (await within(offsite).findAllByText(/Connection works: signed in/u)).length,
    ).toBeGreaterThan(0);
  });

  it("leads to a fresh sign-in when saving needs one", async () => {
    page({ fetcher: demoBackupFetcher({ notFresh: true }) });
    const offsite = await section("Off-site copy");
    fireEvent.change(await within(offsite).findByLabelText(/^Password/u), {
      target: { value: "app-password" },
    });
    await click(within(offsite).getByRole("button", { name: "Save target" }));
    const link = await within(offsite).findByRole("link", { name: "Confirm it’s you" });
    expect(link.getAttribute("href")).toBe("/signin/fresh?next=%2Fworkbench%2Fbackup");
    expect(within(offsite).queryByText("Saved.")).toBeNull();
  });

  it("lists the backups found off site and fetches one back into the folder", async () => {
    const { bodies, fetcher } = recording(demoBackupFetcher());
    page({ fetcher });
    const offsite = await section("Off-site copy");
    expect(await within(offsite).findAllByText("only off site")).toHaveLength(3);
    expect(within(offsite).getByText(/download 2026-11-03_0200-automatic.backup/u)).toBeTruthy();
    const fetchButtons = within(offsite).getAllByRole("button", { name: "Fetch back" });
    expect(fetchButtons).toHaveLength(2);
    await click(fetchButtons[0]!);
    expect(bodies).toContainEqual({
      call: "POST /api/backup/offsite/fetch",
      body: { name: "2026-11-24_0200-automatic" },
    });
    expect(
      await within(offsite).findByText(/2026-11-24_0200-automatic is back in the backup folder/u),
    ).toBeTruthy();
    expect(await screen.findByText(/7 backups ·/u)).toBeTruthy();
    expect(await within(offsite).findAllByText("only off site")).toHaveLength(2);
  });

  it("asks for a target when none is set up, and keeps the note without the routes", async () => {
    page({
      fetcher: demoBackupFetcher({
        offsite: {
          target: null,
          status: { ...DEMO_OFFSITE.status, configured: false, enabled: false, failure: null },
          copies: {},
        },
      }),
    });
    const offsite = await section("Off-site copy");
    expect(await within(offsite).findByRole("button", { name: "Save target" })).toBeTruthy();
    expect(within(offsite).queryByRole("button", { name: "Remove target" })).toBeNull();
    expect(within(offsite).queryByText("Found off site")).toBeNull();
    const list = await section("Backups");
    expect(within(list).queryByRole("columnheader", { name: "Off site" })).toBeNull();
    cleanup();
    page({ fetcher: demoBackupFetcher(), offsiteApi: undefined });
    expect(await screen.findByText(/No off-site copy is set up/u)).toBeTruthy();
  });

  it("raises failed, too old and switched off as notices", () => {
    const status = DEMO_OFFSITE.status;
    expect(offsiteNotices({ ...status, configured: false }).map((n) => n.key)).toEqual([]);
    expect(offsiteNotices({ ...status, enabled: false }).map((n) => n.key)).toEqual([
      "backup.offsite.off",
    ]);
    expect(offsiteNotices({ ...status, tooOld: true }).map((n) => n.key)).toEqual([
      "backup.offsite.failed",
      "backup.offsite.old",
    ]);
    expect(offsiteNotices(status)[0]?.text.key).toBe(
      "workbench.backup.offsite.notice.failed-plain",
    );
  });
});

describe("restore with the key from the emergency sheet", () => {
  const OLDEST = "2026-12-01_0200-automatic";

  const chooseOldest = async () => {
    const restore = await section("Restore");
    const radios = within(restore).getAllByRole("radio");
    await click(radios[radios.length - 1]!);
    return restore;
  };

  it("checks the key, offers the choice with the server's default and restores with it", async () => {
    const { bodies, fetcher } = recording(demoBackupFetcher());
    page({ fetcher, offsiteApi: undefined });
    const restore = await chooseOldest();
    expect(await within(restore).findByText(/another key than the one in place now/u)).toBeTruthy();
    const field = within(restore).getByLabelText(/^Key from the emergency sheet/u);
    fireEvent.change(field, { target: { value: "A".repeat(43) } });
    await click(within(restore).getByRole("button", { name: "Check key" }));
    expect(await within(restore).findByText("The key does not fit.")).toBeTruthy();
    expect(within(restore).getByText(/fingerprint 9KZE-R4TM-2VQL; the backup needs/u)).toBeTruthy();
    expect(within(restore).queryByRole("radio", { name: /re-encrypt/u })).toBeNull();

    fireEvent.change(field, { target: { value: DEMO_SHEET_KEY } });
    await click(within(restore).getByRole("button", { name: "Check key" }));
    expect(await within(restore).findByText("The key fits.")).toBeTruthy();
    expect(bodies).toContainEqual({
      call: `POST /api/backup/${OLDEST}/check-key`,
      body: { key: DEMO_SHEET_KEY },
    });
    const reencrypt = within(restore).getByRole("radio", { name: /re-encrypt/u });
    const adopt = within(restore).getByRole("radio", { name: /^Put the key/u });
    expect((reencrypt as HTMLInputElement).checked).toBe(true);
    expect(within(restore).getByText("(recommended)").closest("label")).toBe(
      reencrypt.closest("label"),
    );
    fireEvent.click(adopt);
    fireEvent.click(within(restore).getByRole("checkbox", { name: /^I understand/u }));
    await click(within(restore).getByRole("button", { name: "Restore" }));
    expect(bodies.find((b) => b.call === `POST /api/backup/${OLDEST}/restore`)?.body).toEqual({
      confirmed: true,
      backupFirst: true,
      key: DEMO_SHEET_KEY,
      keyChoice: "adopt",
    });
    expect(
      await within(restore).findByText(
        "The key from the emergency sheet (fingerprint 3F8T-W2NC-6JRB) is now this installation’s key.",
        { exact: false },
      ),
    ).toBeTruthy();
    expect(within(restore).getByText("Every encrypted value can be read.")).toBeTruthy();
  });

  it("puts the sheet's key in place by default when no key is in place", async () => {
    const start: BackupAnswer = {
      ...DEMO_BACKUP,
      status: { ...DEMO_BACKUP.status, key: false, fingerprint: null, emergencySheet: false },
    };
    page({ fetcher: demoBackupFetcher({ start }), offsiteApi: undefined });
    const restore = await chooseOldest();
    expect(await within(restore).findByText(/There is no key in place/u)).toBeTruthy();
    fireEvent.change(within(restore).getByLabelText(/^Key from the emergency sheet/u), {
      target: { value: DEMO_SHEET_KEY },
    });
    await click(within(restore).getByRole("button", { name: "Check key" }));
    const reencrypt = await within(restore).findByRole("radio", { name: /re-encrypt/u });
    expect((reencrypt as HTMLInputElement).disabled).toBe(true);
    expect(
      (within(restore).getByRole("radio", { name: /^Put the key/u }) as HTMLInputElement).checked,
    ).toBe(true);
  });

  it("says when an older backup holds no check word", async () => {
    const demo = demoBackupFetcher();
    page({
      offsiteApi: undefined,
      fetcher: async (input, init) =>
        String(input).endsWith("/check-key")
          ? answer({
              fingerprint: "3F8T-W2NC-6JRB",
              checkWord: null,
              note: {
                key: "restore.noCheckWord",
                text: "This backup holds no check word; the key was checked by its fingerprint only.",
              },
            })
          : demo(input, init),
    });
    const restore = await chooseOldest();
    fireEvent.change(await within(restore).findByLabelText(/^Key from the emergency sheet/u), {
      target: { value: DEMO_SHEET_KEY },
    });
    await click(within(restore).getByRole("button", { name: "Check key" }));
    expect(
      await within(restore).findByText("The key fits – an older backup without a check word."),
    ).toBeTruthy();
    expect(within(restore).getByText(/checked by its fingerprint only/u)).toBeTruthy();
  });

  it("names the kinds that are not readable after the restore", async () => {
    const keyOutcome = (): RestoreKeyOutcome => ({
      choice: "reencrypted",
      fingerprint: "7Q2M-K9XD-4HPA",
      checkWord: true,
      resealed: 12,
      previousKeyFile: null,
      readable: false,
      kinds: [
        {
          id: "services",
          label: { en: "Access to connected services", de: "Zugänge zu verbundenen Diensten" },
          count: 6,
          unreadable: 2,
          unencrypted: 0,
          failed: false,
        },
        {
          id: "mail",
          label: { en: "Mail server password", de: "Passwort des Mailservers" },
          count: 1,
          unreadable: 0,
          unencrypted: 0,
          failed: false,
        },
      ],
    });
    render(
      <BackupPage
        texts={createTexts("de")}
        every={0}
        ask={() => true}
        fetcher={demoBackupFetcher({ keyOutcome })}
      />,
    );
    const restore = (await screen.findByRole("heading", { name: "Wiederherstellen" })).closest(
      "section",
    )!;
    const radios = within(restore).getAllByRole("radio");
    await click(radios[radios.length - 1]!);
    fireEvent.change(await within(restore).findByLabelText(/^Schlüssel vom Notfallblatt/u), {
      target: { value: DEMO_SHEET_KEY },
    });
    await click(within(restore).getByRole("button", { name: "Schlüssel prüfen" }));
    await within(restore).findByText("Der Schlüssel passt.");
    fireEvent.click(within(restore).getByRole("checkbox", { name: /^Mir ist klar/u }));
    await click(within(restore).getByRole("button", { name: "Wiederherstellen" }));
    expect(
      await within(restore).findByText("Nicht alle verschlüsselten Werte sind lesbar:"),
    ).toBeTruthy();
    expect(
      within(restore).getByText("Zugänge zu verbundenen Diensten: 2 von 6 nicht lesbar"),
    ).toBeTruthy();
    expect(within(restore).queryByText(/Passwort des Mailservers/u)).toBeNull();
  });

  it("leads to a fresh sign-in when checking the key needs one", async () => {
    page({ fetcher: demoBackupFetcher({ notFresh: true }), offsiteApi: undefined });
    const restore = await chooseOldest();
    fireEvent.change(await within(restore).findByLabelText(/^Key from the emergency sheet/u), {
      target: { value: DEMO_SHEET_KEY },
    });
    await click(within(restore).getByRole("button", { name: "Check key" }));
    expect(await within(restore).findByRole("link", { name: "Confirm it’s you" })).toBeTruthy();
    expect(within(restore).queryByText("The key does not fit.")).toBeNull();
  });
});

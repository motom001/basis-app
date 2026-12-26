import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTexts } from "../texts/texts.js";
import { backupApi } from "./api.js";
import { DEMO_BACKUP, demoBackupFetcher } from "./demo.js";
import { BackupPage } from "./BackupPage.js";
import type { BackupAnswer } from "./backup.js";

afterEach(cleanup);
const texts = createTexts("en");

describe("backup page with an app's own parts (#530)", () => {
  it("draws every section the app's way, with its notices, state and restore", async () => {
    render(
      <BackupPage
        texts={texts}
        every={0}
        fetcher={demoBackupFetcher()}
        section={({ id, anchor, title, mark, children }) => (
          <details key={id} open data-testid={anchor}>
            <summary>
              {title} {mark}
            </summary>
            {children}
          </details>
        )}
        lead="What this app keeps safe"
        notices={<p>Own notice</p>}
        top={<nav>Jump bar</nav>}
        stateBefore={["first backup checked"]}
        stateAfter={["last copy today"]}
        restore={<p>Own restore</p>}
      />,
    );
    expect(await screen.findByText("Own notice")).toBeTruthy();
    expect(screen.getByText("What this app keeps safe")).toBeTruthy();
    expect(screen.queryByText(/The backups are on the same disk/u)).toBeNull();
    expect(screen.getByText("Jump bar")).toBeTruthy();
    expect(screen.getAllByTestId(/^backup-/u).map((x) => x.dataset.testid)).toEqual([
      "backup-now",
      "backup-list",
      "backup-test",
      "backup-plan",
      "backup-storage",
      "backup-location",
      "backup-offsite",
      "backup-restore",
    ]);
    const now = screen.getByTestId("backup-now").textContent;
    expect(now).toMatch(/first backup checked · Last backup .* · last copy today/u);
    expect(within(screen.getByTestId("backup-restore")).getByText("Own restore")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Restore" })).toBeNull();
  });

  it("calls the app's own routes and keeps its restore when the state does not load", async () => {
    const load = vi.fn(() => Promise.reject(new Error("offline")));
    const routes = { ...backupApi(), load };
    render(<BackupPage texts={texts} every={0} routes={routes} restore={<p>Own restore</p>} />);
    expect(await screen.findByText("Own restore")).toBeTruthy();
    expect(load).toHaveBeenCalledOnce();
  });

  it("sorts the app's rows into the list and draws its columns", async () => {
    render(
      <BackupPage
        texts={texts}
        every={0}
        fetcher={demoBackupFetcher()}
        list={{
          content: (x) => `inside ${x.name}`,
          offsite: () => "copied",
          rows: [
            {
              key: "new",
              start: "2999-01-01T00:00:00Z",
              cells: <td colSpan={9}>only off site</td>,
            },
            { key: "old", start: "2001-01-01T00:00:00Z", cells: <td colSpan={9}>very old</td> },
          ],
          head: <p>Above</p>,
          bar: <button>Hide</button>,
          foot: <p>Below</p>,
          downloaded: (x, close) => <button onClick={close}>Got {x.name}</button>,
        }}
        follow={() => {}}
      />,
    );
    const rows = within(await screen.findByRole("table")).getAllByRole("row");
    expect(rows[1]!.textContent).toBe("only off site");
    expect(rows.at(-1)!.textContent).toBe("very old");
    expect(rows).toHaveLength(9);
    expect(rows[2]!.textContent).toContain("inside ");
    expect(rows[2]!.textContent).toContain("copied");
    for (const name of ["Above", "Below", "Hide"]) expect(screen.getByText(name)).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(rows[2]!).getByText("Download"));
    });
    fireEvent.click(await screen.findByText(/^Got /u));
    expect(screen.queryByText(/^Got /u)).toBeNull();
  });

  it("deletes the backups made with an earlier key after one question", async () => {
    const first = DEMO_BACKUP.list.find((x) => x.metadata)!;
    const demo: BackupAnswer = {
      ...DEMO_BACKUP,
      list: DEMO_BACKUP.list.map((x) =>
        x === first
          ? {
              ...x,
              metadata: {
                ...x.metadata!,
                encryption: { ...x.metadata!.encryption, fingerprint: "earlier" },
              },
            }
          : x.metadata && DEMO_BACKUP.status.fingerprint
            ? {
                ...x,
                metadata: {
                  ...x.metadata,
                  encryption: {
                    ...x.metadata.encryption,
                    fingerprint: DEMO_BACKUP.status.fingerprint,
                  },
                },
              }
            : x,
      ),
    };
    const remove = vi.fn(async (names: readonly string[]) => ({ deleted: [...names], failed: [] }));
    const ask = vi.fn(() => true);
    const routes = { ...backupApi(), load: async () => demo, remove };
    render(<BackupPage texts={texts} every={0} routes={routes} ask={ask} />);
    const button = await screen.findByRole("button", {
      name: "Delete backups with an earlier key",
    });
    await act(async () => {
      fireEvent.click(button);
    });
    expect(ask).toHaveBeenCalledWith(expect.stringContaining("earlier key"));
    expect(remove).toHaveBeenCalledWith([first.name]);
  });
});

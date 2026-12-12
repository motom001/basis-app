import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Accepted } from "../overview.js";
import type { OverviewAnswer } from "../server/overview.js";
import { createTexts } from "../texts/texts.js";
import { Overview, useOverview, type OverviewApi } from "./Overview.js";

afterEach(cleanup);

const en = createTexts("en", {
  en: {
    "demo.backup.old": "The last backup is {days} days old.",
    "demo.open": "Open backup",
    "demo.log": "Errors in the log.",
    "demo.mail": "Email sending is off.",
  },
});

function fakeApi(start: Partial<OverviewAnswer> = {}) {
  let accepted: Accepted = start.accepted ?? {};
  const answer = (): OverviewAnswer => ({
    checkedAt: "2026-12-12T17:45:00Z",
    cards: [
      {
        id: "version",
        area: "overview",
        title: { key: "workbench.overview.card.version" },
        value: "1.2.0",
        sub: { key: "workbench.overview.card.version.current" },
      },
    ],
    notices: [
      {
        key: "mail",
        level: "info",
        area: "settings",
        text: { key: "demo.mail" },
      },
      {
        key: "backup.old",
        level: "warn",
        area: "backup",
        text: { key: "demo.backup.old", values: { days: 9 } },
        action: { label: { key: "demo.open" }, href: "/workbench/backup" },
      },
      { key: "log.errors", level: "bad", area: "log", text: { key: "demo.log" } },
    ],
    accepted,
    ...start,
  });
  const api: OverviewApi = {
    load: vi.fn(async () => answer()),
    accept: vi.fn(async (key, level, reason) => {
      accepted = {
        ...accepted,
        [key]: {
          level: level as "warn",
          by: "Sam",
          at: "2026-12-12T17:46:00Z",
          ...(reason ? { reason } : {}),
        },
      };
      return accepted;
    }),
    lift: vi.fn(async (keys) => {
      accepted = Object.fromEntries(Object.entries(accepted).filter(([k]) => !keys.includes(k)));
      return accepted;
    }),
    done: vi.fn(async () => {}),
  };
  return api;
}

let seen: ReturnType<typeof useOverview> | null = null;
function Page({ api }: { api: OverviewApi }) {
  const state = useOverview(api);
  seen = state;
  return <Overview state={state} texts={en} />;
}

describe("Overview", () => {
  it("shows cards and notices by level, red without Acknowledge", async () => {
    render(<Page api={fakeApi()} />);
    await screen.findByText("1.2.0");
    const items = screen.getAllByRole("listitem").filter((li) => li.dataset.level);
    expect(items.map((li) => li.dataset.level)).toEqual(["bad", "warn", "info"]);
    expect(
      within(items[0] as HTMLElement).queryByRole("button", { name: "Acknowledge" }),
    ).toBeNull();
    expect(
      within(items[1] as HTMLElement)
        .getByRole("link", { name: "Open backup" })
        .getAttribute("href"),
    ).toBe("/workbench/backup");
    expect(screen.getByText("The last backup is 9 days old.")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/Last checked at/);
    expect(seen?.notices).toEqual({
      log: { count: 1 },
      backup: { count: 1 },
      overview: { count: 2 },
    });
  });

  it("accepts with a reason, folds it below, and can undo", async () => {
    const api = fakeApi();
    render(<Page api={api} />);
    await screen.findByText("1.2.0");
    const backup = screen.getByText("The last backup is 9 days old.").closest("li") as HTMLElement;
    fireEvent.click(within(backup).getByRole("button", { name: "Acknowledge" }));
    fireEvent.change(within(backup).getByLabelText("Reason (optional)"), {
      target: { value: "runs on the NAS" },
    });
    await act(async () => {
      fireEvent.click(within(backup).getByRole("button", { name: "Acknowledge" }));
    });
    expect(api.accept).toHaveBeenCalledWith("backup.old", "warn", "runs on the NAS");
    expect(screen.getByRole("button", { name: /Knowingly accepted \(1\)/ })).toBeTruthy();
    expect(seen?.notices).toEqual({ log: { count: 1 }, overview: { count: 1 } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    });
    expect(api.lift).toHaveBeenCalledWith(["backup.old"], "shown");
    expect(screen.queryByRole("button", { name: /Knowingly accepted/ })).toBeNull();
  });

  it("reloads on request and tells the server when an accepted notice is fixed", async () => {
    const api = fakeApi({
      accepted: { gone: { level: "warn", by: "Sam", at: "2026-12-01T00:00:00Z" } },
    });
    render(<Page api={api} />);
    await screen.findByText("1.2.0");
    // The server is told in an effect, which may run a moment after the page shows.
    await waitFor(() => expect(api.lift).toHaveBeenCalledWith(["gone"], "fixed"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    });
    expect(api.load).toHaveBeenCalledTimes(2);
  });
});

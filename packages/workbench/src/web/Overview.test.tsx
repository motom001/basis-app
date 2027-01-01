import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Accepted } from "../overview.js";
import type { OverviewAnswer } from "../server/overview.js";
import { createTexts } from "../texts/texts.js";
import { Reachability } from "@basis-app/ui";
import {
  AcceptedNotices,
  Overview,
  OverviewNotices,
  OverviewLoadError,
  overviewApi,
  useOverview,
  type NoticeOptions,
  type OverviewApi,
} from "./Overview.js";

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

  it("shows a card's value as a text in the person's language, with its tone", async () => {
    const card = {
      id: "backup.test",
      area: "backup",
      title: { key: "workbench.backup.card.title" },
      value: "",
      valueText: { key: "workbench.backup.light.green" },
      tone: "good" as const,
    };
    render(<Page api={fakeApi({ cards: [card] })} />);
    const value = await screen.findByText("fine");
    expect(value.dataset.tone).toBe("good");
    expect(screen.getByText("Test restore")).toBeTruthy();
  });

  it("fetches one card again with its own button, and says why it did not work", async () => {
    const card = (value: number, reload?: true) => ({
      id: "looks",
      area: "backup",
      title: { key: "workbench.backup.card.title" },
      value,
      ...(reload ? { reload } : {}),
    });
    const api = fakeApi({ cards: [card(1, true)] });
    const fresh = { ...(await api.load()), cards: [card(2, true)] };
    const reloadCard = vi
      .fn()
      .mockResolvedValueOnce(fresh)
      .mockRejectedValueOnce(new OverviewLoadError("server"));
    render(<Page api={{ ...api, reloadCard }} />);
    const button = await screen.findByRole("button", { name: "Reload: Test restore" });
    await act(async () => fireEvent.click(button));
    expect(reloadCard).toHaveBeenCalledWith("backup", "looks");
    expect(screen.getByText("2")).toBeTruthy();
    await act(async () => fireEvent.click(button));
    expect(screen.getByRole("alert").textContent).toBe("That did not work. Try again.");
    cleanup();
    // An API without this, or a card without it: no button.
    render(<Page api={api} />);
    await screen.findByText("1");
    expect(screen.queryByRole("button", { name: /Test restore/ })).toBeNull();
  });

  it("shows packages that may fit below the notices, and puts one away on 'Not now' (#311)", async () => {
    const api = fakeApi({
      suggestions: [
        {
          key: "suggest:heating",
          area: "packages",
          entry: "heating",
          href: "/workbench/packages/heating",
          name: "Heating schedule",
          description: "Warm rooms when you are home.",
          de: { name: "Heizplan", description: "Warme Räume, wenn du zu Hause bist." },
          because: {
            key: "workbench.overview.suggestion.goes-with",
            values: { names: "Weather forecast" },
          },
        },
      ],
    });
    render(<Page api={api} />);
    const section = (await screen.findByRole("heading", { name: "Suggestions" })).closest(
      "section",
    ) as HTMLElement;
    expect(within(section).getByText("Heating schedule")).toBeTruthy();
    expect(within(section).getByText("Goes well with Weather forecast.")).toBeTruthy();
    expect(within(section).getByRole("link", { name: "Have a look" }).getAttribute("href")).toBe(
      "/workbench/packages/heating",
    );
    fireEvent.click(within(section).getByRole("button", { name: "Not now" }));
    await waitFor(() => {
      expect(api.done).toHaveBeenCalledWith("suggest:heating");
    });
  });

  it("shows no suggestions where the server has none", async () => {
    render(<Page api={fakeApi()} />);
    await screen.findByText("1.2.0");
    expect(screen.queryByRole("heading", { name: "Suggestions" })).toBeNull();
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

describe("Overview when the server is away (#153)", () => {
  it("keeps what it showed and says calmly why it is not fresh, instead of a red error", async () => {
    const api = fakeApi();
    render(<Page api={api} />);
    await screen.findByText("1.2.0");
    vi.mocked(api.load).mockRejectedValueOnce(new OverviewLoadError("unreachable"));
    await act(async () => {
      await seen?.reload();
    });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText(/The server can’t be reached right now/).textContent).toMatch(
      /Shown is the state of/,
    );
    expect(screen.getByText("1.2.0")).toBeTruthy();
  });

  it("names the cause when nothing was shown yet", async () => {
    const api = fakeApi();
    vi.mocked(api.load).mockRejectedValueOnce(new OverviewLoadError("signed-out"));
    render(<Page api={api} />);
    expect((await screen.findByRole("alert")).textContent).toBe(
      "You are no longer signed in. Please sign in again.",
    );
  });

  it("reads the cause from the answer", async () => {
    const at = (status: number, body: unknown) =>
      overviewApi("/api/workbench", async () =>
        body instanceof Error
          ? Promise.reject(body)
          : new Response(typeof body === "string" ? body : JSON.stringify(body), { status }),
      ).load();
    const cause = (p: Promise<unknown>) =>
      p.then(
        () => null,
        (e: unknown) => (e as OverviewLoadError).problem,
      );
    expect(await cause(at(0, new TypeError("Failed to fetch")))).toBe("unreachable");
    expect(await cause(at(502, "Bad Gateway"))).toBe("unreachable");
    expect(await cause(at(503, { state: "starting", starting: true }))).toBe("unreachable");
    expect(await cause(at(503, { maintenance: "active", message: "…" }))).toBe("maintenance");
    expect(await cause(at(401, { error: "sign in" }))).toBe("signed-out");
    expect(await cause(at(403, { error: "no" }))).toBe("forbidden");
    expect(await cause(at(500, { error: "boom" }))).toBe("server");
  });

  it("checks again by itself once the server is back", async () => {
    const api = fakeApi();
    let status: { state: "running" } | null = null;
    const reachability = new Reachability({
      status: async () => status,
      now: () => 0,
      later: () => 0,
      cancel: () => {},
    });
    function Watched() {
      const state = useOverview(api, true, { reachability });
      return <Overview state={state} texts={en} />;
    }
    render(<Watched />);
    await screen.findByText("1.2.0");
    reachability.outage();
    status = { state: "running" };
    await act(async () => {
      await reachability.check();
    });
    await waitFor(() => expect(api.load).toHaveBeenCalledTimes(2));
  });
});

describe("Overview parts for an app with its own page (#505)", () => {
  function Parts({ api, ...options }: { api: OverviewApi } & NoticeOptions) {
    const state = useOverview(api);
    return (
      <>
        <OverviewNotices state={state} texts={en} {...options} />
        <AcceptedNotices state={state} texts={en} {...options} />
      </>
    );
  }
  const row = (text: string) => screen.getByText(text).closest("li") as HTMLElement;

  it("acknowledges at once, then offers a reason, also later in the list below", async () => {
    const api = fakeApi();
    render(<Parts api={api} acknowledge="direct" />);
    await screen.findByText("The last backup is 9 days old.");
    fireEvent.click(
      within(row("The last backup is 9 days old.")).getByRole("button", { name: "Acknowledge" }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Add a reason" }));
    expect(api.accept).toHaveBeenLastCalledWith("backup.old", "warn", undefined);
    fireEvent.change(screen.getByLabelText("Reason (optional)"), { target: { value: "Test" } });
    fireEvent.click(screen.getByRole("button", { name: "Save the reason" }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    });
    expect(api.accept).toHaveBeenLastCalledWith("backup.old", "warn", "Test");
    fireEvent.click(screen.getByRole("button", { name: /Knowingly accepted \(1\)/ }));
    expect(screen.getByText(/· Reason: Test$/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open backup" })).toBeTruthy();
  });

  it("says 'Hide' for a note and takes 'Undo' away after a few seconds", async () => {
    render(<Parts api={fakeApi()} acknowledge="direct" />);
    const hide = await screen.findByRole("button", { name: "Hide" });
    vi.useFakeTimers();
    try {
      fireEvent.click(hide);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(8000);
      });
      expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows rich text and a button that acts right here, with what went wrong", async () => {
    const api = fakeApi();
    const run = vi.fn(async () => {});
    run.mockRejectedValueOnce(new Error("no space"));
    render(
      <Parts
        api={api}
        errorText={(error) => (error as Error).message}
        show={(notice) =>
          notice.key === "log.errors"
            ? { text: <strong>Look here</strong>, act: { label: "Repair", run } }
            : {}
        }
      />,
    );
    const button = await screen.findByRole("button", { name: "Repair" });
    expect(row("Look here").dataset.level).toBe("bad");
    fireEvent.click(button);
    expect((await screen.findByRole("alert")).textContent).toBe("no space");
    fireEvent.click(button);
    await waitFor(() => {
      expect(api.load).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
